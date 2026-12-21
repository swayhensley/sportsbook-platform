import { FastifyInstance, FastifyPluginAsync, FastifyReply } from "fastify";
import { PaymentService } from "../services/payment.service.js";
import { requirePlayerAuth } from "../middleware/auth-guard.js";
import { DepositRequestSchema } from "@repo/shared";
import { z } from "zod";
import { config } from "../config.js";
import { redis as redisSingleton } from "../redis.js";
import { makeRedisRateLimit, type RateLimitRedis } from "../lib/rate-limit.js";

export interface PaymentRouteOptions {
  redis?: RateLimitRedis | null;
  rateLimitPaymentMax?: number;
  rateLimitPaymentWindowSecs?: number;
}

function handleError(error: unknown, reply: FastifyReply): ReturnType<FastifyReply["send"]> {
  const err = error as { statusCode?: number; message?: string; code?: string; details?: unknown };
  if (err.statusCode) {
    return reply.status(err.statusCode).send({
      success: false,
      error: err.message,
      code: err.code,
      details: err.details,
    });
  }
  return reply.status(500).send({
    success: false,
    error: err.message || "Internal Server Error",
  });
}

export const paymentRoutes: FastifyPluginAsync<PaymentRouteOptions> = async (
  fastify: FastifyInstance,
  opts: PaymentRouteOptions
) => {
  const paymentService = new PaymentService();
  const redisClient = opts.redis !== undefined ? opts.redis : redisSingleton;
  const paymentMax = opts.rateLimitPaymentMax ?? config.rateLimitPaymentMax;
  const paymentWindowSecs = opts.rateLimitPaymentWindowSecs ?? config.rateLimitPaymentWindowSecs;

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
   * POST /payments/deposit
   * Rate-limited: RATE_LIMIT_PAYMENT_MAX/min keyed by userId.
   * Guard runs AFTER requirePlayerAuth so request.user is populated.
   */
  fastify.post(
    "/deposit",
    {
      preHandler: paymentRateLimit
        ? [requirePlayerAuth, paymentRateLimit]
        : [requirePlayerAuth],
    },
    async (request, reply) => {
      const parseResult = DepositRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: "Validation error",
          details: parseResult.error.format(),
        });
      }
      try {
        const userId = request.user!.userId;
        const { amount, phone, idempotencyKey } = parseResult.data;
        const transaction = await paymentService.initiateDeposit({
          userId,
          amount: parseFloat(amount),
          phone,
          idempotencyKey,
        });
        return reply.status(200).send({
          success: true,
          data: {
            id: transaction.id,
            type: transaction.type,
            status: transaction.status,
            amount: Number(transaction.amount).toFixed(2),
            currency: transaction.currency,
            customerPhone: transaction.customerPhone,
            providerReference: transaction.providerReference,
            requestedAt: transaction.requestedAt.toISOString(),
          },
        });
      } catch (error) {
        fastify.log.error(error);
        return handleError(error, reply);
      }
    }
  );

  /**
   * GET /payments/status/:id
   */
  fastify.get("/status/:id", { preHandler: [requirePlayerAuth] }, async (request, reply) => {
    const paramsSchema = z.object({
      id: z.string().uuid("Invalid transaction ID format"),
    });
    const parseResult = paramsSchema.safeParse(request.params);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        details: parseResult.error.format(),
      });
    }
    try {
      const transaction = await paymentService.getTransactionStatus(parseResult.data.id);
      if (!transaction) {
        return reply.status(404).send({ success: false, error: "Transaction not found" });
      }
      const userId = request.user!.userId;
      if (transaction.userId !== userId) {
        return reply.status(403).send({ success: false, error: "Access denied" });
      }
      return reply.status(200).send({
        success: true,
        data: {
          id: transaction.id,
          type: transaction.type,
          status: transaction.status,
          amount: Number(transaction.amount).toFixed(2),
          currency: transaction.currency,
          customerPhone: transaction.customerPhone,
          providerReference: transaction.providerReference,
          providerStatus: transaction.providerStatus,
          failureReason: transaction.failureReason,
          completedAt: transaction.completedAt ? transaction.completedAt.toISOString() : null,
          requestedAt: transaction.requestedAt.toISOString(),
        },
      });
    } catch (error) {
      fastify.log.error(error);
      return handleError(error, reply);
    }
  });
};
