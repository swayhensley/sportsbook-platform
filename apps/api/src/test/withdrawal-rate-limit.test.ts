/**
 * Withdrawal rate-limit test — B-04a regression guard.
 *
 * B-04 applied the payment limiter in routes/payments.ts but missed the live B2C
 * withdrawal route (routes/payments/withdrawal.route.ts), which is its own plugin.
 * This proves POST /api/v1/payments/withdrawal is now userId-keyed rate-limited.
 *
 * WR-1: same user past RATE_LIMIT_PAYMENT_MAX → 429 (RATE_LIMITED + Retry-After).
 * WR-2: a DIFFERENT user is NOT limited (key isolation) — proves the counter is
 *        keyed per userId, not global.
 *
 * Financial path → real Redis is mandatory (CI provides REDIS_URL). Skips
 * gracefully when Redis is unreachable.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { withdrawalRoute } from "../routes/payments/withdrawal.route.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { signAccessToken } from "../lib/jwt.js";
import { config } from "../config.js";
import type { RateLimitRedis } from "../lib/rate-limit.js";

// Mock service so the handler returns 202 without touching the DB/Daraja —
// the test is exercising the rate-limit preHandler, not withdrawal logic.
const mockWithdrawalService = {
  requestWithdrawal: async () => ({ withdrawalId: "wd-test", status: "PENDING" }),
} as unknown as WithdrawalService;

const VALID_BODY = JSON.stringify({ amount: 100, phone: "0712345678" });
const HEADERS = (token: string) => ({
  "content-type": "application/json",
  authorization: `Bearer ${token}`,
});

test("WR-1/WR-2: POST /withdrawal — userId-keyed — 429 past limit, different user not limited", async () => {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    console.log("# WR skipped: REDIS_URL not set");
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
    console.log("# WR skipped: could not connect to Redis");
    return;
  }
  if (!redisReady) {
    testRedis.disconnect();
    console.log("# WR skipped: Redis not ready");
    return;
  }

  const app = Fastify({ logger: false });
  await app.register(withdrawalRoute, {
    prefix: "/api/v1/payments/withdrawal",
    redis: testRedis as unknown as RateLimitRedis,
    rateLimitPaymentMax: config.rateLimitPaymentMax,
    rateLimitPaymentWindowSecs: config.rateLimitPaymentWindowSecs,
    withdrawalService: mockWithdrawalService,
  });
  await app.ready();

  const paymentMax = config.rateLimitPaymentMax;
  // Unique userIds per run so the rl:payment:<userId> counters never collide
  // with prior runs still inside the TTL window.
  const rand = Math.floor(Math.random() * 1_000_000_000).toString();
  const userA = `wr-user-a-${rand}`;
  const userB = `wr-user-b-${rand}`;
  const tokenA = signAccessToken({ userId: userA, role: "PLAYER" });
  const tokenB = signAccessToken({ userId: userB, role: "PLAYER" });

  try {
    // ── WR-1: user A — first paymentMax requests pass, the next trips 429 ──────
    for (let i = 0; i < paymentMax; i++) {
      const ok = await app.inject({
        method: "POST",
        url: "/api/v1/payments/withdrawal/",
        headers: HEADERS(tokenA),
        payload: VALID_BODY,
      });
      assert.equal(ok.statusCode, 202, `request ${i + 1} should pass, got ${ok.statusCode}`);
    }

    const limited = await app.inject({
      method: "POST",
      url: "/api/v1/payments/withdrawal/",
      headers: HEADERS(tokenA),
      payload: VALID_BODY,
    });
    assert.equal(limited.statusCode, 429, `request ${paymentMax + 1} must be 429`);
    const body = limited.json<{ code: string; retryAfter: number }>();
    assert.equal(body.code, "RATE_LIMITED");
    assert.ok(typeof body.retryAfter === "number" && body.retryAfter > 0, "retryAfter must be positive");
    assert.ok(limited.headers["retry-after"], "Retry-After header must be present");

    // ── WR-2: user B — fresh counter, NOT limited (key isolation) ─────────────
    const otherUser = await app.inject({
      method: "POST",
      url: "/api/v1/payments/withdrawal/",
      headers: HEADERS(tokenB),
      payload: VALID_BODY,
    });
    assert.equal(
      otherUser.statusCode,
      202,
      `different user must NOT be limited, got ${otherUser.statusCode}`
    );
  } finally {
    await app.close();
    await testRedis.quit().catch(() => void 0);
  }
});
