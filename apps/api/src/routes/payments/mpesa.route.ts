import { FastifyPluginAsync, FastifyReply } from "fastify";
import { MpesaService } from "../../services/mpesa.service.js";
import { requirePlayerAuth } from "../../middleware/auth-guard.js";
import { requirePaymentEnabled } from "../../middleware/require-payments-enabled.js";
import { requireMinAppVersion } from "../../middleware/require-min-app-version.js";
import { PlatformFlagService } from "../../services/platform-flag.service.js";
import { PlatformConfigService } from "../../services/platform-config.service.js";
import { InitiateDepositSchema, AppError, PLATFORM_FLAG_DEPOSITS } from "@repo/shared";

// ── Error mapper ──────────────────────────────────────────────────────────────

function mapError(err: unknown, reply: FastifyReply): ReturnType<FastifyReply["send"]> {
  if (err instanceof AppError) {
    return reply.status(err.statusCode).send({
      success: false,
      error: err.message,
      code: err.code,
      details: err.details,
    });
  }
  return reply.status(500).send({
    success: false,
    error: "An unexpected error occurred. Please try again.",
    code: "INTERNAL_ERROR",
  });
}

// ── Injectable options ────────────────────────────────────────────────────────

export interface MpesaPaymentRouteOptions {
  mpesaService?: MpesaService;
  platformFlagService?: PlatformFlagService;
  platformConfigService?: PlatformConfigService;
}

// ── Route plugin — mounted at /api/v1/payments/mpesa ─────────────────────────

export const mpesaPaymentRoute: FastifyPluginAsync<MpesaPaymentRouteOptions> = async (
  fastify,
  opts
) => {
  const mpesaService = opts.mpesaService ?? new MpesaService();
  const platformFlagService = opts.platformFlagService ?? new PlatformFlagService();
  const platformConfigService = opts.platformConfigService ?? new PlatformConfigService();

  // App-version floor (ADR-0008 M2). Runs AFTER auth, BEFORE the kill switch — a
  // below-floor client gets APP_UPGRADE_REQUIRED even while deposits are paused.
  const minAppVersion = requireMinAppVersion(platformConfigService);
  // Kill switch: deposit intake pause. Runs after auth; a paused system 503s here,
  // before initiateDeposit — so NO PaymentTransaction / STK push is ever created.
  const depositsEnabled = requirePaymentEnabled(PLATFORM_FLAG_DEPOSITS, platformFlagService);

  /**
   * POST /
   * Initiate an M-Pesa STK Push deposit.
   * Returns checkoutRequestId for the client to poll.
   */
  fastify.post("/", { preHandler: [requirePlayerAuth, minAppVersion, depositsEnabled] }, async (req, reply) => {
    const body = InitiateDepositSchema.safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        code: "VALIDATION_ERROR",
        details: body.error.format(),
      });
    }
    try {
      const { checkoutRequestId, message } = await mpesaService.initiateDeposit(
        req.user!.userId,
        body.data.amount,
        body.data.phone
      );
      return reply.status(202).send({ success: true, checkoutRequestId, message });
    } catch (err) {
      return mapError(err, reply);
    }
  });

  /**
   * POST /initiate
   * Alias for POST / to match the architectural specification.
   */
  fastify.post("/initiate", { preHandler: [requirePlayerAuth, minAppVersion, depositsEnabled] }, async (req, reply) => {
    const body = InitiateDepositSchema.safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        code: "VALIDATION_ERROR",
        details: body.error.format(),
      });
    }
    try {
      const { checkoutRequestId, message } = await mpesaService.initiateDeposit(
        req.user!.userId,
        body.data.amount,
        body.data.phone
      );
      return reply.status(202).send({ success: true, checkoutRequestId, message });
    } catch (err) {
      return mapError(err, reply);
    }
  });

  /**
   * GET /:checkoutRequestId
   * Poll deposit status — reads only from our Redis cache, never calls Daraja.
   */
  fastify.get("/:checkoutRequestId", { preHandler: requirePlayerAuth }, async (req, reply) => {
    const { checkoutRequestId } = req.params as { checkoutRequestId: string };
    try {
      const result = await mpesaService.getDepositStatus(checkoutRequestId, req.user!.userId);
      return reply.status(200).send({ success: true, ...result });
    } catch (err) {
      return mapError(err, reply);
    }
  });
};
