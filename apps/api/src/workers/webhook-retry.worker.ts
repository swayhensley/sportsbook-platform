import { Worker } from "bullmq";
import { prisma } from "@repo/db";
import { MpesaService } from "../services/mpesa.service.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { redisConnection } from "../queues.js";

/**
 * BullMQ worker — consumes deferred webhook retry jobs.
 *
 * MPESA_WEBHOOK_RETRY  → re-runs MpesaService.processWebhookCallback
 * MPESA_B2C_WEBHOOK_RETRY → re-runs WithdrawalService.processB2CCallback
 *
 * Both handlers are idempotent: the Redis processed-key fence in each service
 * makes duplicate processing a no-op.
 *
 * On final failure (all attempts exhausted): persists to WebhookDlqEntry for
 * ops inspection via GET /api/v1/admin/dlq.
 */
export function createWebhookRetryWorker(): Worker | null {
  if (!redisConnection) return null;

  const mpesaService = new MpesaService();
  const withdrawalService = new WithdrawalService();

  const worker = new Worker(
    "platform",
    async (job) => {
      if (job.name === "MPESA_WEBHOOK_RETRY") {
        await mpesaService.processWebhookCallback(job.data.payload);
      } else if (job.name === "MPESA_B2C_WEBHOOK_RETRY") {
        await withdrawalService.processB2CCallback(job.data.payload);
      }
    },
    {
      connection: redisConnection,
      concurrency: 1,
    }
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;

    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < maxAttempts) return; // More retries remain

    // Final failure — write to DLQ table so ops can inspect and manually resolve
    const entry = {
      jobId: job.id ?? undefined,
      jobName: job.name,
      payload: job.data as any,
      failureReason: err.message,
      attemptsMade: job.attemptsMade,
    };

    try {
      await prisma.webhookDlqEntry.create({ data: entry });
    } catch (dbErr) {
      console.error("[webhook-retry-worker] failed to write DLQ entry:", dbErr);
    }

    console.error("[webhook-retry-worker] FINAL FAILURE — moved to DLQ:", JSON.stringify(entry));
  });

  worker.on("error", (err) => {
    console.error("[webhook-retry-worker] error:", err.message);
  });

  return worker;
}
