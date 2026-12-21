/**
 * Payment kill-switch constants — the single source of truth shared by the API
 * (flag store, enforcement guard, admin route) and the web client (paused-state
 * copy). Two independent runtime switches pause payment INTAKE without a deploy;
 * in-flight callbacks are never gated.
 */

/** Runtime flag: deposit (STK push) intake enabled. */
export const PLATFORM_FLAG_DEPOSITS = "DEPOSITS_ENABLED";
/** Runtime flag: withdrawal (B2C) intake enabled. */
export const PLATFORM_FLAG_WITHDRAWALS = "WITHDRAWALS_ENABLED";

export const PLATFORM_FLAG_KEYS = [PLATFORM_FLAG_DEPOSITS, PLATFORM_FLAG_WITHDRAWALS] as const;

export type PlatformFlagKey = (typeof PLATFORM_FLAG_KEYS)[number];

/** Typed rejection codes returned (503) when intake is paused. */
export const DEPOSITS_PAUSED_CODE = "DEPOSITS_PAUSED";
export const WITHDRAWALS_PAUSED_CODE = "WITHDRAWALS_PAUSED";

/** Human, reassuring copy — "funds are safe" is deliberate (CLAUDE.md §Financial). */
export const PAYMENTS_PAUSED_COPY: Record<
  PlatformFlagKey,
  { code: string; message: string }
> = {
  [PLATFORM_FLAG_DEPOSITS]: {
    code: DEPOSITS_PAUSED_CODE,
    message: "Deposits are temporarily unavailable. Your funds are safe — please try again shortly.",
  },
  [PLATFORM_FLAG_WITHDRAWALS]: {
    code: WITHDRAWALS_PAUSED_CODE,
    message: "Withdrawals are temporarily unavailable. Your funds are safe — please try again shortly.",
  },
};
