/**
 * Auth hardening — HttpOnly cookie session + CSRF + server-side route guard.
 *
 * Proves the security floor for real-money launch (no DB required — auth is
 * stubbed; the JWT guard and cookie/CSRF logic are exercised directly):
 *
 *  CH1 — login sets HttpOnly access + refresh cookies (tokens NOT JS-readable)
 *        and a separate readable CSRF cookie.
 *  CH2 — an unauthenticated request to a guarded (player) route is rejected
 *        server-side with 401.
 *  CH3 — a valid access COOKIE authenticates a request (browser flow).
 *  CH4 — a valid Bearer header still authenticates (non-browser back-compat).
 *  CH5 — CSRF: a cookie-authenticated mutation is rejected (403) without a
 *        matching X-CSRF-Token, and accepted with one.
 *  CH6 — CSRF does NOT apply to Bearer-authenticated mutations (server-to-server).
 *  CH7 — refresh issues a fresh cookie set from the refresh cookie (no silent
 *        logout); logout clears the cookies.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { authRoutes } from "../routes/auth.js";
import { requirePlayerAuth } from "../middleware/auth-guard.js";
import { signAccessToken } from "../lib/jwt.js";

// ── Helpers ─────────────────────────────────────────────────────────────────

const fakeUser = {
  id: "u-1",
  publicId: "pub-1",
  phone: "+254712345678",
  email: "p@sportsbook.example",
  role: "PLAYER",
  status: "ACTIVE",
  verificationStatus: "NOT_STARTED",
  profile: null,
  lastLoginAt: null,
  createdAt: new Date().toISOString(),
};

function authStub() {
  return {
    register: async () => ({ user: fakeUser }),
    login: async () => ({
      tokens: { accessToken: "ACCESS.JWT", refreshToken: "REFRESH.JWT", expiresIn: 900 },
      user: fakeUser,
    }),
    refreshSession: async () => ({ accessToken: "ACCESS.JWT2", refreshToken: "REFRESH.JWT2", expiresIn: 900 }),
    logout: async () => {},
    getCurrentUser: async () => fakeUser,
  };
}

async function buildAuthApp() {
  const app = Fastify({ logger: false });
  await app.register(authRoutes, { authService: authStub() as any, redis: null });
  await app.ready();
  return app;
}

// Minimal app exposing a guarded GET + POST to exercise the real auth guard.
async function buildGuardedApp() {
  const app = Fastify({ logger: false });
  app.get("/protected", { preHandler: requirePlayerAuth }, async (req) => ({
    ok: true,
    userId: req.user?.userId,
  }));
  app.post("/protected", { preHandler: requirePlayerAuth }, async () => ({ ok: true }));
  await app.ready();
  return app;
}

function setCookieList(res: { headers: Record<string, unknown> }): string[] {
  const raw = res.headers["set-cookie"];
  if (!raw) return [];
  return Array.isArray(raw) ? (raw as string[]) : [raw as string];
}

function findCookie(list: string[], name: string): string | undefined {
  return list.find((c) => c.startsWith(`${name}=`));
}

// ── CH1: login sets HttpOnly cookies + readable CSRF cookie ──────────────────

test("CH1 — login sets HttpOnly access/refresh cookies and a readable CSRF cookie", async () => {
  const app = await buildAuthApp();
  const res = await app.inject({
    method: "POST",
    url: "/login",
    payload: { identifier: "+254712345678", password: "Secret123!" },
  });
  assert.equal(res.statusCode, 200);

  const cookies = setCookieList(res);
  const access = findCookie(cookies, "sportsbook_platform_access_token");
  const refresh = findCookie(cookies, "sportsbook_platform_refresh_token");
  const csrf = findCookie(cookies, "sportsbook_platform_csrf");

  assert.ok(access, "access cookie must be set");
  assert.ok(refresh, "refresh cookie must be set");
  assert.ok(csrf, "csrf cookie must be set");

  // The session tokens MUST be HttpOnly → not readable by JavaScript / XSS.
  assert.match(access!, /HttpOnly/i, "access cookie must be HttpOnly");
  assert.match(refresh!, /HttpOnly/i, "refresh cookie must be HttpOnly");
  assert.match(access!, /SameSite=/i, "access cookie must set SameSite");

  // The CSRF cookie must be readable by JS (double-submit) → NOT HttpOnly.
  assert.doesNotMatch(csrf!, /HttpOnly/i, "csrf cookie must NOT be HttpOnly");

  await app.close();
});

// ── CH2: unauthenticated player route → 401 (server-side) ────────────────────

test("CH2 — unauthenticated request to a guarded route is rejected 401 server-side", async () => {
  const app = await buildGuardedApp();
  const res = await app.inject({ method: "GET", url: "/protected" });
  assert.equal(res.statusCode, 401);
  await app.close();
});

// ── CH3: access cookie authenticates ─────────────────────────────────────────

test("CH3 — a valid access cookie authenticates the request", async () => {
  const app = await buildGuardedApp();
  const token = signAccessToken({ userId: "u-1", role: "PLAYER" });
  const res = await app.inject({
    method: "GET",
    url: "/protected",
    headers: { cookie: `sportsbook_platform_access_token=${token}` },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().userId, "u-1");
  await app.close();
});

// ── CH4: Bearer header still authenticates (back-compat) ─────────────────────

test("CH4 — a valid Bearer header still authenticates (non-browser clients)", async () => {
  const app = await buildGuardedApp();
  const token = signAccessToken({ userId: "u-2", role: "PLAYER" });
  const res = await app.inject({
    method: "GET",
    url: "/protected",
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().userId, "u-2");
  await app.close();
});

// ── CH5: CSRF on cookie-authenticated mutations ──────────────────────────────

test("CH5 — cookie-auth mutation needs a matching X-CSRF-Token", async () => {
  const app = await buildGuardedApp();
  const token = signAccessToken({ userId: "u-1", role: "PLAYER" });

  // Missing CSRF header → 403
  const missing = await app.inject({
    method: "POST",
    url: "/protected",
    headers: { cookie: `sportsbook_platform_access_token=${token}; sportsbook_platform_csrf=csrf-abc` },
  });
  assert.equal(missing.statusCode, 403);
  assert.equal(missing.json().code, "CSRF_FAILED");

  // Mismatched header → 403
  const mismatch = await app.inject({
    method: "POST",
    url: "/protected",
    headers: { cookie: `sportsbook_platform_access_token=${token}; sportsbook_platform_csrf=csrf-abc`, "x-csrf-token": "wrong" },
  });
  assert.equal(mismatch.statusCode, 403);

  // Matching header → 200
  const ok = await app.inject({
    method: "POST",
    url: "/protected",
    headers: { cookie: `sportsbook_platform_access_token=${token}; sportsbook_platform_csrf=csrf-abc`, "x-csrf-token": "csrf-abc" },
  });
  assert.equal(ok.statusCode, 200);

  await app.close();
});

// ── CH6: CSRF does not apply to Bearer (server-to-server) mutations ──────────

test("CH6 — Bearer-authenticated mutation is exempt from CSRF", async () => {
  const app = await buildGuardedApp();
  const token = signAccessToken({ userId: "u-1", role: "PLAYER" });
  const res = await app.inject({
    method: "POST",
    url: "/protected",
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(res.statusCode, 200);
  await app.close();
});

// ── CH7: refresh rotates cookies; logout clears them ─────────────────────────

test("CH7 — refresh issues fresh cookies from the refresh cookie; logout clears them", async () => {
  const app = await buildAuthApp();

  const refreshed = await app.inject({
    method: "POST",
    url: "/refresh",
    headers: { cookie: "sportsbook_platform_refresh_token=REFRESH.JWT" },
  });
  assert.equal(refreshed.statusCode, 200);
  const newCookies = setCookieList(refreshed);
  assert.ok(findCookie(newCookies, "sportsbook_platform_access_token"), "refresh must reset the access cookie");
  assert.match(findCookie(newCookies, "sportsbook_platform_access_token")!, /HttpOnly/i);

  const loggedOut = await app.inject({
    method: "POST",
    url: "/logout",
    headers: { cookie: "sportsbook_platform_refresh_token=REFRESH.JWT" },
  });
  assert.equal(loggedOut.statusCode, 200);
  // Cleared cookies are emitted with Max-Age=0.
  const cleared = setCookieList(loggedOut);
  assert.match(findCookie(cleared, "sportsbook_platform_access_token")!, /Max-Age=0/i);
  assert.match(findCookie(cleared, "sportsbook_platform_refresh_token")!, /Max-Age=0/i);

  await app.close();
});
