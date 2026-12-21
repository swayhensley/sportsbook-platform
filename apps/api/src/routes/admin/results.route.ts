import { FastifyPluginAsync, FastifyReply } from "fastify";
import { SettlementService } from "../../services/settlement.service.js";
import { AppError, SettleByResultSchema } from "@repo/shared";
import { requireAdmin } from "../../middleware/require-admin.js";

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

export interface AdminResultsRouteOptions {
  settlementService?: SettlementService;
}

/**
 * POST /
 * Manual result entry — Phase 1 primary settlement path. Accepts the FINAL SCORE
 * (homeScore/awayScore); outcomes are derived by the single grade() dispatch.
 * The score is persisted to MatchResult (the one result source) then settled.
 * Protected by requireAdmin (valid ADMIN JWT required).
 */
export const adminResultsRoute: FastifyPluginAsync<AdminResultsRouteOptions> = async (
  fastify,
  opts
) => {
  const service = opts.settlementService ?? new SettlementService();

  fastify.post("/", { preHandler: requireAdmin }, async (req, reply) => {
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
