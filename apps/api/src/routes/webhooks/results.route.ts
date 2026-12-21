import { FastifyPluginAsync, FastifyReply } from "fastify";
import { SettlementService } from "../../services/settlement.service.js";
import { AppError, SettleByResultSchema } from "@repo/shared";
import { config } from "../../config.js";
import { verifyToken } from "../../lib/verify-token.js";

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

export interface ResultsWebhookRouteOptions {
  settlementService?: SettlementService;
  webhookSecret?: string; // injectable for tests; falls back to config
}

/**
 * POST /
 * Signed result ingestion webhook — wired for Phase 2 provider integration.
 * Accepts the final score, persists it to MatchResult, and settles via the same
 * SettlementService.recordResultAndSettle as the admin route.
 *
 * Protected by X-Result-Signature header (shared secret). Verification always
 * runs — there is no "secret absent → skip" escape hatch.
 */
export const resultsWebhookRoute: FastifyPluginAsync<ResultsWebhookRouteOptions> = async (
  fastify,
  opts
) => {
  const service = opts.settlementService ?? new SettlementService();
  const secret =
    opts.webhookSecret !== undefined ? opts.webhookSecret : config.resultWebhookSecret;

  fastify.post("/", async (req, reply) => {
    // Signature validation — always runs, no escape hatch
    const provided = req.headers["x-result-signature"];
    if (typeof provided !== "string" || !verifyToken(provided, secret)) {
      fastify.log.warn(
        { provider: "results-provider", ip: req.ip, reason: "invalid x-result-signature" },
        "Webhook rejected: invalid signature"
      );
      return reply.status(401).send({
        success: false,
        error: "Unauthorized",
        code: "INVALID_SIGNATURE",
      });
    }

    const parsed = SettleByResultSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        code: "VALIDATION_ERROR",
        details: parsed.error.format(),
      });
    }

    try {
      const { eventId, homeScore, awayScore } = parsed.data;
      const result = await service.recordResultAndSettle(eventId, { homeScore, awayScore });
      return reply.status(200).send({ success: true, ...result });
    } catch (err) {
      return mapError(err, reply);
    }
  });
};
