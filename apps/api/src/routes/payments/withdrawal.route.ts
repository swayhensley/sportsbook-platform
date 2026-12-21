import { FastifyPluginAsync, FastifyReply } from "fastify";
import { WithdrawalService } from "../../services/withdrawal.service.js";
import { requirePlayerAuth } from "../../middleware/auth-guard.js";
import { requirePaymentEnabled } from "../../middleware/require-payments-enabled.js";
import { requireMinAppVersion } from "../../middleware/require-min-app-version.js";
import { PlatformFlagService } from "../../services/platform-flag.service.js";
import { PlatformConfigService } from "../../services/platform-config.service.js";
import { RequestWithdrawalSchema, AppError, PLATFORM_FLAG_WITHDRAWALS } from "@repo/shared";
import { config } from "../../config.js";
import { redis as redisSingleton } from "../../redis.js";
import { makeRedisRateLimit, type RateLimitRedis } from "../../lib/rate-limit.js";
import { OtpService } from "../../services/otp.service.js";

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

export interface WithdrawalRouteOptions {
  withdrawalService?: WithdrawalService;
  redis?: RateLimitRedis | null;
  rateLimitPaymentMax?: number;
  rateLimitPaymentWindowSecs?: number;
  otpService?: Pick<OtpService, "verifyOtp" | "sendOtp">;
  platformFlagService?: PlatformFlagService;
  platformConfigService?: PlatformConfigService;
}

// ── Route plugin — mounted at /api/v1/payments/withdrawal ─────────────────────

export const withdrawalRoute: FastifyPluginAsync<WithdrawalRouteOptions> = async (
  fastify,
  opts
) => {
  const withdrawalService = opts.withdrawalService ?? new WithdrawalService();
  const otpService = opts.otpService ?? new OtpService();
  const platformFlagService = opts.platformFlagService ?? new PlatformFlagService();
  const platformConfigService = opts.platformConfigService ?? new PlatformConfigService();
  const redisClient = opts.redis !== undefined ? opts.redis : redisSingleton;

  // App-version floor (ADR-0008 M2). Runs AFTER auth, BEFORE the kill switch — a
  // below-floor client gets APP_UPGRADE_REQUIRED even while withdrawals are paused.
  const minAppVersion = requireMinAppVersion(platformConfigService);
  // Kill switch: withdrawal intake pause. Runs after auth, BEFORE the rate limiter
  // and the OTP send — a paused system 503s before any debit or OTP is issued.
  const withdrawalsEnabled = requirePaymentEnabled(PLATFORM_FLAG_WITHDRAWALS, platformFlagService);
  const paymentMax = opts.rateLimitPaymentMax ?? config.rateLimitPaymentMax;
  const paymentWindowSecs = opts.rateLimitPaymentWindowSecs ?? config.rateLimitPaymentWindowSecs;

  // userId-keyed payment limiter — same prefix/budget as routes/payments.ts.
  // Runs AFTER requirePlayerAuth so request.user is populated.
  const paymentRateLimit = redisClient
    ? makeRedisRateLimit({
        redis: redisClient,
        maxRequests: paymentMax,
        windowSecs: paymentWindowSecs,
        keyPrefix: "rl:payment",
        keyExtractor: (req) => req.user?.userId ?? null,
      })
    : null;

  /**
   * POST /
   * Request a withdrawal via M-Pesa B2C.
   * Debits the wallet immediately; funds arrive once Daraja confirms.
   * Rate-limited: RATE_LIMIT_PAYMENT_MAX/min keyed by userId.
   */
  fastify.post(
    "/",
    {
      preHandler: paymentRateLimit
        ? [requirePlayerAuth, minAppVersion, withdrawalsEnabled, paymentRateLimit]
        : [requirePlayerAuth, minAppVersion, withdrawalsEnabled],
    },
    async (req, reply) => {
      const body = RequestWithdrawalSchema.safeParse(req.body);
      if (!body.success) {
        return reply.status(400).send({
          success: false,
          error: "Validation error",
          code: "VALIDATION_ERROR",
          details: body.error.format(),
        });
      }
      try {
        // B-12: OTP step-up above the configurable re-auth threshold (CLAUDE.md §5).
        // The route only SENDS the code (the 401 trigger); WithdrawalService is
        // the single authority that VERIFIES-and-consumes it, atomic with the
        // wallet debit — verifying here too would burn the single-use code
        // before the service could check it.
        if (body.data.amount > config.withdrawalReauthThreshold && !body.data.otpCode) {
          // Trigger an OTP send, then ask the client to re-submit with the code.
          // No debit happens here.
          //
          // The code goes to the REGISTERED number, never a body-supplied one:
          // sending it to an attacker-chosen line would hand them the very
          // approval they need. resolveDestination also rejects a mismatched
          // body `phone` (422) BEFORE this send, so a redirect attempt costs the
          // account nothing — not even an SMS.
          const destination = await withdrawalService.resolveDestination(
            req.user!.userId,
            body.data.phone
          );
          const { expiresIn } = await otpService.sendOtp(destination);
          return reply.status(401).send({
            success: false,
            error: `Verification code required for withdrawals above KES ${config.withdrawalReauthThreshold.toLocaleString("en-KE")}`,
            code: "OTP_REQUIRED",
            expiresIn,
          });
        }

        const result = await withdrawalService.requestWithdrawal(
          req.user!.userId,
          body.data.amount,
          body.data.phone,
          body.data.otpCode
        );
        return reply.status(202).send({ success: true, ...result });
      } catch (err) {
        return mapError(err, reply);
      }
    }
  );

  /**
   * GET /:withdrawalId
   * Poll withdrawal status — reads from DB only, never calls Daraja.
   */
  fastify.get("/:withdrawalId", { preHandler: requirePlayerAuth }, async (req, reply) => {
    const { withdrawalId } = req.params as { withdrawalId: string };
    try {
      const result = await withdrawalService.getWithdrawalStatus(withdrawalId, req.user!.userId);
      return reply.status(200).send({ success: true, ...result });
    } catch (err) {
      return mapError(err, reply);
    }
  });
};

