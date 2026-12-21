/**
 * Withdrawal rejection codes — the two the SERVER decides and the client may only
 * render. Both are gates the app must never evaluate for itself (ADR-0008 §3):
 *
 *  • KYC_REQUIRED (403) — BCLB requires VERIFIED identity before any payout. The
 *    app can *anticipate* this from the profile's `verificationStatus` to avoid a
 *    dead-end form, but the server remains the only authority that grants it.
 *
 *  • OTP_REQUIRED (401) — step-up re-auth above the server's configured
 *    withdrawal threshold. The THRESHOLD IS NOT PUBLISHED to clients: the app must
 *    submit and let the server challenge it, never pre-compute "is this big?".
 *    The 401 body carries `expiresIn` (seconds) for the code it just sent.
 */

/** 403 — identity not VERIFIED. */
export const KYC_REQUIRED_CODE = "KYC_REQUIRED";

/**
 * 401 — step-up challenge, NOT a dead session. The transport must not treat this
 * as an expired token: refreshing would succeed and the retry would make the
 * server send a SECOND SMS (see STEP_UP_CODES in @repo/api-client).
 */
export const OTP_REQUIRED_CODE = "OTP_REQUIRED";
