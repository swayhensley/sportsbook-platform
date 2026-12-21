import { FastifyInstance, FastifyPluginAsync, FastifyReply } from "fastify";
import { Redis } from "ioredis";
import { BetService } from "../../services/bet.service.js";
import { requirePlayerAuth } from "../../middleware/auth-guard.js";
import { requireMinAppVersion } from "../../middleware/require-min-app-version.js";
import { PlatformConfigService } from "../../services/platform-config.service.js";
import { PlaceBetSchema, AppError } from "@repo/shared";
import { redis as redisSingleton } from "../../redis.js";

// ── Rate limiter — 10 bets / 60 s / user (Section 3.2) ──────────────────────
async function rateLimitBets(
  redisClient: Redis,
  userId: string
): Promise<{ allowed: boolean; retryAfter: number }> {
  const key = `rate:bets:${userId}`;
  const count = await redisClient.incr(key);
  if (count === 1) await redisClient.expire(key, 60);
  if (count > 10) {
    const ttl = await redisClient.ttl(key);
    return { allowed: false, retryAfter: Math.max(ttl, 1) };
  }
  return { allowed: true, retryAfter: 0 };
}

// ── Error mapper — Section 3.2 error contract ────────────────────────────────
function mapServiceError(err: unknown, reply: FastifyReply): ReturnType<FastifyReply["send"]> {
  if (err instanceof AppError) {
    return reply.status(err.statusCode).send({
      success: false,
      error: err.message,
      code: err.code,
      details: err.details,
    });
  }
  console.error("[place] Unhandled bet error:", err);
  return reply.status(500).send({
    success: false,
    error: "Bet NOT placed. Please try again.",
    code: "DEFAULT",
  });
}

// ── Injectable options (for testing without live Redis / DB) ─────────────────
export interface PlaceRouteOptions {
  betService?: BetService;
  redis?: Redis | null;
  platformConfigService?: PlatformConfigService;
}

// ── Route plugin ─────────────────────────────────────────────────────────────
export const betsPlaceRoute: FastifyPluginAsync<PlaceRouteOptions> = async (
  fastify: FastifyInstance,
  opts: PlaceRouteOptions
) => {
  const betService = opts.betService ?? new BetService();
  const redisClient = opts.redis !== undefined ? opts.redis : redisSingleton;
  const platformConfigService = opts.platformConfigService ?? new PlatformConfigService();

  // App-version floor (ADR-0008 M2). Runs AFTER auth. Bet placement has no kill
  // switch, so the floor is the only version gate here.
  const minAppVersion = requireMinAppVersion(platformConfigService);

  /**
   * POST /place — mounted at /api/v1/bets so the full path is POST /api/v1/bets/place.
   * (Prefix + route path, no trailing slash ambiguity.)
   */
  fastify.post("/place", { preHandler: [requirePlayerAuth, minAppVersion] }, async (req, reply) => {
    const body = PlaceBetSchema.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ success: false, error: "Validation error", code: "VALIDATION_ERROR", details: body.error.format() });
    if (redisClient) {
      try {
        const rl = await rateLimitBets(redisClient, req.user!.userId);
        if (!rl.allowed) return reply.status(429).send({ success: false, error: "Too many bets — try again shortly", code: "RATE_LIMITED", retryAfter: rl.retryAfter });
      } catch (rlErr: any) {
        // Redis unavailable — skip rate limiting rather than blocking bets
        fastify.log.warn(`[place] Rate limiter unavailable: ${rlErr.message}`);
      }
    }
    try {
      const result = await betService.placeBet(req.user!.userId, body.data);
      return reply.status(201).send({ success: true, ...result });
    } catch (err) { return mapServiceError(err, reply); }
  });
};
