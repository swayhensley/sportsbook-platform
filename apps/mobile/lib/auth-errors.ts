/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — auth error → human copy

   Maps typed API error codes to user copy in en + sw
   (CLAUDE.md §7: default en, secondary sw). apps/web
   has NO sw catalog — it surfaces the server's English
   message directly — so for unmapped codes we mirror
   that (server message on 4xx), and add localized copy
   for the flow-critical OTP/throttle states the UX
   must render, not swallow. Throttle countdowns read
   the shared error envelope's details.retryAfter.
   ───────────────────────────────────────────── */

import { ApiClientError, isNetworkError } from "@repo/api-client";

export type Locale = "en" | "sw";

// Device-locale detection needs expo-localization (a new dep, out of scope);
// the sw catalog is maintained + selectable for when a language toggle lands.
export const DEFAULT_LOCALE: Locale = "en";

const GENERIC: Record<Locale, string> = {
  en: "Something went wrong. Please try again.",
  sw: "Hitilafu imetokea. Tafadhali jaribu tena.",
};

/**
 * The request never reached the API (offline / DNS / TLS / wrong base URL). This
 * is NOT "something went wrong on our side" — it is a reachability problem the
 * user can usually fix, so it gets its own copy and must never fall into GENERIC.
 */
const UNREACHABLE: Record<Locale, string> = {
  en: "Can't reach Sportsbook Platform — check your connection and try again.",
  sw: "Imeshindwa kufikia Sportsbook Platform — angalia mtandao wako kisha ujaribu tena.",
};

/**
 * Wrong identifier or wrong password.
 *
 * The API has no INVALID_CREDENTIALS code: `auth.service.login` throws
 * ValidationError (400 `VALIDATION_ERROR`) for BOTH "Phone number or email is not
 * registered" AND "Incorrect password". Those two server messages are distinct,
 * which lets an attacker enumerate registered accounts, so we deliberately
 * collapse them into ONE ambiguous client copy rather than surfacing either.
 *
 * This is login-scoped on purpose (see mapLoginError): elsewhere VALIDATION_ERROR
 * carries a genuinely actionable message (e.g. "Phone already registered" on
 * sign-up) that must still reach the user verbatim.
 */
const BAD_CREDENTIALS: Record<Locale, string> = {
  en: "Wrong phone/email or password. Please check and try again.",
  sw: "Nambari ya simu/barua pepe au nenosiri si sahihi. Tafadhali angalia ujaribu tena.",
};

/** The credentials failure as the API actually reports it (there is no 401 here). */
const CREDENTIALS_CODE = "VALIDATION_ERROR";

// Flow-critical typed codes. Anything not here falls back to the server message.
const CODE_COPY: Record<string, Record<Locale, string>> = {
  OTP_EXPIRED: {
    en: "That code has expired — tap resend for a new one.",
    sw: "Msimbo umepitwa na muda — gusa 'Tuma tena' upate mpya.",
  },
  OTP_NO_RECORD: {
    en: "No code found — request a new one.",
    sw: "Hakuna msimbo — omba mpya.",
  },
  OTP_MALFORMED: {
    en: "No code found — request a new one.",
    sw: "Hakuna msimbo — omba mpya.",
  },
};

/** Pull the shared envelope's `details.retryAfter` (seconds), if present. */
export function retryAfterFrom(error: unknown): number | null {
  if (error instanceof ApiClientError) {
    const ra = (error.details as { retryAfter?: unknown } | undefined)?.retryAfter;
    if (typeof ra === "number" && Number.isFinite(ra)) return Math.max(0, Math.floor(ra));
  }
  return null;
}

/** Throttle copy with the API's cooldown (seconds) interpolated. */
export function otpThrottleCopy(seconds: number, locale: Locale = DEFAULT_LOCALE): string {
  return locale === "sw"
    ? `Majaribio mengi. Jaribu tena baada ya sekunde ${seconds}.`
    : `Too many attempts. Try again in ${seconds}s.`;
}

function throttleGeneric(locale: Locale): string {
  return locale === "sw"
    ? "Majaribio mengi. Tafadhali jaribu tena baadaye."
    : "Too many attempts. Please try again shortly.";
}

export function mapAuthError(error: unknown, locale: Locale = DEFAULT_LOCALE): string {
  // Checked FIRST: a reachability failure has no status and no code, so it would
  // otherwise fall through every branch below into GENERIC — which is exactly the
  // bug that made an unreachable API look like "Something went wrong".
  if (isNetworkError(error)) return UNREACHABLE[locale];

  if (error instanceof ApiClientError) {
    // Uniform throttle handling for any 429 (OTP RATE_LIMITED and IP limits).
    if (error.status === 429) {
      const ra = retryAfterFrom(error);
      return ra != null ? otpThrottleCopy(ra, locale) : throttleGeneric(locale);
    }
    const mapped = CODE_COPY[error.code]?.[locale];
    if (mapped) return mapped;
    // Server messages for auth 4xx are safe + human (e.g. "Incorrect password").
    // Mirror apps/web and surface them; hide 5xx behind the generic.
    if (error.status < 500 && error.message) return error.message;
  }
  return GENERIC[locale];
}

/**
 * Login-screen error copy. Same rules as mapAuthError, plus: the credentials
 * rejection collapses to one ambiguous message (BAD_CREDENTIALS) instead of the
 * server's account-enumerating text.
 *
 * Everything else on this route still reaches the user intact — a suspended
 * account (401 UNAUTHORIZED, "Account is suspended") and the legacy-migration
 * prompt (400 LEGACY_USER_SETUP) both carry their own codes, so neither is
 * swallowed by the credentials branch; each is actionable and must be read.
 */
export function mapLoginError(error: unknown, locale: Locale = DEFAULT_LOCALE): string {
  if (error instanceof ApiClientError && error.code === CREDENTIALS_CODE) {
    return BAD_CREDENTIALS[locale];
  }
  return mapAuthError(error, locale);
}
