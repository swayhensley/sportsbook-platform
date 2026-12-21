import { FastifyPluginAsync } from "fastify";
import type { Queue } from "bullmq";
import { WithdrawalService } from "../../services/withdrawal.service.js";
import { platformQueue } from "../../queues.js";
import { config } from "../../config.js";
import { verifyToken } from "../../lib/verify-token.js";

// ── Constants ─────────────────────────────────────────────────────────────────

// Daraja gives us 5 seconds to respond — race at 4.5 s to leave margin.
const DARAJA_RESPONSE_DEADLINE_MS = 4500;

// ── Injectable options ────────────────────────────────────────────────────────

export interface MpesaB2CWebhookRouteOptions {
  withdrawalService?: WithdrawalService;
  queue?: Queue | null;
  webhookSecret?: string; // injectable for tests; falls back to config
}

// ── Route plugin — mounted at /api/v1/webhooks/mpesa-b2c ─────────────────────

export const mpesaB2CWebhookRoute: FastifyPluginAsync<MpesaB2CWebhookRouteOptions> = async (
  fastify,
  opts
) => {
  const withdrawalService = opts.withdrawalService ?? new WithdrawalService();
  const queue = opts.queue !== undefined ? opts.queue : platformQueue;
  const secret =
    opts.webhookSecret !== undefined ? opts.webhookSecret : config.darajaB2cWebhookSecret;

  /**
   * POST /:token
   * Daraja B2C result callback — money reversal happens here on failure.
   *
   * Auth: the shared secret lives in the URL PATH (`:token`), not a header —
   * Safaricom cannot attach custom headers to its result/timeout callbacks, so
   * the secret is carried in the ResultURL/QueueTimeOutURL we register with
   * Daraja (MPESA_B2C_RESULT_URL / MPESA_B2C_TIMEOUT_URL must end with the
   * secret segment) and verified here in constant time.
   *
   * Rules:
   *  - Always return 200 within 5s (Daraja retries on non-200 or timeout)
   *  - If processing exceeds deadline → enqueue to BullMQ and return 200
   *  - Duplicate callbacks are idempotent no-ops in WithdrawalService
   */
  fastify.post<{ Params: { token: string } }>("/:token", async (req, reply) => {
    // Path-token validation — always runs, no escape hatch. Constant-time compare.
    if (!verifyToken(req.params.token, secret)) {
      fastify.log.warn(
        { provider: "daraja-b2c", ip: req.ip, reason: "invalid callback token" },
        "Webhook rejected: invalid signature"
      );
      return reply.status(401).send({
        success: false,
        error: "Unauthorized",
        code: "INVALID_SIGNATURE",
      });
    }

    const payload = req.body as Parameters<WithdrawalService["processB2CCallback"]>[0];

    try {
      await Promise.race([
        withdrawalService.processB2CCallback(payload),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("DARAJA_TIMEOUT")),
            DARAJA_RESPONSE_DEADLINE_MS
          )
        ),
      ]);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === "DARAJA_TIMEOUT") {
        if (queue) {
          await queue.add(
            "MPESA_B2C_WEBHOOK_RETRY",
            { payload },
            { attempts: 5, backoff: { type: "exponential", delay: 2000 } }
          );
        }
        fastify.log.warn({ payload }, "B2C webhook processing timed out — queued for retry");
      } else {
        fastify.log.error({ err, payload }, "B2C webhook processing error");
      }
    }

    // Always return 200 — Daraja must receive a success response
    return reply.status(200).send({ ResultCode: 0, ResultDesc: "Success" });
  });
};
