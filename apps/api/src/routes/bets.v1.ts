import { FastifyInstance, FastifyPluginAsync } from "fastify";
import { BetService } from "../services/bet.service.js";
import { requirePlayerAuth } from "../middleware/auth-guard.js";
import { config } from "../config.js";

export const betsV1Routes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const betService = new BetService();

  const handleError = (error: any, reply: any) => {
    fastify.log.error(error);
    if (error.statusCode) {
      return reply.status(error.statusCode).send({
        success: false,
        error: error.message,
        code: error.code,
        details: error.details,
      });
    }
    return reply.status(500).send({ success: false, error: "Something went wrong" });
  };

  /** GET / — paginated bet history */
  fastify.get("/", { preHandler: requirePlayerAuth }, async (req, reply) => {
    const { page = "1", limit = "20", status } = req.query as any;
    try {
      const bets = await betService.getPlayerBets(req.user!.userId, parseInt(page), parseInt(limit), status);
      return reply.send({ success: true, bets });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /** GET /:betId — single bet detail */
  fastify.get("/:betId", { preHandler: requirePlayerAuth }, async (req, reply) => {
    const { betId } = req.params as { betId: string };
    try {
      const bet = await betService.getBetById(req.user!.userId, betId);
      return reply.send({ success: true, bet });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /** POST /:betId/cashout — cash out an open bet */
  fastify.post("/:betId/cashout", { preHandler: requirePlayerAuth }, async (req, reply) => {
    // Disabled for launch: cashout's ledger posting is single-entry (breaks Σ=0)
    // and its price is a placeholder. Gated off until the pricing + double-entry
    // PR lands. BetService.cashoutBet is left intact behind this flag.
    if (!config.cashoutEnabled) {
      return reply.status(403).send({
        success: false,
        error: "Cashout is currently unavailable.",
        code: "CASHOUT_DISABLED",
      });
    }
    const { betId } = req.params as { betId: string };
    try {
      const result = await betService.cashoutBet(req.user!.userId, betId);
      return reply.send({ success: true, ...result });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });
};
