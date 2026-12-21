import { FastifyPluginAsync } from "fastify";
import { AdminService } from "../../services/admin.service.js";
import { requireAdmin } from "../../middleware/require-admin.js";

/**
 * Admin metrics — mounted at /api/v1/admin/metrics. ADMIN JWT required.
 * GET / → today's GGR, total bets, total stakes, open liability (architecture §3.4).
 */
export const adminMetricsRoute: FastifyPluginAsync = async (fastify) => {
  const adminService = new AdminService();

  fastify.get("/", { preHandler: requireAdmin }, async (_req, reply) => {
    const metrics = await adminService.getMetrics();
    return reply.send({ success: true, metrics });
  });
};
