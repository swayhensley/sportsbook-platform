import { prisma } from "@repo/db";
import { MpesaService } from "../services/mpesa.service.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import type { JobHandlers, PlatformJob } from "./platform.worker.js";

/** On final failure, persist to WebhookDlqEntry for GET /api/v1/admin/dlq. */
async function recordWebhookFinalFailure(job: PlatformJob, err: Error): Promise<void> {
  const maxAttempts = job.opts.attempts ?? 1;
  if (job.attemptsMade < maxAttempts) return; // More retries remain

  const entry = {
    jobId: job.id ?? undefined,
    jobName: job.name,
    payload: job.data,
    failureReason: err.message,
    attemptsMade: job.attemptsMade,
  };

  try {
    await prisma.webhookDlqEntry.create({ data: entry });
  } catch (dbErr) {
    console.error("[webhook-retry-worker] failed to write DLQ entry:", dbErr);
  }

  console.error("[webhook-retry-worker] FINAL FAILURE — moved to DLQ:", JSON.stringify(entry));
}

/**
 * Deferred webhook retries.
 *
 * MPESA_WEBHOOK_RETRY     → re-runs MpesaService.processWebhookCallback
 * MPESA_B2C_WEBHOOK_RETRY → re-runs WithdrawalService.processB2CCallback
 *
 * Both are idempotent: the Redis processed-key fence in each service makes
 * duplicate processing a no-op.
 */
export function webhookRetryHandlers(
  mpesaService = new MpesaService(),
  withdrawalService = new WithdrawalService()
): JobHandlers {
  return {
    MPESA_WEBHOOK_RETRY: {
      process: async (job) => {
        await mpesaService.processWebhookCallback(job.data.payload);
      },
      onFailed: recordWebhookFinalFailure,
    },
    MPESA_B2C_WEBHOOK_RETRY: {
      process: async (job) => {
        await withdrawalService.processB2CCallback(job.data.payload);
      },
      onFailed: recordWebhookFinalFailure,
    },
  };
}
