import { FastifyInstance, FastifyPluginAsync } from "fastify";
import { RiskEngineService } from "../services/risk/risk-engine.service.js";
import { ExposureService } from "../services/risk/exposure.service.js";
import { BettorProfileService } from "../services/risk/bettor-profile.service.js";
import { RiskCheckRequestSchema, ExposureRequestSchema, BettorProfileRequestSchema } from "@repo/shared";
import { z } from "zod";
import { requireAdmin } from "../middleware/require-admin.js";
import { requirePlayerAuth } from "../middleware/auth-guard.js";

export const riskRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const riskEngineService = new RiskEngineService();
  const exposureService = new ExposureService();
  const bettorProfileService = new BettorProfileService();

  /**
   * POST /risk/check
   * Gate bet slips through the risk model prior to placement
   */
  fastify.post("/check", { preHandler: [requirePlayerAuth] }, async (request, reply) => {
    const parseResult = RiskCheckRequestSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid request payload",
        details: parseResult.error.format(),
      });
    }

    try {
      const data = await riskEngineService.checkBetSlip(parseResult.data);
      return {
        success: true,
        data,
      };
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({
        success: false,
        error: error.message || "Failed to compile risk assessment",
      });
    }
  });

  /**
   * GET /risk/exposure/:eventId
   * Fetch current liability and exposure breakdown on an event (admin only)
   */
  fastify.get("/exposure/:eventId", { preHandler: [requireAdmin] }, async (request, reply) => {
    const paramsSchema = z.object({
      eventId: z.string().min(1),
    });

    const paramsResult = paramsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid eventId parameter",
      });
    }

    try {
      const data = await exposureService.getEventExposure(paramsResult.data.eventId);
      return {
        success: true,
        data,
      };
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({
        success: false,
        error: error.message || "Failed to fetch event exposure statistics",
      });
    }
  });

  /**
   * GET /risk/profile/:userId
   * Fetch a bettor's risk profile details and historical metrics (admin only)
   */
  fastify.get("/profile/:userId", { preHandler: [requireAdmin] }, async (request, reply) => {
    const paramsSchema = z.object({
      userId: z.string().min(1),
    });

    const paramsResult = paramsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid userId parameter",
      });
    }

    try {
      const data = await bettorProfileService.getProfile(paramsResult.data.userId);
      return {
        success: true,
        data,
      };
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({
        success: false,
        error: error.message || "Failed to fetch bettor profile data",
      });
    }
  });
};
