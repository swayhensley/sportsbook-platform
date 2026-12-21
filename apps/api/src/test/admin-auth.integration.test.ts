/**
 * Admin auth integration tests — Task 2.
 *
 * AA1: no token on admin route → 401
 * AA2: PLAYER token on admin route → 403
 * AA3: ADMIN token on admin route → 200 (allowed)
 * AA4: POST /admin/results with PLAYER token → 403
 * AA5: GET /admin/dlq with PLAYER token → 403
 * AA6: login returns role field in response + JWT carries role (real DB)
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { prisma } from "@repo/db";
import { AuthService } from "../services/auth.service.js";
import { dlqRoute } from "../routes/admin/dlq.route.js";
import { adminResultsRoute } from "../routes/admin/results.route.js";
import { signAccessToken, verifyAccessToken } from "../lib/jwt.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function playerToken(userId = "player-test"): string {
  return `Bearer ${signAccessToken({ userId, role: "PLAYER" })}`;
}

function adminToken(userId = "admin-test"): string {
  return `Bearer ${signAccessToken({ userId, role: "ADMIN" })}`;
}

async function buildDlqApp() {
  const app = Fastify({ logger: false });
  await app.register(dlqRoute);
  await app.ready();
  return app;
}

async function buildResultsApp() {
  const app = Fastify({ logger: false });
  const mockSettlement = { settleEvent: async () => ({ settledCount: 0, skippedCount: 0 }) };
  await app.register(adminResultsRoute, { settlementService: mockSettlement as any });
  await app.ready();
  return app;
}

// ── AA1: no token → 401 ───────────────────────────────────────────────────────

test("AA1 — no token on admin route → 401", async () => {
  const app = await buildDlqApp();
  const res = await app.inject({ method: "GET", url: "/" });
  assert.equal(res.statusCode, 401);
  await app.close();
});

// ── AA2: PLAYER token → 403 ──────────────────────────────────────────────────

test("AA2 — PLAYER token on admin DLQ route → 403", async () => {
  const app = await buildDlqApp();
  const res = await app.inject({
    method: "GET",
    url: "/",
    headers: { authorization: playerToken() },
  });
  assert.equal(res.statusCode, 403);
  const body = JSON.parse(res.body);
  assert.equal(body.code, "FORBIDDEN");
  await app.close();
});

// ── AA3: ADMIN token → 200 ───────────────────────────────────────────────────

test("AA3 — ADMIN token on admin DLQ route → 200", async () => {
  const app = await buildDlqApp();
  const res = await app.inject({
    method: "GET",
    url: "/",
    headers: { authorization: adminToken() },
  });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.ok("count" in body, "response must include count field");
  await app.close();
});

// ── AA4: POST /admin/results with PLAYER token → 403 ─────────────────────────

test("AA4 — POST /admin/results with PLAYER token → 403 (cannot settle bets)", async () => {
  const app = await buildResultsApp();
  const res = await app.inject({
    method: "POST",
    url: "/",
    headers: {
      authorization: playerToken(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      eventId: "evt-1",
      results: [{ selectionId: "sel-1", outcome: "WIN" }],
    }),
  });
  assert.equal(res.statusCode, 403);
  const body = JSON.parse(res.body);
  assert.equal(body.code, "FORBIDDEN");
  await app.close();
});

// ── AA5: GET /admin/dlq with PLAYER token → 403 ──────────────────────────────

test("AA5 — GET /admin/dlq with PLAYER token → 403 (DLQ no longer open)", async () => {
  const app = await buildDlqApp();
  const res = await app.inject({
    method: "GET",
    url: "/",
    headers: { authorization: playerToken() },
  });
  assert.equal(res.statusCode, 403);
  await app.close();
});

// ── AA6: login returns role; token carries role (real DB) ─────────────────────

test("AA6 — login returns role in response; access token encodes role (real DB)", async (t) => {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const authService = new AuthService();
  let userId = "";

  t.after(async () => {
    if (userId) {
      await prisma.userSession.deleteMany({ where: { userId } });
      await prisma.userProfile.deleteMany({ where: { userId } });
      await prisma.wallet.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  });

  // Register → default role is PLAYER (no tokens issued on registration)
  const { user: registeredUser } =
    await authService.register({ dateOfBirth: "1990-01-01",
      phone: `0766${rand}`,
      password: "AdminTest1!",
      email: `admin_auth_test_${rand}@sportsbook.example`,
      firstName: "Admin",
      lastName: "Test",
    });
  userId = registeredUser.id;

  // Registration response must include role === PLAYER
  assert.equal(registeredUser.role, "PLAYER", "newly registered user must have PLAYER role");

  // Login as PLAYER → role in response
  const { user: loggedInUser, tokens: loginTokens } =
    await authService.login({ identifier: `0766${rand}`, password: "AdminTest1!" });
  assert.equal(loggedInUser.role, "PLAYER", "login response must include role field");

  const loginDecoded = verifyAccessToken(loginTokens.accessToken);
  assert.equal(loginDecoded.role, "PLAYER", "access token must encode PLAYER role after login");

  // Promote user to ADMIN directly in DB (no public API for this)
  await prisma.user.update({ where: { id: userId }, data: { role: "ADMIN" } });

  // Login again → must now return ADMIN role
  const { user: adminUser, tokens: adminTokens } =
    await authService.login({ identifier: `0766${rand}`, password: "AdminTest1!" });
  assert.equal(adminUser.role, "ADMIN", "promoted user must have ADMIN role in login response");

  const adminDecoded = verifyAccessToken(adminTokens.accessToken);
  assert.equal(adminDecoded.role, "ADMIN", "access token must encode ADMIN role after promotion");
});
