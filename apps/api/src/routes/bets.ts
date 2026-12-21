import { FastifyInstance, FastifyPluginAsync } from "fastify";
import { BetService } from "../services/bet.service.js";
import { requirePlayerAuth } from "../middleware/auth-guard.js";
import { PlaceBetRequestSchema } from "@repo/shared";

export const betsRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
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
    return reply.status(500).send({ success: false, error: "Bet NOT placed. Please try again." });
  };

  /** POST /bets/place — place a single or acca bet */
  fastify.post("/place", { preHandler: requirePlayerAuth }, async (req, reply) => {
    const parsed = PlaceBetRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ success: false, error: "Validation error", details: parsed.error.format() });
    try {
      const result = await betService.placeBet(req.user!.userId, parsed.data);
      return reply.status(201).send({ success: true, ...result });
    } catch (error: any) { return handleError(error, reply); }
  });

  /** GET /bets — paginated bet history */
  fastify.get("/", { preHandler: requirePlayerAuth }, async (req, reply) => {
    const { page = "1", limit = "20", status } = req.query as any;
    try {
      const bets = await betService.getPlayerBets(req.user!.userId, parseInt(page), parseInt(limit), status);
      return reply.send({ success: true, bets });
    } catch (error: any) { return handleError(error, reply); }
  });

  /** GET /bets/:betId — single bet detail */
  fastify.get("/:betId", { preHandler: requirePlayerAuth }, async (req, reply) => {
    const { betId } = req.params as { betId: string };
    try {
      const bets = await betService.getPlayerBets(req.user!.userId, 1, 1);
      const bet = bets.find((b) => b.id === betId);
      if (!bet) return reply.status(404).send({ success: false, error: "Bet not found" });
      return reply.send({ success: true, bet });
    } catch (error: any) { return handleError(error, reply); }
  });

  /** POST /bets/:betId/cashout — cash out an open bet */
  fastify.post("/:betId/cashout", { preHandler: requirePlayerAuth }, async (req, reply) => {
    const { betId } = req.params as { betId: string };
    try {
      const result = await betService.cashoutBet(req.user!.userId, betId);
      return reply.send({ success: true, ...result });
    } catch (error: any) { return handleError(error, reply); }
  });
};
