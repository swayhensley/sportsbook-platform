import { SettlementService } from "../services/settlement.service.js";
import { SettlementDlqService } from "../services/settlement-dlq.service.js";
import type { JobHandlers } from "./platform.worker.js";

/**
 * The shape of a failed SETTLE_BET job we need to triage. Declared locally so
 * the final-failure handler is unit-testable without constructing a BullMQ Job.
 */
export interface SettleBetJobLike {
  id?: string;
  name: string;
  data: { betId: string };
  attemptsMade: number;
  opts: { attempts?: number };
}

/**
 * Final-failure detection + DLQ write for a SETTLE_BET job.
 *
 * Only writes a DLQ entry once retries are exhausted (attemptsMade >= max),
 * NOT on every retry — mirrors workers/webhook-retry.worker.ts. Returns true
 * if an entry was written, false if retries remain or the job carries no betId.
 *
 * Exported so the DLQ-write logic can be tested directly against Postgres
 * without the global queue (which is null under NODE_ENV=test — the T-03 guard).
 */
export async function recordSettleBetFinalFailure(
  job: SettleBetJobLike,
  err: Error,
  dlq: SettlementDlqService
): Promise<boolean> {
  const maxAttempts = job.opts.attempts ?? 1;
  if (job.attemptsMade < maxAttempts) return false; // more retries remain

  const betId = job.data?.betId;
  if (!betId) return false;

  await dlq.recordFailure({
    betSlipId: betId,
    jobId: job.id,
    payload: job.data,
    failureReason: err.message,
    attemptsMade: job.attemptsMade,
  });
  return true;
}

/**
 * SETTLE_BET — final evaluation of one bet, enqueued by settleEvent() after it
 * grades the legs belonging to a specific event. Payload: { betId: string }.
 *
 * settleBet() is idempotent: if the bet is already settled (or still has OPEN
 * legs from other events), it returns early without crediting the wallet.
 * Duplicate jobs for the same bet are therefore safe and produce no side effects,
 * and each bet settles in its own transaction, so bets can settle concurrently.
 */
export function settleBetHandlers(
  service = new SettlementService(),
  dlq = new SettlementDlqService({ settlementService: service })
): JobHandlers {
  return {
    SETTLE_BET: {
      process: async (job) => {
        await service.settleBet(job.data.betId);
      },
      onFailed: async (job, err) => {
        const wrote = await recordSettleBetFinalFailure(job, err, dlq);
        console.error(
          `[settle-bet-worker] job ${job.id} failed:`,
          err.message,
          wrote ? "— moved to settlement DLQ" : "(retries remain)"
        );
      },
    },
  };
}
