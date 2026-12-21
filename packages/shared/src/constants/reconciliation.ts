/**
 * Ledger-reconciliation shared constants (Phase D lite).
 *
 * The repeatable job name is shared between the producer (the platform worker's
 * scheduler registration) and the consumer (the same worker's dispatch-by-name),
 * so producer and consumer can never drift — mirrors BONUS_EXPIRY_SWEEP_JOB.
 */

/**
 * BullMQ REPEATABLE job that drives the daily ledger-conservation reconciliation.
 * Consumed by the SAME single platform worker (dispatch-by-name) that runs the
 * bonus lifecycle — never a second competing consumer. Each tick asserts the two
 * double-entry conservation invariants over the whole book (INV-1 per wallet,
 * INV-2 per group), persists a run row, and alerts on any divergence. Payload-free
 * (the job reads the whole book, not a windowed slice).
 */
export const LEDGER_RECONCILIATION_JOB = "LEDGER_RECONCILIATION";
