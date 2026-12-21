import { FastifyPluginAsync } from "fastify";
import { AppError, SetPlatformFlagSchema } from "@repo/shared";
import { PlatformFlagService } from "../../services/platform-flag.service.js";
import { requireAdmin } from "../../middleware/require-admin.js";

/**
 * Payment kill-switch admin surface — flip deposit/withdrawal intake live, no deploy.
 * Mounted at /api/v1/admin/payments/switches. All routes require an ADMIN JWT (same
 * pattern as the reconciliation/DLQ ops routes). Every flip is audit-logged in the
 * service (who/when/which/old→new).
 */
export interface PaymentSwitchesRouteOptions {
  platformFlagService?: PlatformFlagService;
}

export const paymentSwitchesRoute: FastifyPluginAsync<PaymentSwitchesRouteOptions> = async (
  fastify,
  opts
) => {
  const flags = opts.platformFlagService ?? new PlatformFlagService();

  // ── GET / — current state of both switches ───────────────────────────────
  fastify.get("/", { preHandler: requireAdmin }, async (_req, reply) => {
    const state = await flags.getAll();
    return reply.send({ flags: state });
  });

  // ── POST / — flip one switch (persisted + audit-logged) ───────────────────
  fastify.post("/", { preHandler: requireAdmin }, async (req, reply) => {
    const body = SetPlatformFlagSchema.safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        code: "VALIDATION_ERROR",
        details: body.error.format(),
      });
    }
    try {
      const result = await flags.setFlag({
        key: body.data.flag,
        enabled: body.data.enabled,
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });
      return reply.send({ flag: result.key, enabled: result.enabled });
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({
          success: false,
          error: err.message,
          code: err.code,
        });
      }
      throw err;
    }
  });
};
