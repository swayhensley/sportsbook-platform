/**
 * B-02: Webhook signature enforcement — real Postgres integration test.
 *
 * Tests the Daraja STK Push webhook route (mpesaWebhookRoute) using
 * fastify.inject() against a live Postgres DB to prove:
 *
 *  WH-01  Empty token segment in URL         → 401, wallet UNCHANGED
 *  WH-02  Wrong path token                   → 401, wallet UNCHANGED
 *  WH-03  Valid path token                   → 200, wallet credited once (Σ=0 pair)
 *  WH-04  Duplicate valid callback           → 200 (idempotent), single credit only
 *
 * The shared secret is carried in the URL PATH (the CallBackURL we register with
 * Daraja), NOT a header — Safaricom cannot attach custom headers to its callback.
 * This is the test that should have caught the header-only gap (§15): WH-03 sends
 * a callback shaped exactly like Safaricom's (no custom headers) and it must
 * authenticate and credit the wallet.
 *
 * NOTE: Does NOT call authService.register() — the OTP flow added on main
 * broke that method in integration tests. User/wallet are created directly
 * in Prisma to keep this test independent of the OTP regression.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { prisma, PaymentType, PaymentStatus, LedgerEntryType, WalletStatus, AccountType } from "@repo/db";
import { MpesaService } from "../services/mpesa.service.js";
import { WalletService } from "../services/wallet.service.js";
import { mpesaWebhookRoute } from "../routes/webhooks/mpesa.route.js";
import type { DarajaCallbackBody } from "../services/mpesa.service.js";

// ── Constants ─────────────────────────────────────────────────────────────────

const TEST_SECRET = "b02-test-webhook-secret-constant-time";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeMockRedis(seed: Record<string, string> = {}) {
  const store = { ...seed };
  return {
    get: async (key: string) => store[key] ?? null,
    setex: async (key: string, _ttl: number, value: string) => {
      store[key] = value;
      return "OK";
    },
    store,
  };
}

function makeCallbackPayload(checkoutId: string, amount: number): DarajaCallbackBody {
  return {
    Body: {
      stkCallback: {
        MerchantRequestID: `merchant-${checkoutId}`,
        CheckoutRequestID: checkoutId,
        ResultCode: 0,
        ResultDesc: "The service request is processed successfully.",
        CallbackMetadata: {
          Item: [
            { Name: "MpesaReceiptNumber", Value: `RECEIPT${checkoutId.slice(-6).toUpperCase()}` },
            { Name: "Amount", Value: amount },
          ],
        },
      },
    },
  };
}

async function getWalletBalance(userId: string): Promise<string> {
  const walletService = new WalletService();
  const balance = await walletService.getBalance(userId);
  return balance.availableAmount;
}

// Counts PLAYER-SIDE deposit credits (walletId set) — i.e. the number of times
// the wallet was credited. A double-entry deposit (ADR-0003 Phase B) also writes
// an operator counter-entry (accountId set, walletId null); that is excluded here
// so this stays "wallet credited N times" — the property WH-03/WH-04 assert.
async function countLedgerDeposits(userId: string): Promise<number> {
  return prisma.ledgerEntry.count({
    where: { userId, type: LedgerEntryType.DEPOSIT, walletId: { not: null } },
  });
}

// ── Main test suite ───────────────────────────────────────────────────────────

test("B-02 webhook-signatures — Daraja STK callback enforcement (real Postgres)", async (t) => {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const checkoutId = `b02_checkout_${rand}`;
  const depositAmount = 300;

  let userId = "";

  t.after(async () => {
    if (!userId) return;
    try {
      await prisma.paymentTransaction.deleteMany({ where: { userId } });
      await prisma.ledgerEntry.deleteMany({ where: { userId } });
      await prisma.userSession.deleteMany({ where: { userId } });
      await prisma.userProfile.deleteMany({ where: { userId } });
      await prisma.wallet.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    } catch { /* best-effort cleanup */ }
  });

  // Create user + wallet directly (bypasses OTP requirement)
  const { id: newUserId } = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        phone: `+25407${rand}`,
        passwordHash: "not-needed-for-webhook-test",
        email: `b02_${rand}@sportsbook.example`,
        profile: {
          create: {
            firstName: "B02",
            lastName: "Test",
            country: "KE",
          },
        },
      },
    });
    await tx.wallet.create({
      data: {
        userId: user.id,
        currency: "KES",
        availableAmount: 0.0,
        reservedAmount: 0.0,
        status: WalletStatus.ACTIVE,
      },
    });
    return user;
  });
  userId = newUserId;

  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  assert.ok(wallet, "wallet must exist after creation");

  // Create a PENDING PaymentTransaction for the checkout
  const tx = await prisma.paymentTransaction.create({
    data: {
      userId,
      walletId: wallet.id,
      type: PaymentType.DEPOSIT,
      status: PaymentStatus.PENDING,
      amount: depositAmount,
      currency: "KES",
      providerReference: checkoutId,
      idempotencyKey: `b02_idem_${rand}`,
    },
  });

  // Redis with checkout context pre-seeded (mirrors what initiateDeposit does)
  const redis = makeMockRedis({
    [`mpesa:checkout:${checkoutId}`]: JSON.stringify({
      transactionId: tx.id,
      userId,
      amount: depositAmount,
      status: "PENDING",
    }),
  });

  // Real MpesaService wired to real Postgres + mock Redis (no Daraja, no BullMQ)
  const mpesaService = new MpesaService({
    daraja: { stkPush: async () => checkoutId } as never,
    redis: redis as never,
    queue: null,
    db: prisma,
  });

  // Fastify app with the webhook route — uses TEST_SECRET, not config secret
  const app = Fastify({ logger: false });
  await app.register(mpesaWebhookRoute, {
    mpesaService,
    queue: null,
    webhookSecret: TEST_SECRET,
  });
  await app.ready();

  const payload = makeCallbackPayload(checkoutId, depositAmount);

  // Safaricom calls the CallBackURL we registered: <prefix>/<secret>. The route
  // is mounted at the test root, so the valid callback URL is `/${TEST_SECRET}`.
  const validUrl = `/${TEST_SECRET}`;

  // ── WH-01: empty token segment in URL → 401, wallet unchanged ────────────

  await t.test("WH-01 — empty token segment → 401, wallet unchanged", async () => {
    const balanceBefore = await getWalletBalance(userId);

    const res = await app.inject({
      method: "POST",
      url: "/",
      headers: { "content-type": "application/json" },
      payload,
    });

    assert.equal(res.statusCode, 401, "empty token segment → constant-time compare fails → 401");
    assert.equal(res.json<{ code: string }>().code, "INVALID_SIGNATURE");

    const balanceAfter = await getWalletBalance(userId);
    assert.equal(balanceAfter, balanceBefore, "wallet must be unchanged with no token");

    const deposits = await countLedgerDeposits(userId);
    assert.equal(deposits, 0, "no DEPOSIT LedgerEntry must exist");
  });

  // ── WH-02: wrong path token → 401, wallet unchanged ──────────────────────

  await t.test("WH-02 — wrong path token → 401, wallet unchanged", async () => {
    const balanceBefore = await getWalletBalance(userId);

    const res = await app.inject({
      method: "POST",
      url: "/totally-wrong-secret",
      headers: { "content-type": "application/json" },
      payload,
    });

    assert.equal(res.statusCode, 401, "must be 401 for wrong token");
    assert.equal(res.json<{ code: string }>().code, "INVALID_SIGNATURE");

    const balanceAfter = await getWalletBalance(userId);
    assert.equal(balanceAfter, balanceBefore, "wallet must be unchanged after wrong token");

    const deposits = await countLedgerDeposits(userId);
    assert.equal(deposits, 0, "no DEPOSIT LedgerEntry must exist after wrong token");
  });

  // ── WH-03: valid token → 200, wallet credited once as a Σ=0 double-entry ──

  await t.test("WH-03 — valid token → 200, wallet credited once (+player / −OPERATOR_BANK_CLEARING, Σ=0)", async () => {
    const res = await app.inject({
      method: "POST",
      url: validUrl,
      headers: { "content-type": "application/json" },
      payload,
    });

    assert.equal(res.statusCode, 200, "valid callback must return 200");

    const balance = await getWalletBalance(userId);
    assert.equal(balance, `${depositAmount}.00`, "wallet must be credited after valid callback");

    const deposits = await countLedgerDeposits(userId);
    assert.equal(deposits, 1, "exactly one wallet-side DEPOSIT LedgerEntry must exist");

    // The deposit posts a balanced double-entry pair: +player wallet / −operator.
    const pair = await prisma.ledgerEntry.findMany({
      where: { userId, type: LedgerEntryType.DEPOSIT },
    });
    assert.equal(pair.length, 2, "deposit posts a double-entry pair");
    assert.equal(pair.reduce((s, e) => s + Number(e.amount), 0), 0, "deposit pair sums to zero (Σ=0)");
    const player = pair.find((e) => e.walletId !== null)!;
    const operator = pair.find((e) => e.accountId !== null)!;
    assert.equal(Number(player.amount), depositAmount, "player side is +amount");
    const acct = await prisma.account.findUniqueOrThrow({ where: { id: operator.accountId! } });
    assert.equal(acct.type, AccountType.OPERATOR_BANK_CLEARING, "operator side is OPERATOR_BANK_CLEARING");

    const txRecord = await prisma.paymentTransaction.findUnique({ where: { id: tx.id } });
    assert.equal(txRecord!.status, PaymentStatus.SUCCEEDED, "PaymentTransaction must be SUCCEEDED");
  });

  // ── WH-04: duplicate valid callback → 200 (idempotent), single credit ────

  await t.test("WH-04 — duplicate valid callback → 200, still single credit (idempotent)", async () => {
    const res = await app.inject({
      method: "POST",
      url: validUrl,
      headers: { "content-type": "application/json" },
      payload,
    });

    assert.equal(res.statusCode, 200, "duplicate callback must still return 200");

    const balance = await getWalletBalance(userId);
    assert.equal(balance, `${depositAmount}.00`, "wallet must not be double-credited");

    const deposits = await countLedgerDeposits(userId);
    assert.equal(deposits, 1, "must still be exactly one DEPOSIT LedgerEntry (idempotent)");
  });

  await app.close();
});
