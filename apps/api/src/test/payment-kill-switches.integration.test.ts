/**
 * Payment kill switches — real-Postgres route + service tests.
 *
 * KS-1 deposits paused  → POST deposit 503 DEPOSITS_PAUSED, NO PaymentTransaction,
 *      NO ledger write, Daraja never called.
 * KS-2 deposits enabled → POST deposit 202 (normal), a PENDING tx is created.
 * KS-3 withdrawals paused → POST withdrawal 503 WITHDRAWALS_PAUSED, NO tx, NO ledger
 *      leg, B2C never called (withdrawal DOES write a hold ledger when it runs, so
 *      this is a real "no ledger write" proof).
 * KS-4 IN-FLIGHT: with deposits paused, an already-initiated STK callback STILL
 *      credits the wallet — pausing intake never strands a confirmed payment.
 * KS-5 admin flip persists to PlatformFlag AND writes an audit log (who/old→new);
 *      GET reflects the new state.
 * KS-6 non-admin flip rejected (player → 403, unauthenticated → 401).
 * KS-7 service resolution: no row → env default (enabled); a row overrides live.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { prisma, VerificationStatus, LedgerEntryType } from "@repo/db";
import {
  PLATFORM_FLAG_DEPOSITS,
  PLATFORM_FLAG_WITHDRAWALS,
} from "@repo/shared";
import { mpesaPaymentRoute } from "../routes/payments/mpesa.route.js";
import { withdrawalRoute } from "../routes/payments/withdrawal.route.js";
import { paymentSwitchesRoute } from "../routes/admin/payment-switches.route.js";
import { MpesaService } from "../services/mpesa.service.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { WalletService } from "../services/wallet.service.js";
import { PlatformFlagService } from "../services/platform-flag.service.js";
import { AuthService } from "../services/auth.service.js";
import { signAccessToken } from "../lib/jwt.js";
import type { DarajaClient } from "../lib/daraja.client.js";
import type { DarajaB2CClient } from "../lib/daraja-b2c.client.js";
import type { DarajaCallbackBody } from "../services/mpesa.service.js";

// ── Flag helpers — raw upsert/delete (NOT setFlag, to avoid audit-log noise) ────
async function pauseFlag(key: string): Promise<void> {
  await prisma.platformFlag.upsert({
    where: { key },
    create: { key, enabled: false },
    update: { enabled: false },
  });
}
async function clearFlag(key: string): Promise<void> {
  await prisma.platformFlag.deleteMany({ where: { key } });
}

test("Payment kill switches (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  // Real MpesaService with a mock Daraja client (so we can assert it is NOT called
  // when paused) and redis:null (checkout ctx falls back to DB lookup).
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

  // Real WithdrawalService with a mock B2C client.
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
  await app.register(paymentSwitchesRoute, { prefix: "/api/v1/admin/payments/switches" });
  await app.ready();

  let userId = "";
  let adminId = "";
  const phone = `0755${rand}`;

  t.after(async () => {
    try {
      await clearFlag(PLATFORM_FLAG_DEPOSITS);
      await clearFlag(PLATFORM_FLAG_WITHDRAWALS);
      for (const uid of [userId, adminId].filter(Boolean)) {
        await prisma.auditLog.deleteMany({ where: { entityId: PLATFORM_FLAG_DEPOSITS } });
        await prisma.paymentTransaction.deleteMany({ where: { userId: uid } });
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    } catch (err) {
      console.error("[kill-switch cleanup]", err);
    }
    await app.close();
  });

  // Player (VERIFIED + funded) + admin.
  const reg = await authService.register({
    dateOfBirth: "1990-01-01",
    phone,
    password: "Kill12345!",
    email: `ks_${rand}@sportsbook.example`,
    firstName: "Kill",
    lastName: "Switch",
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
    idempotencyKey: `ks_fund_${rand}`,
    reference: "KS_FUNDING",
  });

  const adminReg = await authService.register({
    dateOfBirth: "1990-01-01",
    phone: `0766${rand}`,
    password: "Admin12345!",
    email: `ksadmin_${rand}@sportsbook.example`,
    firstName: "Ad",
    lastName: "Min",
  });
  adminId = adminReg.user.id;
  await prisma.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });

  const playerAuth = `Bearer ${signAccessToken({ userId, role: "PLAYER" })}`;
  const adminAuth = `Bearer ${signAccessToken({ userId: adminId, role: "ADMIN" })}`;

  const fundingLedgerCount = await prisma.ledgerEntry.count({ where: { userId } });

  // ── KS-1: deposits paused → 503 + no side effects ────────────────────────────
  await t.test("KS-1: deposits paused → 503 DEPOSITS_PAUSED, no tx, no ledger, no Daraja", async () => {
    await pauseFlag(PLATFORM_FLAG_DEPOSITS);
    const txBefore = await prisma.paymentTransaction.count({ where: { userId } });
    const darajaBefore = darajaCalls;

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: { authorization: playerAuth },
      payload: { amount: 500, phone },
    });

    assert.equal(res.statusCode, 503, "paused deposit must 503");
    const body = res.json<{ code: string; error: string }>();
    assert.equal(body.code, "DEPOSITS_PAUSED");
    assert.match(body.error, /funds are safe/i, "reassuring copy");

    assert.equal(
      await prisma.paymentTransaction.count({ where: { userId } }),
      txBefore,
      "NO PaymentTransaction created"
    );
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId } }),
      fundingLedgerCount,
      "NO ledger write"
    );
    assert.equal(darajaCalls, darajaBefore, "Daraja STK push never called");
  });

  // ── KS-2: deposits enabled → normal 202 ──────────────────────────────────────
  await t.test("KS-2: deposits enabled → 202 normal, PENDING tx created", async () => {
    await clearFlag(PLATFORM_FLAG_DEPOSITS); // absence = default enabled
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: { authorization: playerAuth },
      payload: { amount: 500, phone },
    });
    assert.equal(res.statusCode, 202, "enabled deposit proceeds");
    assert.ok(res.json<{ checkoutRequestId: string }>().checkoutRequestId);
    assert.ok(darajaCalls >= 1, "Daraja was called");
    assert.ok(
      (await prisma.paymentTransaction.count({ where: { userId, type: "DEPOSIT" } })) >= 1,
      "a deposit tx now exists"
    );
  });

  // ── KS-3: withdrawals paused → 503 + no ledger hold ──────────────────────────
  await t.test("KS-3: withdrawals paused → 503 WITHDRAWALS_PAUSED, no tx, no hold ledger, no B2C", async () => {
    await pauseFlag(PLATFORM_FLAG_WITHDRAWALS);
    const wdTxBefore = await prisma.paymentTransaction.count({ where: { userId, type: "WITHDRAWAL" } });
    const holdBefore = await prisma.ledgerEntry.count({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD },
    });
    const b2cBefore = b2cCalls;

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/payments/withdrawal",
      headers: { authorization: playerAuth },
      payload: { amount: 500, phone },
    });

    assert.equal(res.statusCode, 503, "paused withdrawal must 503");
    const body = res.json<{ code: string; error: string }>();
    assert.equal(body.code, "WITHDRAWALS_PAUSED");
    assert.match(body.error, /funds are safe/i);

    assert.equal(
      await prisma.paymentTransaction.count({ where: { userId, type: "WITHDRAWAL" } }),
      wdTxBefore,
      "NO withdrawal tx created"
    );
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD } }),
      holdBefore,
      "NO WITHDRAWAL_HOLD ledger leg written"
    );
    assert.equal(b2cCalls, b2cBefore, "Daraja B2C never called");
    await clearFlag(PLATFORM_FLAG_WITHDRAWALS);
  });

  // ── KS-4: IN-FLIGHT callback still processes while deposits paused ────────────
  await t.test("KS-4: in-flight STK callback credits the wallet even with deposits paused", async () => {
    await clearFlag(PLATFORM_FLAG_DEPOSITS);
    // Initiate a real deposit (creates PENDING tx + providerReference = checkoutId).
    const dep = await mpesaService.initiateDeposit(userId, 700, phone);
    const checkoutId = dep.checkoutRequestId;

    // Now PAUSE deposits — intake is closed…
    await pauseFlag(PLATFORM_FLAG_DEPOSITS);

    const creditBefore = await prisma.ledgerEntry.count({
      where: { userId, type: LedgerEntryType.DEPOSIT, reference: checkoutId, walletId: { not: null } },
    });

    // …but the confirmed callback for the already-initiated STK must STILL credit.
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

    const tx = await prisma.paymentTransaction.findFirst({
      where: { userId, providerReference: checkoutId },
    });
    assert.ok(tx, "the in-flight tx exists");
    assert.equal(tx!.status, "SUCCEEDED", "callback marked it SUCCEEDED despite the pause");

    const creditAfter = await prisma.ledgerEntry.count({
      where: { userId, type: LedgerEntryType.DEPOSIT, reference: checkoutId, walletId: { not: null } },
    });
    assert.equal(creditAfter, creditBefore + 1, "the DEPOSIT credit was posted (funds not stranded)");
    await clearFlag(PLATFORM_FLAG_DEPOSITS);
  });

  // ── KS-5: admin flip persists + audit-logs; GET reflects it ──────────────────
  await t.test("KS-5: admin flip persists to PlatformFlag + writes an audit log", async () => {
    await clearFlag(PLATFORM_FLAG_DEPOSITS); // start from default (enabled)

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/admin/payments/switches",
      headers: { authorization: adminAuth },
      payload: { flag: PLATFORM_FLAG_DEPOSITS, enabled: false },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { flag: PLATFORM_FLAG_DEPOSITS, enabled: false });

    // Persisted.
    const row = await prisma.platformFlag.findUnique({ where: { key: PLATFORM_FLAG_DEPOSITS } });
    assert.ok(row, "PlatformFlag row persisted");
    assert.equal(row!.enabled, false);
    assert.equal(row!.updatedBy, adminId, "records the acting admin");

    // Audit-logged (who / which / old→new).
    const audit = await prisma.auditLog.findFirst({
      where: { action: "PLATFORM_FLAG_SET", entityId: PLATFORM_FLAG_DEPOSITS },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(audit, "audit entry written");
    assert.deepEqual(audit!.before, { enabled: true }, "old value from the env default");
    assert.deepEqual(audit!.after, { enabled: false });
    assert.equal((audit!.metadata as { actorUserId?: string }).actorUserId, adminId);

    // GET reflects the new state.
    const get = await app.inject({
      method: "GET",
      url: "/api/v1/admin/payments/switches",
      headers: { authorization: adminAuth },
    });
    assert.equal(get.statusCode, 200);
    const flags = get.json<{ flags: Record<string, boolean> }>().flags;
    assert.equal(flags[PLATFORM_FLAG_DEPOSITS], false);
    assert.equal(flags[PLATFORM_FLAG_WITHDRAWALS], true, "the other flag stays at its default");

    await clearFlag(PLATFORM_FLAG_DEPOSITS);
  });

  // ── KS-6: non-admin flip rejected ────────────────────────────────────────────
  await t.test("KS-6: non-admin flip rejected (player → 403, anon → 401)", async () => {
    const anon = await app.inject({
      method: "POST",
      url: "/api/v1/admin/payments/switches",
      payload: { flag: PLATFORM_FLAG_DEPOSITS, enabled: false },
    });
    assert.equal(anon.statusCode, 401, "unauthenticated → 401");

    const player = await app.inject({
      method: "POST",
      url: "/api/v1/admin/payments/switches",
      headers: { authorization: playerAuth },
      payload: { flag: PLATFORM_FLAG_DEPOSITS, enabled: false },
    });
    assert.equal(player.statusCode, 403, "non-admin → 403");

    // No row was written by the rejected attempts.
    assert.equal(
      await prisma.platformFlag.findUnique({ where: { key: PLATFORM_FLAG_DEPOSITS } }),
      null,
      "rejected flips persist nothing"
    );
  });

  // ── KS-7: service resolution (default vs override) ───────────────────────────
  await t.test("KS-7: isEnabled falls back to env default, a row overrides live", async () => {
    const svc = new PlatformFlagService();
    await clearFlag(PLATFORM_FLAG_WITHDRAWALS);
    assert.equal(
      await svc.isEnabled(PLATFORM_FLAG_WITHDRAWALS),
      true,
      "no row → env default (enabled)"
    );

    await pauseFlag(PLATFORM_FLAG_WITHDRAWALS);
    assert.equal(await svc.isEnabled(PLATFORM_FLAG_WITHDRAWALS), false, "row overrides");

    const all = await svc.getAll();
    assert.equal(all[PLATFORM_FLAG_WITHDRAWALS], false);
    assert.equal(all[PLATFORM_FLAG_DEPOSITS], true, "unset flag reads its default");
    await clearFlag(PLATFORM_FLAG_WITHDRAWALS);
  });

  // ── KS-8: injected deps + re-flip over an existing row (audit old = row value) ─
  await t.test("KS-8: injected defaults honoured; re-flip reads old value from the existing row", async () => {
    await clearFlag(PLATFORM_FLAG_WITHDRAWALS);
    // Injected deps: a DI-provided default of `false` is used when no row exists.
    const svc = new PlatformFlagService({
      db: prisma,
      defaults: { DEPOSITS_ENABLED: true, WITHDRAWALS_ENABLED: false },
    });
    assert.equal(
      await svc.isEnabled(PLATFORM_FLAG_WITHDRAWALS),
      false,
      "injected default overrides the env default when no row exists"
    );

    // First flip: no row yet → audit `before` = the (injected) default.
    const first = await svc.setFlag({
      key: PLATFORM_FLAG_WITHDRAWALS,
      enabled: true,
      actorUserId: adminId,
      actorRole: "ADMIN",
    });
    assert.equal(first.enabled, true);

    // Second flip: a row now EXISTS → audit `before` = the existing row's value.
    await svc.setFlag({
      key: PLATFORM_FLAG_WITHDRAWALS,
      enabled: false,
      actorUserId: adminId,
      actorRole: "ADMIN",
    });
    const audit = await prisma.auditLog.findFirst({
      where: { action: "PLATFORM_FLAG_SET", entityId: PLATFORM_FLAG_WITHDRAWALS },
      orderBy: { createdAt: "desc" },
    });
    assert.deepEqual(audit!.before, { enabled: true }, "old value came from the existing row");
    assert.deepEqual(audit!.after, { enabled: false });

    await prisma.auditLog.deleteMany({ where: { entityId: PLATFORM_FLAG_WITHDRAWALS } });
    await clearFlag(PLATFORM_FLAG_WITHDRAWALS);
  });
});
