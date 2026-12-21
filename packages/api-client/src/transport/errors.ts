/* ─────────────────────────────────────────────
   @repo/api-client — transport errors

   A single typed error the whole FE surface can
   branch on. The transport parses the API's error
   envelope (nested `error:{code,message,details}`
   OR flat `error/code/details`) into this shape, so
   web + mobile never touch a raw non-2xx body.
   ───────────────────────────────────────────── */

import {
  DEPOSITS_PAUSED_CODE,
  WITHDRAWALS_PAUSED_CODE,
  APP_UPGRADE_REQUIRED_CODE,
  KYC_REQUIRED_CODE,
  OTP_REQUIRED_CODE,
  appUpgradeRequiredDetailsSchema,
  type AppUpgradeRequiredDetailsParsed,
} from "@repo/shared";

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * The request never reached the API — offline, DNS failure, TLS error, connection
 * refused, or a base URL that points nowhere. There is no HTTP status and no
 * error envelope, because there was no response: this is a REACHABILITY failure,
 * categorically different from the server answering with an error.
 *
 * Deliberately NOT a subclass of ApiClientError: every existing consumer branches
 * on `instanceof ApiClientError` / `error.status` / `error.code`, and none of
 * those may start matching a network fault. It extends Error and carries the
 * original rejection's `message` + `cause`, so any handler that just reads
 * `error.message` behaves exactly as it did when the raw TypeError propagated.
 */
export class ApiNetworkError extends Error {
  constructor(cause?: unknown) {
    // Standard `cause` option — the underlying TypeError/DOMException stays
    // attached for logging, and the message is carried over verbatim so any
    // handler that only reads `error.message` is unaffected by the wrapping.
    super(cause instanceof Error ? cause.message : "Network request failed", { cause });
    this.name = "ApiNetworkError";
  }
}

/** True when the request could not reach the API at all (see ApiNetworkError). */
export function isNetworkError(error: unknown): error is ApiNetworkError {
  return error instanceof ApiNetworkError;
}

/** An aborted/cancelled request — must never be treated as a reachability fault. */
export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Runtime kill-switch codes (ADR/PR #112). The API returns these (503) when an
 * operator pauses a money flow; the client surfaces them as first-class states
 * so both web and mobile can render a "paused" banner instead of a generic error.
 */
export const KILL_SWITCH_CODES = {
  DEPOSITS_PAUSED: DEPOSITS_PAUSED_CODE,
  WITHDRAWALS_PAUSED: WITHDRAWALS_PAUSED_CODE,
} as const;

export type KillSwitchCode = (typeof KILL_SWITCH_CODES)[keyof typeof KILL_SWITCH_CODES];

const KILL_SWITCH_CODE_SET = new Set<string>(Object.values(KILL_SWITCH_CODES));

/** True when `error` is an ApiClientError carrying a payments kill-switch code. */
export function isKillSwitchError(error: unknown): error is ApiClientError & { code: KillSwitchCode } {
  return error instanceof ApiClientError && KILL_SWITCH_CODE_SET.has(error.code);
}

/**
 * True when `error` is the server-enforced app-version floor rejection (426,
 * ADR-0008 M2). The mobile client renders this as a forced-upgrade SCREEN, not
 * an error toast — the same first-class treatment as the kill switches.
 */
export function isAppUpgradeRequiredError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError && error.code === APP_UPGRADE_REQUIRED_CODE;
}

/**
 * Parse the `{ minVersion, downloadUrl }` details off a 426 rejection. Returns
 * null if the details are absent/malformed — the caller then shows a version-less
 * upgrade prompt rather than crashing (the floor must never strand a paying user).
 */
export function appUpgradeDetails(error: unknown): AppUpgradeRequiredDetailsParsed | null {
  if (!(error instanceof ApiClientError)) return null;
  const parsed = appUpgradeRequiredDetailsSchema.safeParse(error.details);
  return parsed.success ? parsed.data : null;
}

/**
 * 401s that are an application CHALLENGE, not a dead session. The transport must
 * not refresh-and-retry these: the session is valid, so the refresh succeeds and
 * the replay re-triggers the server's side effect (a second OTP SMS).
 */
export const STEP_UP_CODES = new Set<string>([OTP_REQUIRED_CODE]);

/**
 * True when the server demands step-up re-auth for a withdrawal (401
 * OTP_REQUIRED). The server has ALREADY sent the code — the client's job is to
 * collect it and re-submit, never to decide when a code was needed (the amount
 * threshold is server-side config and is not published to clients).
 */
export function isOtpRequiredError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError && error.code === OTP_REQUIRED_CODE;
}

/** Seconds until the just-sent OTP expires, if the server said. */
export function otpExpiresIn(error: unknown): number | null {
  if (!(error instanceof ApiClientError)) return null;
  const value = error.details?.expiresIn;
  return typeof value === "number" ? value : null;
}

/**
 * True when the payout was refused because identity is not VERIFIED (403
 * KYC_REQUIRED — a BCLB requirement). Rendered as a designed verification gate,
 * never a toast: the app shows the state and can never grant it.
 */
export function isKycRequiredError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError && error.code === KYC_REQUIRED_CODE;
}

/**
 * Parse an API error envelope into ({ code, message, details }). Mirrors the
 * web client's tolerance for both the nested and flat server shapes so the
 * migration is behaviour-for-behaviour identical.
 */
export function parseErrorEnvelope(
  status: number,
  json: unknown
): { code: string; message: string; details?: Record<string, unknown> } {
  let code = "UNKNOWN_ERROR";
  let message = `Request failed with status ${status}`;
  let details: Record<string, unknown> | undefined;

  if (json && typeof json === "object") {
    const record = json as Record<string, unknown>;
    const nested = record.error;
    if (nested && typeof nested === "object") {
      // Nested format: error: { code, message, details }
      const nestedRecord = nested as Record<string, unknown>;
      if (typeof nestedRecord.code === "string") code = nestedRecord.code;
      if (typeof nestedRecord.message === "string") message = nestedRecord.message;
      if (nestedRecord.details && typeof nestedRecord.details === "object") {
        details = nestedRecord.details as Record<string, unknown>;
      }
    } else {
      // Flat format: error: string, code: string, details: object
      if (typeof record.error === "string") message = record.error;
      if (typeof record.code === "string") code = record.code;
      if (record.details && typeof record.details === "object") {
        details = record.details as Record<string, unknown>;
      }
    }

    // Rate-limit responses carry `retryAfter` at the TOP level (not in details).
    // Lift it into details so the shared error path exposes it uniformly — the
    // web bet-slip and mobile OTP screen both read details.retryAfter. Additive:
    // never overrides a retryAfter already present in details.
    if (typeof record.retryAfter === "number") {
      details = { retryAfter: record.retryAfter, ...(details ?? {}) };
    }

    // Same lift for `expiresIn`: the withdrawal OTP challenge (401 OTP_REQUIRED)
    // reports the code's lifetime at the TOP level, so without this it would be
    // dropped and the step-up screen could not run a truthful countdown.
    if (typeof record.expiresIn === "number") {
      details = { expiresIn: record.expiresIn, ...(details ?? {}) };
    }
  }

  return { code, message, details };
}
