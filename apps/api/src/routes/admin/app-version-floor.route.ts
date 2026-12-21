import { FastifyPluginAsync } from "fastify";
import { AppError, SetMinAppVersionSchema, PLATFORM_CONFIG_MIN_APP_VERSION } from "@repo/shared";
import { PlatformConfigService } from "../../services/platform-config.service.js";
import { requireAdmin } from "../../middleware/require-admin.js";

/**
 * App-version floor admin surface (ADR-0008 M2) — set/clear the money-endpoint
 * minimum client version live, no deploy. Mounted at
 * /api/v1/admin/app-version-floor. All routes require an ADMIN JWT (same pattern
 * as the payment switches). Every set/clear is audit-logged in the service
 * (who/when/old→new). Absent = no floor.
 */
export interface AppVersionFloorRouteOptions {
  platformConfigService?: PlatformConfigService;
}

export const appVersionFloorRoute: FastifyPluginAsync<AppVersionFloorRouteOptions> = async (
  fastify,
  opts
) => {
  const configService = opts.platformConfigService ?? new PlatformConfigService();

  // ── GET / — the current floor (or null when unset) ────────────────────────
  fastify.get("/", { preHandler: requireAdmin }, async (_req, reply) => {
    const minVersion = await configService.getMinAppVersion();
    return reply.send({ minVersion });
  });

  // ── PUT / — set the floor (persisted + audit-logged) ──────────────────────
  fastify.put("/", { preHandler: requireAdmin }, async (req, reply) => {
    const body = SetMinAppVersionSchema.safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        code: "VALIDATION_ERROR",
        details: body.error.format(),
      });
    }
    try {
      const result = await configService.setValue({
        key: PLATFORM_CONFIG_MIN_APP_VERSION,
        value: body.data.minVersion,
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });
      return reply.send({ minVersion: result.value });
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({ success: false, error: err.message, code: err.code });
      }
      throw err;
    }
  });

  // ── DELETE / — clear the floor (persisted + audit-logged) ─────────────────
  fastify.delete("/", { preHandler: requireAdmin }, async (req, reply) => {
    try {
      const result = await configService.clearValue({
        key: PLATFORM_CONFIG_MIN_APP_VERSION,
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });
      return reply.send({ minVersion: result.value });
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({ success: false, error: err.message, code: err.code });
      }
      throw err;
    }
  });
};
