import { Worker } from "bullmq";
import { SettlementService } from "../services/settlement.service.js";
import { redisConnection } from "../queues.js";

/**
 * BullMQ worker for async bet settlement.
 *
 * Processes SETTLE_EVENT jobs enqueued by the admin or webhook result routes.
 * Per-bet atomicity is guaranteed by SettlementService — each bet settles in
 * its own Prisma transaction, so a partial failure never leaves a bet half-paid.
 *
 * Returns null when Redis is not configured (development without queue).
 */
export function createSettlementWorker(): Worker | null {
  if (!redisConnection) return null;

  const service = new SettlementService();

  const worker = new Worker(
    "platform",
    async (job) => {
      if (job.name !== "SETTLE_EVENT") return;
      await service.settleEvent(job.data);
    },
    {
      connection: redisConnection,
      concurrency: 1,
    }
  );

  worker.on("failed", (job, err) => {
    console.error(
      `[settlement-worker] job ${job?.id} failed after all attempts:`,
      err.message
    );
  });

  worker.on("error", (err) => {
    console.error("[settlement-worker] error:", err.message);
  });

  return worker;
}
