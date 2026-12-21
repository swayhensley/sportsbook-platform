import { FastifyRequest, FastifyReply } from "fastify";
import { PAYMENTS_PAUSED_COPY, type PlatformFlagKey } from "@repo/shared";
import { PlatformFlagService } from "../services/platform-flag.service.js";

/**
 * Route-layer kill switch. A preHandler that 503s payment INTAKE when the given
 * flag is paused — BEFORE the handler runs, so no PaymentTransaction and no ledger
 * write ever happen while paused. Callback/webhook routes carry no such guard, so
 * in-flight STK/B2C confirmations still process (pausing intake must never strand a
 * confirmed M-Pesa payment).
 *
 * Runs AFTER requirePlayerAuth (unauth → 401 first). On pause it sends the typed
 * code + reassuring message and returns; Fastify short-circuits the request.
 */
export function requirePaymentEnabled(
  flag: PlatformFlagKey,
  flagService: PlatformFlagService
) {
  return async function paymentEnabledGuard(
    _request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const enabled = await flagService.isEnabled(flag);
    if (!enabled) {
      const { code, message } = PAYMENTS_PAUSED_COPY[flag];
      await reply.status(503).send({ success: false, error: message, code });
    }
  };
}
