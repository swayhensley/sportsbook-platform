/**
 * Registration-bonus shared constants (ADR-0006).
 *
 * Single source of truth for the identifiers that must agree across bounded
 * contexts and PRs:
 *  - the campaign key, shared by the B-impl-2 registration hook (creates the
 *    PENDING grant) and B-impl-3 activation (credits it on KYC VERIFY);
 *  - the BullMQ job name the registration route emits and the bonus worker
 *    consumes, so producer and consumer can never drift.
 */

/** Campaign key for the registration welcome bonus. One grant per (user, key). */
export const BONUS_CAMPAIGN_REGISTRATION = "REGISTRATION_BONUS";

/** BullMQ job emitted (out-of-band, post-commit) after a successful registration. */
export const USER_REGISTERED_JOB = "USER_REGISTERED";

/** Payload of a {@link USER_REGISTERED_JOB} job. */
export interface UserRegisteredJob {
  userId: string;
}

/**
 * Platform domain event emitted (out-of-band, post-commit) when a user's KYC is
 * genuinely verified — i.e. the PENDING/NOT_STARTED → VERIFIED transition performed
 * by admin review (or automated KYC later). Campaign-agnostic: the payload carries
 * only the user id. First consumer is bonus activation (ADR-0006 B-impl-3), which
 * is NOT wired yet — this constant exists so producer and future consumer never drift.
 */
export const KYC_VERIFIED_JOB = "KYC_VERIFIED";

/** Payload of a {@link KYC_VERIFIED_JOB} job. */
export interface KycVerifiedJob {
  userId: string;
}

/**
 * BullMQ REPEATABLE job that drives the bonus expiry sweep (ADR-0006 B-impl-7).
 * Consumed by the SAME single platform bonus worker (dispatch-by-name) — never a
 * second competing consumer. Each tick batch-processes every grant past its
 * `expiresAt` that is still ACTIVE/WAGERING: CAS → EXPIRED + forfeit the remaining
 * bonus bucket to OPERATOR_PROMO. Payload-free (the sweep queries its own work).
 */
export const BONUS_EXPIRY_SWEEP_JOB = "BONUS_EXPIRY_SWEEP";
