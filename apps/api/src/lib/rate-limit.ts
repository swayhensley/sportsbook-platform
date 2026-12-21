import type { FastifyRequest, FastifyReply } from "fastify";

// Duck-typed: compatible with ioredis.Redis and test mocks
export interface RateLimitRedis {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number | string>;
  ttl(key: string): Promise<number>;
}

export interface RedisRateLimitOptions {
  redis: RateLimitRedis;
  maxRequests: number;
  windowSecs: number;
  keyPrefix: string;
  keyExtractor: (req: FastifyRequest) => string | null;
}

/**
 * Factory for a Fastify preHandler that enforces a Redis-backed rate limit.
 * Use this for phone-keyed (OTP) and userId-keyed (payments) limits where
 * the key is only available AFTER body parsing or auth preHandler runs.
 * IP-keyed limits use @fastify/rate-limit config.rateLimit instead.
 */
export function makeRedisRateLimit(opts: RedisRateLimitOptions) {
  return async function redisRateLimitHandler(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const keyPart = opts.keyExtractor(request);
    if (!keyPart) return;

    const key = `${opts.keyPrefix}:${keyPart}`;
    let count: number;
    try {
      count = await opts.redis.incr(key);
      if (count === 1) await opts.redis.expire(key, opts.windowSecs);
    } catch (err) {
      request.log.warn({ err }, "[rate-limit] Redis unavailable — skipping");
      return;
    }

    if (count > opts.maxRequests) {
      let retryAfter = opts.windowSecs;
      try {
        retryAfter = Math.max(await opts.redis.ttl(key), 1);
      } catch { /* best-effort */ }
      request.log.warn({ key, count }, "[rate-limit] limit exceeded");
      void reply
        .status(429)
        .header("Retry-After", String(retryAfter))
        .send({
          success: false,
          error: "Too many requests — please try again shortly.",
          code: "RATE_LIMITED",
          retryAfter,
        });
    }
  };
}
