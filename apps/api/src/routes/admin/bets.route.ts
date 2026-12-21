import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { BetStatus } from "@repo/db";
import { AdminService } from "../../services/admin.service.js";
import { requireAdmin } from "../../middleware/require-admin.js";

/**
 * Admin bets — mounted at /api/v1/admin/bets. ADMIN JWT required.
 * GET / → cursor-paginated cross-user bet list, optional ?status= filter
 * (architecture §3.4).
 */
const querySchema = z.object({
  status: z.nativeEnum(BetStatus).optional(),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminBetsRoute: FastifyPluginAsync = async (fastify) => {
  const adminService = new AdminService();

  fastify.get("/", { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        code: "VALIDATION_ERROR",
        details: parsed.error.format(),
      });
    }

    const { status, cursor, limit } = parsed.data;
    const result = await adminService.listBets({ status, cursor, limit });
    return reply.send({ success: true, ...result });
  });
};
