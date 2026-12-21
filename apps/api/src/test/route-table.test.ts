/**
 * Route-table tests — B-01 + B-08 regression guard.
 *
 * B-01: the mock /withdraw path is permanently gone and exactly one withdrawal
 *       route exists: POST /api/v1/payments/withdrawal (real Daraja B2C).
 * B-08: payments serve a SINGLE canonical prefix (/api/v1). The legacy
 *       /payments and /api/payments mounts are dropped (ADR-0001).
 *
 * Mirrors index.ts: paymentRoutes is registered at /api/v1/payments ONLY.
 * Uses app.inject() so 404 = route absent, 401 = route present but auth required.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { paymentRoutes } from "../routes/payments.js";
import { withdrawalRoute } from "../routes/payments/withdrawal.route.js";
import { paymentSwitchesRoute } from "../routes/admin/payment-switches.route.js";
import { appVersionFloorRoute } from "../routes/admin/app-version-floor.route.js";
import type { WithdrawalService } from "../services/withdrawal.service.js";
import { oddsRoutes } from "../routes/odds.js";
import { riskRoutes } from "../routes/risk.js";
import { authRoutes } from "../routes/auth.js";
import { walletRoutes } from "../routes/wallets.js";
import { gamesRoutes } from "../routes/games.js";

// Stub satisfies the interface without real I/O (route registration only)
const stubWithdrawalService = {
  requestWithdrawal: async () => ({ withdrawalId: "stub", message: "stub" }),
  getWithdrawalStatus: async () => ({ status: "PENDING" as const, amount: 0 }),
} satisfies Pick<WithdrawalService, "requestWithdrawal" | "getWithdrawalStatus">;

async function buildApp() {
  const app = Fastify({ logger: false });
  await app.register(paymentRoutes, { prefix: "/api/v1/payments" });
  await app.register(withdrawalRoute, {
    prefix: "/api/v1/payments/withdrawal",
    withdrawalService: stubWithdrawalService as unknown as WithdrawalService,
  });
  await app.register(paymentSwitchesRoute, {
    prefix: "/api/v1/admin/payments/switches",
  });
  await app.register(appVersionFloorRoute, {
    prefix: "/api/v1/admin/app-version-floor",
  });
  await app.ready();
  return app;
}

test("RT-1: POST /api/v1/payments/withdraw (mock path) returns 404 — route deleted", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "POST", url: "/api/v1/payments/withdraw" });
    assert.equal(res.statusCode, 404, "mock /withdraw must not exist");
  } finally {
    await app.close();
  }
});

test("RT-2: POST /api/v1/payments/withdrawal (B2C path) returns 401 — route registered, auth enforced", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "POST", url: "/api/v1/payments/withdrawal" });
    assert.equal(res.statusCode, 401, "/withdrawal must exist and require auth");
  } finally {
    await app.close();
  }
});

test("RT-3: GET /api/v1/payments/withdrawal/:id returns 401 — status route registered, auth enforced", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "GET", url: "/api/v1/payments/withdrawal/some-id" });
    assert.equal(res.statusCode, 401, "/withdrawal/:id must exist and require auth");
  } finally {
    await app.close();
  }
});

// ── Payment kill switches: admin switches route mounted + admin-guarded ──────

test("RT-KS-1: POST /api/v1/admin/payments/switches returns 401 — route registered, admin-guarded", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/admin/payments/switches",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify({ flag: "DEPOSITS_ENABLED", enabled: false }),
    });
    assert.equal(res.statusCode, 401, "switches flip must exist and require admin auth");
  } finally {
    await app.close();
  }
});

test("RT-KS-2: GET /api/v1/admin/payments/switches returns 401 — state route registered, admin-guarded", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "GET", url: "/api/v1/admin/payments/switches" });
    assert.equal(res.statusCode, 401, "switches state must exist and require admin auth");
  } finally {
    await app.close();
  }
});

// ── App-version floor: admin route mounted + admin-guarded (ADR-0008 M2) ─────

test("RT-AVF-1: GET /api/v1/admin/app-version-floor returns 401 — registered, admin-guarded", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "GET", url: "/api/v1/admin/app-version-floor" });
    assert.equal(res.statusCode, 401, "floor state must exist and require admin auth");
  } finally {
    await app.close();
  }
});

test("RT-AVF-2: PUT /api/v1/admin/app-version-floor returns 401 — set route registered, admin-guarded", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/app-version-floor",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify({ minVersion: "2.0.0" }),
    });
    assert.equal(res.statusCode, 401, "floor set must exist and require admin auth");
  } finally {
    await app.close();
  }
});

test("RT-AVF-3: DELETE /api/v1/admin/app-version-floor returns 401 — clear route registered, admin-guarded", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "DELETE", url: "/api/v1/admin/app-version-floor" });
    assert.equal(res.statusCode, 401, "floor clear must exist and require admin auth");
  } finally {
    await app.close();
  }
});

// ── B-08: payments single canonical prefix (/api/v1) ─────────────────────────

test("RT-4: POST /payments/deposit returns 404 — legacy unversioned prefix dropped", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "POST", url: "/payments/deposit" });
    assert.equal(res.statusCode, 404, "legacy /payments mount must not be served");
  } finally {
    await app.close();
  }
});

test("RT-5: POST /api/payments/deposit returns 404 — legacy /api prefix dropped", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "POST", url: "/api/payments/deposit" });
    assert.equal(res.statusCode, 404, "legacy /api/payments mount must not be served");
  } finally {
    await app.close();
  }
});

test("RT-6: POST /api/v1/payments/deposit returns 401 — canonical prefix served, auth enforced", async () => {
  const app = await buildApp();
  try {
    const res = await app.inject({ method: "POST", url: "/api/v1/payments/deposit" });
    assert.equal(res.statusCode, 401, "canonical /api/v1/payments must exist and require auth");
  } finally {
    await app.close();
  }
});

// ── B-15: every group is mounted at /api/v1/<ctx> ONLY ───────────────────────
//
// Mirrors index.ts: odds, risk, auth, wallets, games each register at
// /api/v1/<ctx> and NOWHERE else. For each, the legacy `/<ctx>` and `/api/<ctx>`
// prefixes must 404 (route absent) while the canonical path exists (auth/validation
// guard runs first → 401/400, never 404). The generic casino webhook is NOT
// registered here — it is unmounted until Phase 3 (see RT-12).

async function buildGroupsApp() {
  const app = Fastify({ logger: false });
  await app.register(oddsRoutes, { prefix: "/api/v1/odds" });
  await app.register(riskRoutes, { prefix: "/api/v1/risk" });
  await app.register(authRoutes, { prefix: "/api/v1/auth", redis: null });
  await app.register(walletRoutes, { prefix: "/api/v1/wallets" });
  await app.register(gamesRoutes, { prefix: "/api/v1/games" });
  await app.ready();
  return app;
}

type InjectMethod = "GET" | "POST";

/**
 * Assert a group serves ONLY /api/v1/<ctx>: both legacy prefixes 404, canonical
 * resolves to the route (guard-driven status, not 404).
 */
