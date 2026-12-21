import { FastifyInstance, FastifyPluginAsync } from "fastify";
import { CasinoService } from "../services/casino.service.js";
import { requirePlayerAuth } from "../middleware/auth-guard.js";
import { GameQuerySchema, GameLaunchRequestSchema } from "@repo/shared";
import { z } from "zod";

export const gamesRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const casinoService = new CasinoService();

  // Helper to handle service-layer or database errors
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
    return reply.status(500).send({
      success: false,
      error: error.message || "Internal Server Error",
    });
  };

  /**
   * GET /games
   * Fetch paginated list of active games with filters (type, provider, search)
   */
  fastify.get("/", async (request, reply) => {
    const parseResult = GameQuerySchema.safeParse(request.query);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        details: parseResult.error.format(),
      });
    }

    try {
      const data = await casinoService.getGamesList(parseResult.data);
      return reply.status(200).send({
        success: true,
        data: data.games,
        pagination: {
          limit: parseResult.data.limit,
          offset: parseResult.data.offset,
          total: data.total,
        },
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /**
   * GET /games/categories
   * Fetch active game categories with counts
   */
  fastify.get("/categories", async (request, reply) => {
    try {
      const data = await casinoService.getCategoriesList();
      return reply.status(200).send({
        success: true,
        data,
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /**
   * GET /games/providers
   * Fetch active game providers
   */
  fastify.get("/providers", async (request, reply) => {
    try {
      const data = await casinoService.getProvidersList();
      return reply.status(200).send({
        success: true,
        data,
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /**
   * GET /games/:slug
   * Retrieve details for a single game
   */
  fastify.get("/:slug", async (request, reply) => {
    const paramsSchema = z.object({
      slug: z.string().min(1),
    });

    const parseResult = paramsSchema.safeParse(request.params);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid slug parameter",
      });
    }

    try {
      const data = await casinoService.getGameDetail(parseResult.data.slug);
      return reply.status(200).send({
        success: true,
        data,
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /**
   * POST /games/:slug/launch
   * Launch a game session and retrieve its iframe URL (auth gated)
   */
  fastify.post("/:slug/launch", { preHandler: [requirePlayerAuth] }, async (request, reply) => {
    const paramsSchema = z.object({
      slug: z.string().min(1),
    });

    const paramsResult = paramsSchema.safeParse(request.params);
    const bodyResult = GameLaunchRequestSchema.safeParse(request.body || {});

    if (!paramsResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid slug parameter",
      });
    }

    if (!bodyResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        details: bodyResult.error.format(),
      });
    }

    try {
      const userId = request.user!.userId;
      const ipAddress = request.ip;
      const userAgent = request.headers["user-agent"];
      
      const data = await casinoService.launchGame(
        userId,
        paramsResult.data.slug,
        ipAddress,
        userAgent
      );

      return reply.status(200).send({
        success: true,
        data,
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /**
   * POST /games/sessions/:sessionId/end
   * End an active game session (draining transfer wallet back to Sportsbook Platform)
   */
  fastify.post("/sessions/:sessionId/end", { preHandler: [requirePlayerAuth] }, async (request, reply) => {
    const paramsSchema = z.object({
      sessionId: z.string().min(1),
    });

    const paramsResult = paramsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid sessionId parameter",
      });
    }

    try {
      const userId = request.user!.userId;
      const refundAmount = await casinoService.endPalaceSession(
        paramsResult.data.sessionId,
        userId
      );

      return reply.status(200).send({
        success: true,
        data: {
          refundAmount,
        },
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });
};
