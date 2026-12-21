import { FastifyInstance, FastifyPluginAsync } from "fastify";
import { CasinoService } from "../../services/casino.service.js";
import { z } from "zod";

export const casinoWebhooksRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const casinoService = new CasinoService();

  // Helper to handle service-layer or database errors.
  // §4: never leak internal error messages/details to the caller. The full error
  // is logged server-side (Pino) only. Typed AppErrors return their safe `code`
  // (an enum, not internal text) with a generic message; everything else is a
  // generic 500. Status codes are preserved.
  const handleError = (error: any, reply: any) => {
    fastify.log.error(error, "[casino-webhook] handler error");
    if (error.statusCode) {
      return reply.status(error.statusCode).send({
        success: false,
        error: "Webhook request rejected",
        code: error.code,
      });
    }
    return reply.status(500).send({
      success: false,
      error: "Internal server error",
    });
  };

  // Zod schema to validate seamless wallet webhook payloads
  const WebhookPayloadSchema = z.object({
    userId: z.string().min(1, "userId is required"),
    sessionId: z.string().min(1, "sessionId is required"),
    roundId: z.string().min(1, "roundId is required"),
    amount: z.number().nonnegative("amount must be non-negative"),
    reference: z.string().min(1, "reference is required"),
    idempotencyKey: z.string().min(1, "idempotencyKey is required"),
    metadata: z.any().optional(),
  });

  const paramsSchema = z.object({
    provider: z.string().min(1),
  });

  /**
   * POST /webhooks/providers/:provider/debit
   * Debit stake from player wallet (seamless callback)
   */
  fastify.post("/providers/:provider/debit", async (request, reply) => {
    const paramsResult = paramsSchema.safeParse(request.params);
    const bodyResult = WebhookPayloadSchema.safeParse(request.body);

    if (!paramsResult.success) {
      return reply.status(400).send({ success: false, error: "Invalid provider parameter" });
    }
    if (!bodyResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        details: bodyResult.error.format(),
      });
    }

    try {
      const provider = paramsResult.data.provider;
      const { availableBalance, transactionId } = await casinoService.handleSeamlessWebhook(
        provider,
        "debit",
        bodyResult.data
      );

      return reply.status(200).send({
        success: true,
        balance: availableBalance,
        transactionId,
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /**
   * POST /webhooks/providers/:provider/credit
   * Credit payout/winnings to player wallet (seamless callback)
   */
  fastify.post("/providers/:provider/credit", async (request, reply) => {
    const paramsResult = paramsSchema.safeParse(request.params);
    const bodyResult = WebhookPayloadSchema.safeParse(request.body);

    if (!paramsResult.success) {
      return reply.status(400).send({ success: false, error: "Invalid provider parameter" });
    }
    if (!bodyResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        details: bodyResult.error.format(),
      });
    }

    try {
      const provider = paramsResult.data.provider;
      const { availableBalance, transactionId } = await casinoService.handleSeamlessWebhook(
        provider,
        "credit",
        bodyResult.data
      );

      return reply.status(200).send({
        success: true,
        balance: availableBalance,
        transactionId,
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /**
   * POST /webhooks/providers/:provider/rollback
   * Rollback stake or refund player transaction
   */
  fastify.post("/providers/:provider/rollback", async (request, reply) => {
    const paramsResult = paramsSchema.safeParse(request.params);
    const bodyResult = WebhookPayloadSchema.safeParse(request.body);

    if (!paramsResult.success) {
      return reply.status(400).send({ success: false, error: "Invalid provider parameter" });
    }
    if (!bodyResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        details: bodyResult.error.format(),
      });
    }

    try {
      const provider = paramsResult.data.provider;
      const { availableBalance, transactionId } = await casinoService.handleSeamlessWebhook(
        provider,
        "rollback",
        bodyResult.data
      );

      return reply.status(200).send({
        success: true,
        balance: availableBalance,
        transactionId,
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });
};
