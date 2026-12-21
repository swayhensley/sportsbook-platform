/**
 * Odds compile auth-guard tests — B-07 regression guard.
 *
 * OC-1: anonymous → 401 (no token)
 * OC-2: PLAYER token → 403 (forbidden)
 * OC-3: ADMIN token → NOT 401/403 (guard passed; service may 500 without a real DB)
 *
 * Uses app.inject() with a stub OddsCompilerService so no DB/Redis is required.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { oddsRoutes } from "../routes/odds.js";
import { signAccessToken } from "../lib/jwt.js";

function bearerToken(role: "PLAYER" | "ADMIN"): string {
  return `Bearer ${signAccessToken({ userId: "test-user", role })}`;
}

async function buildApp() {
  const app = Fastify({ logger: false });
  await app.register(oddsRoutes, { prefix: "/odds" });
  await app.ready();
  return app;
}

test("OC-1: POST /odds/compile/:eventId anonymous → 401", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "POST", url: "/odds/compile/evt-1" });
    assert.equal(res.statusCode, 401, "no token must be rejected with 401");
  } finally {
    await app.close();
  }
});

test("OC-2: POST /odds/compile/:eventId PLAYER token → 403", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({
      method: "POST",
      url: "/odds/compile/evt-1",
      headers: { authorization: bearerToken("PLAYER") },
    });
    assert.equal(res.statusCode, 403, "PLAYER role must be rejected with 403");
    const body = JSON.parse(res.body) as { code: string };
    assert.equal(body.code, "FORBIDDEN");
  } finally {
    await app.close();
  }
});

test("OC-3: POST /odds/compile/:eventId ADMIN token → guard passes (not 401/403)", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({
      method: "POST",
      url: "/odds/compile/evt-1",
      headers: { authorization: bearerToken("ADMIN") },
    });
    assert.notEqual(res.statusCode, 401, "ADMIN must not receive 401");
    assert.notEqual(res.statusCode, 403, "ADMIN must not receive 403");
  } finally {
    await app.close();
  }
});
