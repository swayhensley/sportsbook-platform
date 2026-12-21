import { FastifyPluginAsync } from "fastify";
import type { Queue } from "bullmq";
import { MpesaService } from "../../services/mpesa.service.js";
import { platformQueue } from "../../queues.js";
import { config } from "../../config.js";
import { verifyToken } from "../../lib/verify-token.js";

// ── Constants ─────────────────────────────────────────────────────────────────

// Daraja gives us 5 seconds to respond. We race at 4.5 s so there is margin
// to write the 200 response before Daraja's client times out.
const DARAJA_RESPONSE_DEADLINE_MS = 4500;

// ── Injectable options ────────────────────────────────────────────────────────

export interface MpesaWebhookRouteOptions {
  mpesaService?: MpesaService;
  queue?: Queue | null;
  webhookSecret?: string; // injectable for tests; falls back to config
}

// ── Route plugin — mounted at /api/v1/webhooks/mpesa ─────────────────────────

export const mpesaWebhookRoute: FastifyPluginAsync<MpesaWebhookRouteOptions> = async (
  fastify,
  opts
) => {
  const mpesaService = opts.mpesaService ?? new MpesaService();
  const queue = opts.queue !== undefined ? opts.queue : platformQueue;
  const secret = opts.webhookSecret !== undefined ? opts.webhookSecret : config.darajaWebhookSecret;

  /**
   * POST /:token
   * Daraja STK Push callback — THIS IS THE CRITICAL PATH, money is credited here.
   *
   * Auth: the shared secret lives in the URL PATH (`:token`), not a header.
   * Safaricom controls the callback request and cannot attach custom headers,
   * so a header-gated secret rejected every authentic callback. The secret is
   * carried in the CallBackURL we registered with Daraja (MPESA_CALLBACK_URL
   * must end with the secret segment) and verified here in constant time.
   *
   * Rules:
   *  - Always return 200 to Daraja within 5s (Daraja retries on non-200 or timeout)
   *  - If inline processing exceeds the deadline → enqueue to BullMQ and return 200
   *  - Duplicate callbacks (same checkoutRequestId) are idempotent no-ops in MpesaService
   */
  fastify.post<{ Params: { token: string } }>("/:token", async (req, reply) => {
    // Path-token validation — always runs, no escape hatch. Constant-time compare.
    if (!verifyToken(req.params.token, secret)) {
      fastify.log.warn(
        { provider: "daraja-stk", ip: req.ip, reason: "invalid callback token" },
        "Webhook rejected: invalid signature"
      );
      return reply.status(401).send({
        success: false,
        error: "Unauthorized",
        code: "INVALID_SIGNATURE",
      });
    }

    const payload = req.body as Parameters<MpesaService["processWebhookCallback"]>[0];

    // 2. Race inline processing against the Daraja deadline
    try {
      await Promise.race([
        mpesaService.processWebhookCallback(payload),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("DARAJA_TIMEOUT")), DARAJA_RESPONSE_DEADLINE_MS)
        ),
      ]);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === "DARAJA_TIMEOUT") {
        // DB was too slow — enqueue for async retry so wallet is still credited
        if (queue) {
          await queue.add(
            "MPESA_WEBHOOK_RETRY",
            { payload },
            { attempts: 5, backoff: { type: "exponential", delay: 2000 } }
          );
        }
        fastify.log.warn({ payload }, "M-Pesa webhook processing timed out — queued for retry");
      } else {
        fastify.log.error({ err, payload }, "M-Pesa webhook processing error");
      }
    }

    // Always return 200 — Daraja must receive a success response
    return reply.status(200).send({ ResultCode: 0, ResultDesc: "Success" });
  });
};
