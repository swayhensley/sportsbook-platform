/**
 * Mobile app-version floor (ADR-0008 M2) — real-Postgres route + service tests.
 *
 * AVF-1  below-floor deposit    → 426 APP_UPGRADE_REQUIRED, NO tx, NO ledger.
 * AVF-2  below-floor withdrawal → 426, NO tx, NO WITHDRAWAL_HOLD leg.
 * AVF-3  below-floor bet        → 426, NO BET_DEBIT ledger leg.
 * AVF-4  ORDERING: floor set AND deposits paused, below-floor client → 426
 *        (upgrade beats pause), NOT 503.
 * AVF-5  at/above floor  → passes the floor (deposit 202).
 * AVF-6  NO header       → passes (web / old clients never blocked).
 * AVF-7  floor unset     → passes (default open).
 * AVF-8  malformed semver → passes (fail-open) + warn.
 * AVF-9  callback UNAFFECTED while floor set (in-flight STK still credits).
 * AVF-10 admin PUT persists to PlatformConfig + audit (old→new); GET reflects.
 * AVF-11 admin DELETE clears + audit (old→null); invalid semver → 400.
 * AVF-12 non-admin rejected (player → 403, anon → 401).
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { prisma, VerificationStatus, LedgerEntryType } from "@repo/db";
import {
  PLATFORM_FLAG_DEPOSITS,
  PLATFORM_CONFIG_MIN_APP_VERSION,
  APP_VERSION_HEADER,
} from "@repo/shared";
import { mpesaPaymentRoute } from "../routes/payments/mpesa.route.js";
import { withdrawalRoute } from "../routes/payments/withdrawal.route.js";
import { betsPlaceRoute } from "../routes/bets/place.route.js";
import { appVersionFloorRoute } from "../routes/admin/app-version-floor.route.js";
import { MpesaService, type DarajaCallbackBody } from "../services/mpesa.service.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { WalletService } from "../services/wallet.service.js";
import { AuthService } from "../services/auth.service.js";
import { signAccessToken } from "../lib/jwt.js";
import type { DarajaClient } from "../lib/daraja.client.js";
import type { DarajaB2CClient } from "../lib/daraja-b2c.client.js";

// ── Floor helpers — raw upsert/delete (NOT the service, to avoid audit noise) ──
async function setFloorRaw(value: string): Promise<void> {
  await prisma.platformConfig.upsert({
    where: { key: PLATFORM_CONFIG_MIN_APP_VERSION },
    create: { key: PLATFORM_CONFIG_MIN_APP_VERSION, value },
    update: { value },
  });
}
async function clearFloorRaw(): Promise<void> {
  await prisma.platformConfig.deleteMany({ where: { key: PLATFORM_CONFIG_MIN_APP_VERSION } });
}
async function pauseDeposits(): Promise<void> {
  await prisma.platformFlag.upsert({
    where: { key: PLATFORM_FLAG_DEPOSITS },
    create: { key: PLATFORM_FLAG_DEPOSITS, enabled: false },
    update: { enabled: false },
  });
}
async function clearDepositsFlag(): Promise<void> {
  await prisma.platformFlag.deleteMany({ where: { key: PLATFORM_FLAG_DEPOSITS } });
}

test("App-version floor (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  let darajaCalls = 0;
  const mockDaraja = {
    stkPush: async () => {
      darajaCalls++;
      return `ws_dep_${rand}_${darajaCalls}`;
    },
  };
  const mpesaService = new MpesaService({
    daraja: mockDaraja as unknown as DarajaClient,
    walletService,
    redis: null,
    queue: null,
  });

  let b2cCalls = 0;
  const mockB2C = {
    paymentRequest: async () => {
      b2cCalls++;
      return `ws_wd_${rand}_${b2cCalls}`;
    },
  };
  const withdrawalService = new WithdrawalService({
    b2cClient: mockB2C as unknown as DarajaB2CClient,
    redis: null,
    queue: null,
    b2cResultUrl: "https://test.sportsbook.example/b2c-result",
    b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
  });

  const app = Fastify({ logger: false });
  await app.register(mpesaPaymentRoute, { prefix: "/api/v1/payments/mpesa", mpesaService });
  await app.register(withdrawalRoute, {
    prefix: "/api/v1/payments/withdrawal",
    withdrawalService,
    redis: null,
  });
  await app.register(betsPlaceRoute, { prefix: "/api/v1/bets", redis: null });
  await app.register(appVersionFloorRoute, { prefix: "/api/v1/admin/app-version-floor" });
  await app.ready();

  let userId = "";
  let adminId = "";
  const phone = `0755${rand}`;

  t.after(async () => {
    try {
      await clearFloorRaw();
      await clearDepositsFlag();
      await prisma.auditLog.deleteMany({ where: { entityId: PLATFORM_CONFIG_MIN_APP_VERSION } });
      for (const uid of [userId, adminId].filter(Boolean)) {
        await prisma.paymentTransaction.deleteMany({ where: { userId: uid } });
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    } catch (err) {
      console.error("[app-version-floor cleanup]", err);
    }
    await app.close();
  });

  const reg = await authService.register({
    dateOfBirth: "1990-01-01",
    phone,
    password: "Floor12345!",
    email: `avf_${rand}@sportsbook.example`,
    firstName: "Floor",
    lastName: "Test",
  });
  userId = reg.user.id;
  await prisma.user.update({
    where: { id: userId },
    data: { verificationStatus: VerificationStatus.VERIFIED },
  });
  await walletService.credit({
    userId,
    amount: 5000,
    type: LedgerEntryType.DEPOSIT,
    idempotencyKey: `avf_fund_${rand}`,
    reference: "AVF_FUNDING",
  });

  const adminReg = await authService.register({
    dateOfBirth: "1990-01-01",
    phone: `0766${rand}`,
    password: "Admin12345!",
    email: `avfadmin_${rand}@sportsbook.example`,
    firstName: "Ad",
    lastName: "Min",
  });
  adminId = adminReg.user.id;
  await prisma.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });

  const playerAuth = `Bearer ${signAccessToken({ userId, role: "PLAYER" })}`;
  const adminAuth = `Bearer ${signAccessToken({ userId: adminId, role: "ADMIN" })}`;

  /** Player auth headers, optionally self-identifying an app version. */
  function hdr(version?: string): Record<string, string> {
    return { authorization: playerAuth, ...(version ? { [APP_VERSION_HEADER]: version } : {}) };
  }

  // ── AVF-1: below-floor deposit → 426 + no side effects ───────────────────────
  await t.test("AVF-1: below-floor deposit → 426 APP_UPGRADE_REQUIRED, no tx, no ledger", async () => {
    await setFloorRaw("2.0.0");
    const txBefore = await prisma.paymentTransaction.count({ where: { userId, type: "DEPOSIT" } });
    const ledgerBefore = await prisma.ledgerEntry.count({ where: { userId } });
    const darajaBefore = darajaCalls;

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: hdr("1.9.9"),
      payload: { amount: 500, phone },
    });

    assert.equal(res.statusCode, 426, "below-floor deposit must 426");
    const body = res.json<{ code: string; details: { minVersion: string; downloadUrl: string } }>();
    assert.equal(body.code, "APP_UPGRADE_REQUIRED");
    assert.equal(body.details.minVersion, "2.0.0");
    assert.ok(body.details.downloadUrl.length > 0, "downloadUrl provided from config");

    assert.equal(await prisma.paymentTransaction.count({ where: { userId, type: "DEPOSIT" } }), txBefore, "NO deposit tx");
    assert.equal(await prisma.ledgerEntry.count({ where: { userId } }), ledgerBefore, "NO ledger write");
    assert.equal(darajaCalls, darajaBefore, "Daraja never called");
  });

  // ── AVF-2: below-floor withdrawal → 426 + no hold ────────────────────────────
  await t.test("AVF-2: below-floor withdrawal → 426, no tx, no WITHDRAWAL_HOLD leg", async () => {
    await setFloorRaw("2.0.0");
    const txBefore = await prisma.paymentTransaction.count({ where: { userId, type: "WITHDRAWAL" } });
    const holdBefore = await prisma.ledgerEntry.count({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD },
    });
    const b2cBefore = b2cCalls;

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/withdrawal",
      headers: hdr("1.0.0"),
      payload: { amount: 500, phone },
    });

    assert.equal(res.statusCode, 426);
    assert.equal(res.json<{ code: string }>().code, "APP_UPGRADE_REQUIRED");
    assert.equal(await prisma.paymentTransaction.count({ where: { userId, type: "WITHDRAWAL" } }), txBefore, "NO withdrawal tx");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD } }),
      holdBefore,
      "NO WITHDRAWAL_HOLD leg"
    );
    assert.equal(b2cCalls, b2cBefore, "B2C never called");
  });

  // ── AVF-3: below-floor bet → 426 + no BET_DEBIT ──────────────────────────────
  await t.test("AVF-3: below-floor bet → 426, no BET_DEBIT ledger leg", async () => {
    await setFloorRaw("2.0.0");
    const betDebitBefore = await prisma.ledgerEntry.count({
      where: { userId, type: LedgerEntryType.BET_DEBIT },
    });

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/bets/place",
      headers: hdr("1.5.0"),
      payload: { selections: [], stakeAmount: "100.00" },
    });

    assert.equal(res.statusCode, 426, "below-floor bet must 426 before the handler");
    assert.equal(res.json<{ code: string }>().code, "APP_UPGRADE_REQUIRED");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_DEBIT } }),
      betDebitBefore,
      "NO BET_DEBIT leg written"
    );
  });

  // ── AVF-4: ORDERING — floor set AND paused → 426, not 503 ─────────────────────
  await t.test("AVF-4: below-floor + deposits paused → 426 (upgrade beats pause), not 503", async () => {
    await setFloorRaw("2.0.0");
    await pauseDeposits();

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: hdr("1.0.0"),
      payload: { amount: 500, phone },
    });

    assert.equal(res.statusCode, 426, "floor runs BEFORE the kill switch");
    assert.equal(res.json<{ code: string }>().code, "APP_UPGRADE_REQUIRED");
    await clearDepositsFlag();
  });

  // ── AVF-5: at/above floor → passes the floor (202) ───────────────────────────
  await t.test("AVF-5: at-floor client passes → deposit 202", async () => {
    await setFloorRaw("2.0.0");
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: hdr("2.0.0"),
      payload: { amount: 500, phone },
    });
    assert.equal(res.statusCode, 202, "at-floor client is not blocked");
    assert.notEqual(res.json<{ code?: string }>().code, "APP_UPGRADE_REQUIRED");
  });

  // ── AVF-6: no header → passes (web / old clients) ────────────────────────────
  await t.test("AVF-6: no X-App-Version header → deposit 202 (never blocks web/old clients)", async () => {
    await setFloorRaw("9.9.9"); // an impossibly high floor…
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: hdr(), // …but no self-identified version
      payload: { amount: 500, phone },
    });
    assert.equal(res.statusCode, 202, "absent header passes even under a high floor");
  });

  // ── AVF-7: floor unset → passes (default open) ───────────────────────────────
  await t.test("AVF-7: floor unset → deposit 202 (default open)", async () => {
    await clearFloorRaw();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: hdr("0.0.1"),
      payload: { amount: 500, phone },
    });
    assert.equal(res.statusCode, 202, "no floor set → no gate");
  });

  // ── AVF-8: malformed semver → passes (fail-open) ─────────────────────────────
  await t.test("AVF-8: malformed X-App-Version → deposit 202 (fail-open + warn)", async () => {
    await setFloorRaw("2.0.0");
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: hdr("not-a-version"),
      payload: { amount: 500, phone },
    });
    assert.equal(res.statusCode, 202, "malformed version never 500s and never blocks");
  });

  // ── AVF-9: callback UNAFFECTED while floor set ───────────────────────────────
  await t.test("AVF-9: in-flight STK callback still credits while a floor is set", async () => {
    await clearFloorRaw();
    const dep = await mpesaService.initiateDeposit(userId, 700, phone);
    const checkoutId = dep.checkoutRequestId;
    await setFloorRaw("9.9.9"); // floor as high as possible — callbacks are never gated

    const creditBefore = await prisma.ledgerEntry.count({
      where: { userId, type: LedgerEntryType.DEPOSIT, reference: checkoutId, walletId: { not: null } },
    });

    const payload: DarajaCallbackBody = {
      Body: {
        stkCallback: {
          MerchantRequestID: `m_${rand}`,
          CheckoutRequestID: checkoutId,
          ResultCode: 0,
          ResultDesc: "The service request is processed successfully.",
        },
      },
    };
    await mpesaService.processWebhookCallback(payload);

    const creditAfter = await prisma.ledgerEntry.count({
      where: { userId, type: LedgerEntryType.DEPOSIT, reference: checkoutId, walletId: { not: null } },
    });
    assert.equal(creditAfter, creditBefore + 1, "callback credit posted despite the floor");
    await clearFloorRaw();
  });

  // ── AVF-10: admin PUT persists + audits; GET reflects ────────────────────────
  await t.test("AVF-10: admin sets the floor — persists to PlatformConfig + audits (old→new)", async () => {
    await clearFloorRaw();
    const res = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/app-version-floor",
      headers: { authorization: adminAuth },
      payload: { minVersion: "2.5.0" },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { minVersion: "2.5.0" });

    const row = await prisma.platformConfig.findUnique({ where: { key: PLATFORM_CONFIG_MIN_APP_VERSION } });
    assert.ok(row, "PlatformConfig row persisted");
    assert.equal(row!.value, "2.5.0");
    assert.equal(row!.updatedBy, adminId, "records the acting admin");

    const audit = await prisma.auditLog.findFirst({
      where: { action: "PLATFORM_CONFIG_SET", entityId: PLATFORM_CONFIG_MIN_APP_VERSION },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(audit, "audit entry written");
    assert.deepEqual(audit!.before, { value: null }, "old value (unset)");
    assert.deepEqual(audit!.after, { value: "2.5.0" });
    assert.equal((audit!.metadata as { actorUserId?: string }).actorUserId, adminId);

    const get = await app.inject({
      method: "GET",
      url: "/api/v1/admin/app-version-floor",
      headers: { authorization: adminAuth },
    });
    assert.equal(get.statusCode, 200);
    assert.equal(get.json<{ minVersion: string | null }>().minVersion, "2.5.0");
  });

  // ── AVF-11: admin DELETE clears + audits; invalid semver → 400 ───────────────
  await t.test("AVF-11: admin clears the floor + audits (old→null); invalid semver → 400", async () => {
    await setFloorRaw("2.5.0");
    const del = await app.inject({
      method: "DELETE",
      url: "/api/v1/admin/app-version-floor",
      headers: { authorization: adminAuth },
    });
    assert.equal(del.statusCode, 200);
    assert.deepEqual(del.json(), { minVersion: null });
    assert.equal(
      await prisma.platformConfig.count({ where: { key: PLATFORM_CONFIG_MIN_APP_VERSION } }),
      0,
      "row removed"
    );
    const audit = await prisma.auditLog.findFirst({
      where: { action: "PLATFORM_CONFIG_SET", entityId: PLATFORM_CONFIG_MIN_APP_VERSION },
      orderBy: { createdAt: "desc" },
    });
    assert.deepEqual(audit!.after, { value: null }, "cleared → after null");

    const bad = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/app-version-floor",
      headers: { authorization: adminAuth },
      payload: { minVersion: "banana" },
    });
    assert.equal(bad.statusCode, 400, "invalid semver rejected");
    assert.equal(bad.json<{ code: string }>().code, "VALIDATION_ERROR");
  });

  // ── AVF-12: non-admin rejected ───────────────────────────────────────────────
  await t.test("AVF-12: non-admin set rejected (player → 403, anon → 401)", async () => {
    const anon = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/app-version-floor",
      payload: { minVersion: "2.0.0" },
    });
    assert.equal(anon.statusCode, 401, "unauthenticated → 401");

    const player = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/app-version-floor",
      headers: { authorization: playerAuth },
      payload: { minVersion: "2.0.0" },
    });
    assert.equal(player.statusCode, 403, "player → 403");
  });
});
