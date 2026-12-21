import { Worker } from "bullmq";
import { SettlementService } from "../services/settlement.service.js";
import { SettlementDlqService } from "../services/settlement-dlq.service.js";
import { redisConnection } from "../queues.js";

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
 * BullMQ worker for per-bet settlement evaluation.
 *
 * Processes SETTLE_BET jobs enqueued by settleEvent() after it grades the
 * legs belonging to a specific event. The job payload is { betId: string }.
 *
 * settleBet() is idempotent: if the bet is already settled (or still has OPEN
 * legs from other events), it returns early without crediting the wallet.
 * Duplicate jobs for the same bet are therefore safe and produce no side effects.
 *
 * concurrency: 5 — each bet settles in its own transaction so concurrent
 * evaluation across different bets is safe.
 */
export function createSettleBetWorker(): Worker | null {
  if (!redisConnection) return null;

  const service = new SettlementService();
  const dlq = new SettlementDlqService({ settlementService: service });

  const worker = new Worker(
    "platform",
    async (job) => {
      if (job.name !== "SETTLE_BET") return;
      await service.settleBet(job.data.betId);
    },
    {
      connection: redisConnection,
      concurrency: 5,
    }
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;
    try {
      const wrote = await recordSettleBetFinalFailure(
        {
          id: job.id,
          name: job.name,
          data: job.data,
          attemptsMade: job.attemptsMade,
          opts: { attempts: job.opts.attempts },
        },
        err,
        dlq
      );
      console.error(
        `[settle-bet-worker] job ${job.id} failed:`,
        err.message,
        wrote ? "— moved to settlement DLQ" : "(retries remain)"
      );
    } catch (dbErr) {
      console.error("[settle-bet-worker] failed to write DLQ entry:", dbErr);
    }
  });

  worker.on("error", (err) => {
    console.error("[settle-bet-worker] error:", err.message);
  });

  return worker;
}
