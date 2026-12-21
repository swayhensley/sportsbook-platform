/**
 * Cashout launch gate — POST /bets/:betId/cashout is disabled by default
 * (config.cashoutEnabled === false) and returns 403 CASHOUT_DISABLED before any
 * wallet/ledger work. Guards against the single-entry (Σ≠0) cashout shipping at
 * launch. BetService.cashoutBet is untouched behind the flag.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { betsV1Routes } from "../routes/bets.v1.js";
import { signAccessToken } from "../lib/jwt.js";
import { config } from "../config.js";

test("CD-1 — cashout is disabled for launch (403 CASHOUT_DISABLED, no DB work)", async () => {
  assert.equal(config.cashoutEnabled, false, "cashout must be OFF by default");

  const app = Fastify({ logger: false });
  await app.register(betsV1Routes);
  await app.ready();

  const token = signAccessToken({ userId: "player-cd1", role: "PLAYER" });
  const res = await app.inject({
    method: "POST",
    url: "/some-bet-id/cashout",
    headers: { authorization: `Bearer ${token}` },
  });

  assert.equal(res.statusCode, 403);
  assert.equal(res.json().code, "CASHOUT_DISABLED");

  await app.close();
});

test("CD-2 — cashout still requires auth (no token → 401, gate is behind the guard)", async () => {
  const app = Fastify({ logger: false });
  await app.register(betsV1Routes);
  await app.ready();

  const res = await app.inject({ method: "POST", url: "/some-bet-id/cashout" });
  assert.equal(res.statusCode, 401);

  await app.close();
});
