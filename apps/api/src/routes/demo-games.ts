import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { AppError } from "@repo/shared";
import { z } from "zod";
import { requirePlayerAuth } from "../middleware/auth-guard.js";
import { DemoCasinoService } from "../services/demo-casino.service.js";

const StakeSchema = z.object({
  stake: z.number().min(10, "Minimum stake is KES 10").max(10_000, "Maximum stake is KES 10,000").multipleOf(0.01),
});

/**
 * Play-money demo games, mounted at /api/v1/games.
 *
 * Every route needs a logged-in player, and the player comes from the token, never
 * from the body. No route accepts a win amount: DemoCasinoService decides it.
 */
export const demoGamesRoutes: FastifyPluginAsync<{ service?: DemoCasinoService }> = async (
  fastify,
  opts
) => {
  const service = opts.service ?? new DemoCasinoService();

  const run = async (reply: FastifyReply, action: () => Promise<unknown>) => {
    try {
      return reply.status(200).send({ success: true, data: await action() });
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({ success: false, error: err.message, code: err.code });
      }
      fastify.log.error(err, "[demo-games] unexpected error");
      return reply.status(500).send({ success: false, error: "Something went wrong. Please try again." });
    }
  };

  const withStake = async (
    body: unknown,
    reply: FastifyReply,
    action: (stake: number) => Promise<unknown>
  ) => {
    const parsed = StakeSchema.safeParse(body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: parsed.error.issues[0]!.message,
        code: "VALIDATION_ERROR",
      });
    }
    return run(reply, () => action(parsed.data.stake));
  };

  const guard = { preHandler: [requirePlayerAuth] };

  fastify.post<{ Params: { sessionId: string } }>("/sessions/:sessionId/spin", guard, (req, reply) =>
    withStake(req.body, reply, (stake) => service.spin(req.user!.userId, req.params.sessionId, stake))
  );

  fastify.post<{ Params: { sessionId: string } }>("/sessions/:sessionId/crash", guard, (req, reply) =>
    withStake(req.body, reply, (stake) =>
      service.startCrash(req.user!.userId, req.params.sessionId, stake)
    )
  );

  fastify.post<{ Params: { roundId: string } }>("/rounds/:roundId/cashout", guard, (req, reply) =>
    run(reply, () => service.cashOut(req.user!.userId, req.params.roundId))
  );

  // POST, not GET: checking a crashed flight also settles it.
  fastify.post<{ Params: { roundId: string } }>("/rounds/:roundId/status", guard, (req, reply) =>
    run(reply, () => service.crashStatus(req.user!.userId, req.params.roundId))
  );
};
