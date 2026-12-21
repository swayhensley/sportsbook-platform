/**
 * Integration tests — POST /api/v1/bets/place route
 *
 * Tests the full HTTP layer including auth middleware, rate limiting,
 * Zod validation, and error-to-HTTP mapping.
 *
 * Uses fastify.inject() (Fastify's built-in HTTP simulation — no supertest
 * dependency required). BetService and Redis are injected as mocks so there
 * is no DB or Redis connection needed.
 *
 * "dotenv/config" must be first so config.ts can read JWT_ACCESS_SECRET
 * before the module graph executes.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { betsPlaceRoute } from "../routes/bets/place.route.js";
import { signAccessToken } from "../lib/jwt.js";
import {
  OddsChangedError,
  InsufficientFundsError,
  DuplicateBetError,
} from "@repo/shared";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const VALID_TOKEN = `Bearer ${signAccessToken({ userId: "user-test-1", role: "PLAYER" })}`;

const VALID_BODY = {
  type: "SINGLE",
  stakeAmount: "100.00",
  selections: [{ selectionId: "sel-1", acceptedOdds: "2.00" }],
  idempotencyKey: "idem-route-test-1",
};

const SUCCESS_RESPONSE = {
  betSlipId: "slip-1",
  status: "ACCEPTED",
  stakeAmount: "100.00",
  totalOdds: "2.0000",
  potentialPayout: "140.00",
  acceptedAt: new Date().toISOString(),
};

// ── Mock builders ─────────────────────────────────────────────────────────────

function makeMockBetService(override?: { throws?: Error }) {
  return {
    placeBet: async () => {
      if (override?.throws) throw override.throws;
      return SUCCESS_RESPONSE;
    },
  };
}

/** Redis mock: controls how many bets the user has already placed this window */
function makeMockRedis(currentCount: number, ttl = 45) {
  let count = currentCount;
  return {
    incr: async () => ++count,
    expire: async () => 1,
    ttl: async () => ttl,
  };
}

/** Build a Fastify app with the place-bet plugin mounted at "/" */
async function buildApp(opts: {
  betService?: ReturnType<typeof makeMockBetService>;
  redis?: ReturnType<typeof makeMockRedis> | null;
}) {
  const app = Fastify({ logger: false });
  await app.register(betsPlaceRoute, {
    betService: opts.betService as any,
    redis: opts.redis as any,
  });
  await app.ready();
  return app;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test("1 — returns 201 on valid bet", async () => {
  const app = await buildApp({
    betService: makeMockBetService(),
    redis: makeMockRedis(0), // first bet in the window
  });

  const res = await app.inject({
    method: "POST",
    url: "/place",
    headers: { authorization: VALID_TOKEN, "content-type": "application/json" },
    payload: VALID_BODY,
  });

  assert.equal(res.statusCode, 201);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(body.betSlipId, SUCCESS_RESPONSE.betSlipId);
  assert.equal(body.status, "ACCEPTED");
});

test("2 — returns 422 ODDS_CHANGED when service throws OddsChangedError", async () => {
  const app = await buildApp({
    betService: makeMockBetService({ throws: new OddsChangedError("Odds changed from 2.00 to 2.20 for Team A Win") }),
    redis: makeMockRedis(0),
  });

  const res = await app.inject({
    method: "POST",
    url: "/place",
    headers: { authorization: VALID_TOKEN, "content-type": "application/json" },
    payload: VALID_BODY,
  });

  assert.equal(res.statusCode, 422);
  const body = res.json();
  assert.equal(body.success, false);
  assert.equal(body.code, "ODDS_CHANGED");
});

test("3 — returns 422 INSUFFICIENT_FUNDS when balance too low", async () => {
  const app = await buildApp({
    betService: makeMockBetService({ throws: new InsufficientFundsError("100", "0") }),
    redis: makeMockRedis(0),
  });

  const res = await app.inject({
    method: "POST",
    url: "/place",
    headers: { authorization: VALID_TOKEN, "content-type": "application/json" },
    payload: VALID_BODY,
  });

  assert.equal(res.statusCode, 422);
  const body = res.json();
  assert.equal(body.success, false);
  assert.equal(body.code, "INSUFFICIENT_FUNDS");
});

test("4 — returns 409 DUPLICATE_BET on repeated idempotencyKey", async () => {
  const app = await buildApp({
    betService: makeMockBetService({ throws: new DuplicateBetError("slip-already-placed") }),
    redis: makeMockRedis(0),
  });

  const res = await app.inject({
    method: "POST",
    url: "/place",
    headers: { authorization: VALID_TOKEN, "content-type": "application/json" },
    payload: VALID_BODY,
  });

  assert.equal(res.statusCode, 409);
  const body = res.json();
  assert.equal(body.success, false);
  assert.equal(body.code, "DUPLICATE_BET");
  assert.equal(body.details?.betSlipId, "slip-already-placed");
});

test("5 — returns 429 RATE_LIMITED with retryAfter when rate limit exceeded", async () => {
  // currentCount = 10 means the NEXT incr returns 11 → over limit
  const app = await buildApp({
    betService: makeMockBetService(),
    redis: makeMockRedis(10, 42), // ttl=42s remaining
  });

  const res = await app.inject({
    method: "POST",
    url: "/place",
    headers: { authorization: VALID_TOKEN, "content-type": "application/json" },
    payload: VALID_BODY,
  });

  assert.equal(res.statusCode, 429);
  const body = res.json();
  assert.equal(body.success, false);
  assert.equal(body.code, "RATE_LIMITED");
  assert.ok(typeof body.retryAfter === "number" && body.retryAfter > 0, "retryAfter must be a positive number");
});

test("6 — returns 401 when no JWT provided", async () => {
  const app = await buildApp({
    betService: makeMockBetService(),
    redis: null, // redis not needed — auth rejects before rate limit
  });

  const res = await app.inject({
    method: "POST",
    url: "/place",
    headers: { "content-type": "application/json" },
    // deliberately NO authorization header
    payload: VALID_BODY,
  });

  assert.equal(res.statusCode, 401);
  const body = res.json();
  assert.equal(body.success, false);
});