async function assertCanonicalOnly(
  app: Awaited<ReturnType<typeof buildGroupsApp>>,
  ctx: string,
  method: InjectMethod,
  sub: string,
  canonicalStatus: number,
  payload?: string
) {
  const headers = payload ? { "content-type": "application/json" } : undefined;
  const legacyRoot = await app.inject({ method, url: `/${ctx}${sub}`, payload, headers });
  const legacyApi = await app.inject({ method, url: `/api/${ctx}${sub}`, payload, headers });
  const canonical = await app.inject({ method, url: `/api/v1/${ctx}${sub}`, payload, headers });
  assert.equal(legacyRoot.statusCode, 404, `/${ctx}${sub} (legacy root) must be 404`);
  assert.equal(legacyApi.statusCode, 404, `/api/${ctx}${sub} (legacy /api) must be 404`);
  assert.equal(
    canonical.statusCode,
    canonicalStatus,
    `/api/v1/${ctx}${sub} must exist (${canonicalStatus}), got ${canonical.statusCode}`
  );
}

const emptyJson = JSON.stringify({});

test("RT-7..12: each group serves /api/v1 only; legacy prefixes 404", async (t) => {
  const app = await buildGroupsApp();
  try {
    // RT-7 odds — POST /odds/compile/:eventId is admin-guarded → 401
    await t.test("RT-7: odds", () =>
      assertCanonicalOnly(app, "odds", "POST", "/compile/evt-1", 401, emptyJson));
    // RT-8 risk — GET /risk/profile/:userId is admin-guarded → 401
    await t.test("RT-8: risk", () =>
      assertCanonicalOnly(app, "risk", "GET", "/profile/user-1", 401));
    // RT-9 auth — GET /auth/me is player-guarded → 401
    await t.test("RT-9: auth", () =>
      assertCanonicalOnly(app, "auth", "GET", "/me", 401));
    // RT-10 wallets — GET /wallets/balance is player-guarded → 401
    await t.test("RT-10: wallets", () =>
      assertCanonicalOnly(app, "wallets", "GET", "/balance", 401));
    // RT-10b wallets/bonus — GET /wallets/bonus is player-guarded → 401 (bonus surface)
    await t.test("RT-10b: wallets/bonus", () =>
      assertCanonicalOnly(app, "wallets", "GET", "/bonus", 401));
    // RT-11 games — POST /games/:slug/launch is player-guarded → 401
    await t.test("RT-11: games", () =>
      assertCanonicalOnly(app, "games", "POST", "/demo-slug/launch", 401, emptyJson));
    // RT-12 generic casino webhook is UNMOUNTED until Phase 3 (Foundation Audit
    // risk #5: the seamless-wallet debit/credit/rollback path had no signature/
    // HMAC verification). Assert it is not served on ANY prefix, including the
    // canonical /api/v1 one — every variant must 404.
    await t.test("RT-12: generic casino webhook unmounted (Phase 3)", async () => {
      const headers = { "content-type": "application/json" };
      for (const url of [
        "/webhooks/providers/pragmatic/debit",
        "/api/webhooks/providers/pragmatic/debit",
        "/api/v1/webhooks/providers/pragmatic/debit",
      ]) {
        const res = await app.inject({ method: "POST", url, payload: emptyJson, headers });
        assert.equal(
          res.statusCode,
          404,
          `${url} must be 404 — generic casino webhook unmounted until Phase 3`
        );
      }
    });
  } finally {
    await app.close();
  }
});
