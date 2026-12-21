/**
 * Rate-limiting tests — B-04 regression guard.
 *
 * RL-1: POST /auth/login     — IP-keyed (@fastify/rate-limit) → 429 after RATE_LIMIT_LOGIN_MAX/min
 * RL-2: POST /auth/otp/send  — phone-keyed (Redis preHandler)  → 429 after RATE_LIMIT_OTP_MAX/min
 * RL-3: POST /payments/deposit — userId-keyed (Redis preHandler) → 429 after RATE_LIMIT_PAYMENT_MAX/min
 *
 * RL-1 requires real Redis (available in CI via REDIS_URL); skips gracefully when Redis
 * is not reachable. RL-2 and RL-3 use mock Redis (same pattern as place.route.test.ts).
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify, { type FastifyError } from "fastify";
import rateLimit from "@fastify/rate-limit";
import { authRoutes } from "../routes/auth.js";
import { paymentRoutes } from "../routes/payments.js";
import { signAccessToken } from "../lib/jwt.js";
import { config } from "../config.js";
import type { RateLimitRedis } from "../lib/rate-limit.js";

// ── Mock Redis ────────────────────────────────────────────────────────────────

function makeMockRedis(startCount: number, fixedTtl = 30): RateLimitRedis {
  let count = startCount;
  return {
    incr: async () => ++count,
    expire: async () => 1,
    ttl: async () => fixedTtl,
  };
}

// ── RL-1: Login rate limit (IP-keyed via @fastify/rate-limit) ────────────────

test("RL-1: POST /auth/login — IP-keyed — trips 429 after RATE_LIMIT_LOGIN_MAX requests", async () => {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    console.log("# RL-1 skipped: REDIS_URL not set");
    return;
  }

  const { Redis } = await import("ioredis");
  const testRedis = new Redis(redisUrl, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    lazyConnect: true,
    connectTimeout: 3000,
  });

  let redisReady = false;
  try {
    await Promise.race([
      testRedis.connect().then(() => { redisReady = true; }),
      new Promise<void>((_, rej) => setTimeout(() => rej(new Error("connect timeout")), 3500)),
    ]);
  } catch {
    testRedis.disconnect();
    console.log("# RL-1 skipped: could not connect to Redis");
    return;
  }

  if (!redisReady) {
    testRedis.disconnect();
    console.log("# RL-1 skipped: Redis not ready");
    return;
  }

  const app = Fastify({ logger: false });
  const loginMax = config.rateLimitLoginMax;

  await app.register(rateLimit, {
    global: false,
    redis: testRedis,
    keyGenerator: (req) => req.ip,
    addHeaders: {
      "x-ratelimit-limit": true,
      "x-ratelimit-remaining": true,
      "x-ratelimit-reset": true,
      "retry-after": true,
    },
    onExceeded: (_req, key) => { void key; },
  });

  app.setErrorHandler((error: FastifyError, _req, reply) => {
    if (error.statusCode === 429) {
      const retryAfterHeader = reply.getHeader("retry-after") as string | undefined;
      const retryAfter = retryAfterHeader ? parseInt(retryAfterHeader, 10) : 60;
      return reply.status(429).send({
        success: false,
        error: error.message,
        code: "RATE_LIMITED",
        retryAfter,
      });
    }
    const statusCode = error.statusCode ?? 500;
    return reply.status(statusCode).send({
      success: false,
      error: error.message ?? "Internal Server Error",
    });
  });

  await app.register(authRoutes, { prefix: "/auth", redis: null });
  await app.ready();

  // Unique IP per test run — prevents collisions with prior runs within the same window
  const testIp = `10.${(Math.random() * 253 + 1 | 0)}.${(Math.random() * 253 + 1 | 0)}.${(Math.random() * 253 + 1 | 0)}`;
  const payload = JSON.stringify({ phone: "+254712345678", password: "wrong-password" });
  const headers = { "content-type": "application/json" };

  try {
    for (let i = 0; i < loginMax; i++) {
      await app.inject({ method: "POST", url: "/auth/login", remoteAddress: testIp, payload, headers });
    }
    const res = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: testIp, payload, headers });
    assert.equal(res.statusCode, 429, `Expected 429 on request ${loginMax + 1}, got ${res.statusCode}`);
    const body = res.json<{ code: string; retryAfter: number }>();
    assert.equal(body.code, "RATE_LIMITED");
    assert.ok(typeof body.retryAfter === "number" && body.retryAfter > 0, "retryAfter must be positive");
    assert.ok(res.headers["retry-after"], "Retry-After header must be present");
  } finally {
    await app.close();
    await testRedis.quit().catch(() => void 0);
  }
});

// ── RL-2: OTP send rate limit (phone-keyed via Redis preHandler) ──────────────

test("RL-2: POST /auth/otp/send — phone-keyed — trips 429 after RATE_LIMIT_OTP_MAX requests", async () => {
  // Start at max so the NEXT incr (→ max+1) exceeds the limit (count > max)
  const mockRedis = makeMockRedis(config.rateLimitOtpMax);
  const app = Fastify({ logger: false });
  await app.register(authRoutes, {
    prefix: "/auth",
    redis: mockRedis,
    rateLimitOtpMax: config.rateLimitOtpMax,
    rateLimitOtpWindowSecs: 60,
  });
  await app.ready();

  try {
    const res = await app.inject({
      method: "POST",
      url: "/auth/otp/send",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify({ phone: "+254700000001" }),
    });

    assert.equal(res.statusCode, 429, `Expected 429, got ${res.statusCode}`);
    const body = res.json<{ code: string; retryAfter: number }>();
    assert.equal(body.code, "RATE_LIMITED");
    assert.ok(typeof body.retryAfter === "number" && body.retryAfter > 0);
    assert.ok(res.headers["retry-after"], "Retry-After header must be present");
  } finally {
    await app.close();
  }
});

// ── RL-3: Payment deposit rate limit (userId-keyed via Redis preHandler) ───────

test("RL-3: POST /payments/deposit — userId-keyed — trips 429 after RATE_LIMIT_PAYMENT_MAX requests", async () => {
  // Start at max so the NEXT incr (→ max+1) exceeds the limit (count > max)
  const mockRedis = makeMockRedis(config.rateLimitPaymentMax);
  const app = Fastify({ logger: false });
  await app.register(paymentRoutes, {
    prefix: "/payments",
    redis: mockRedis,
    rateLimitPaymentMax: config.rateLimitPaymentMax,
    rateLimitPaymentWindowSecs: 60,
  });
  await app.ready();

  const token = `Bearer ${signAccessToken({ userId: "user-rl-test", role: "PLAYER" })}`;

  try {
    const res = await app.inject({
      method: "POST",
      url: "/payments/deposit",
      headers: { "content-type": "application/json", authorization: token },
      payload: JSON.stringify({
        amount: "100.00",
        phone: "+254700000002",
        idempotencyKey: "idem-rl-3",
      }),
    });

    assert.equal(res.statusCode, 429, `Expected 429, got ${res.statusCode}`);
    const body = res.json<{ code: string; retryAfter: number }>();
    assert.equal(body.code, "RATE_LIMITED");
    assert.ok(typeof body.retryAfter === "number" && body.retryAfter > 0);
    assert.ok(res.headers["retry-after"], "Retry-After header must be present");
  } finally {
    await app.close();
  }
});
