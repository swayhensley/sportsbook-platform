/**
 * Risk route access-control tests — B-13 regression guard.
 *
 * RG-1: GET /risk/exposure/:eventId  — anonymous → 401
 * RG-2: GET /risk/exposure/:eventId  — PLAYER token → 403
 * RG-3: GET /risk/profile/:userId    — anonymous → 401
 * RG-4: GET /risk/profile/:userId    — PLAYER token → 403
 * RG-5: POST /risk/check             — anonymous → 401
 * RG-6: POST /risk/check             — PLAYER token → guard passes (not 401/403)
 *
 * Uses app.inject() — no real DB or Redis required.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { riskRoutes } from "../routes/risk.js";
import { signAccessToken } from "../lib/jwt.js";

function bearer(role: "PLAYER" | "ADMIN"): string {
  return `Bearer ${signAccessToken({ userId: "test-user", role })}`;
}

async function buildApp() {
  const app = Fastify({ logger: false });
  await app.register(riskRoutes, { prefix: "/risk" });
  await app.ready();
  return app;
}

// ── GET /risk/exposure/:eventId ───────────────────────────────────────────────

test("RG-1: GET /risk/exposure/:eventId anonymous → 401", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "GET", url: "/risk/exposure/evt-1" });
    assert.equal(res.statusCode, 401, "no token must be rejected with 401");
  } finally {
    await app.close();
  }
});

test("RG-2: GET /risk/exposure/:eventId PLAYER token → 403", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({
      method: "GET",
      url: "/risk/exposure/evt-1",
      headers: { authorization: bearer("PLAYER") },
    });
    assert.equal(res.statusCode, 403, "PLAYER role must be rejected with 403");
    const body = JSON.parse(res.body) as { code: string };
    assert.equal(body.code, "FORBIDDEN");
  } finally {
    await app.close();
  }
});

// ── GET /risk/profile/:userId ─────────────────────────────────────────────────

test("RG-3: GET /risk/profile/:userId anonymous → 401", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "GET", url: "/risk/profile/usr-1" });
    assert.equal(res.statusCode, 401, "no token must be rejected with 401");
  } finally {
    await app.close();
  }
});

test("RG-4: GET /risk/profile/:userId PLAYER token → 403", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({
      method: "GET",
      url: "/risk/profile/usr-1",
      headers: { authorization: bearer("PLAYER") },
    });
    assert.equal(res.statusCode, 403, "PLAYER role must be rejected with 403");
    const body = JSON.parse(res.body) as { code: string };
    assert.equal(body.code, "FORBIDDEN");
  } finally {
    await app.close();
  }
});

// ── POST /risk/check ──────────────────────────────────────────────────────────

test("RG-5: POST /risk/check anonymous → 401", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "POST", url: "/risk/check" });
    assert.equal(res.statusCode, 401, "no token must be rejected with 401");
  } finally {
    await app.close();
  }
});

test("RG-6: POST /risk/check PLAYER token → guard passes (not 401/403)", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({
      method: "POST",
      url: "/risk/check",
      headers: { authorization: bearer("PLAYER") },
    });
    assert.notEqual(res.statusCode, 401, "PLAYER must not receive 401");
    assert.notEqual(res.statusCode, 403, "PLAYER must not receive 403");
  } finally {
    await app.close();
  }
});
