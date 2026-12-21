/**
 * M-Pesa deposit failure paths — the branches the route-driven suites never walk
 * (real Postgres; money assertions read the ledger, never a mock).
 *
 * The happy topology (initiate → STK → success callback → credit) was already
 * covered. Everything below is a failure/edge path of `mpesa.service.ts`, which
 * is now under the c8 100%-branch money gate.
 *
 *   MP-1  initiateDeposit — user has no wallet → ValidationError, no PaymentTransaction
 *   MP-2  initiateDeposit — Daraja STK error/timeout → tx marked FAILED, AppError 502, no credit
 *   MP-3  callback — malformed payload (no stkCallback) → ValidationError, nothing posted
 *   MP-4  callback — unknown CheckoutRequestID → silent no-op, no credit
 *   MP-5  callback — failure ResultCode, empty ResultDesc → failureReason falls back to
 *         "ResultCode <n>" (both sides of the `||` asserted)
 *   MP-6  getDepositStatus — Redis not configured → 503
 *   MP-7  getDepositStatus — unknown checkout session → NotFoundError
 *   MP-8  getDepositStatus — checkout belongs to another user → ForbiddenError
 *   MP-9  initiateDeposit — bare 7XXXXXXXX phone is normalised to 254XXXXXXXXX
 *
 * Money guarantees (behaviour, not new branches — see the DoD findings):
 *   MP-10 replayed Daraja callback with Redis DOWN does not double-credit (the
 *         ledger idempotency key is the fence of last resort)
 *   MP-11 the credited amount is the INITIATED amount, not the callback's Amount
 *   MP-12 in-flight guarantee — a confirmed deposit still credits while deposit
 *         intake is paused (KS-4 at the service, not just the route)
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { prisma, PaymentType, PaymentStatus, Prisma } from "@repo/db";
import { AppError, ValidationError, NotFoundError, ForbiddenError } from "@repo/shared";
import { MpesaService, type DarajaCallbackBody } from "../services/mpesa.service.js";
import { WalletService } from "../services/wallet.service.js";
import { AuthService } from "../services/auth.service.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeMockRedis(seed: Record<string, string> = {}) {
  const store = { ...seed };
  return {
    get: async (key: string) => store[key] ?? null,
    setex: async (key: string, _ttl: number, value: string) => { store[key] = value; return "OK"; },
    store,
  };
}

/** Daraja stub that always fails — network error / timeout on STK initiation. */
const failingDaraja = {
  stkPush: async () => { throw new Error("ETIMEDOUT — Daraja unreachable"); },
};

function successCallback(checkoutId: string, amount?: number): DarajaCallbackBody {
  return {
    Body: {
      stkCallback: {
        MerchantRequestID: `m_${checkoutId}`,
        CheckoutRequestID: checkoutId,
        ResultCode: 0,
        ResultDesc: "The service request is processed successfully.",
        CallbackMetadata: {
          Item: [
            ...(amount === undefined ? [] : [{ Name: "Amount", Value: amount }]),
            { Name: "MpesaReceiptNumber", Value: `REC${checkoutId.slice(-6)}` },
          ],
        },
      },
    },
  };
}

test("M-Pesa deposit failure paths (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  const userIds: string[] = [];
  const register = async (tag: string) => {
    const reg = await authService.register({
      dateOfBirth: "1990-01-01",
      phone: `078${userIds.length}${rand}`,
      password: "Deposit123!",
      email: `mp_${tag}_${rand}@sportsbook.example`,
      firstName: "Mpesa",
      lastName: "Paths",
    });
    userIds.push(reg.user.id);
    return reg.user.id;
  };

  t.after(async () => {
    for (const userId of userIds) {
      try {
        await prisma.ledgerEntry.deleteMany({ where: { userId } });
        await prisma.paymentTransaction.deleteMany({ where: { userId } });
        await prisma.userSession.deleteMany({ where: { userId } });
        await prisma.userProfile.deleteMany({ where: { userId } });
        await prisma.wallet.deleteMany({ where: { userId } });
        await prisma.user.deleteMany({ where: { id: userId } });
      } catch (err) {
        console.error("[mp cleanup]", err);
      }
    }
  });

  const userId = await register("a");
  const balanceOf = async (id: string) =>
    Number((await walletService.getBalance(id)).availableAmount);

  /** Seed a PENDING deposit exactly as initiateDeposit would have left it. */
  const seedPendingDeposit = async (checkoutId: string, amount: number) => {
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    return prisma.paymentTransaction.create({
      data: {
        userId,
        walletId: wallet.id,
        type: PaymentType.DEPOSIT,
        status: PaymentStatus.PENDING,
        amount: new Prisma.Decimal(amount),
        currency: "KES",
        customerPhone: `254788${rand}`,
        providerReference: checkoutId,
        providerStatus: "STK_SENT",
        idempotencyKey: `mp_${checkoutId}`,
      },
    });
  };

  // ── MP-1 ────────────────────────────────────────────────────────────────────
  await t.test("MP-1: initiateDeposit on a user with no wallet → ValidationError, no PaymentTransaction", async () => {
    const walletlessId = await register("w");
    await prisma.wallet.delete({ where: { userId: walletlessId } });

    const mpesa = new MpesaService({
      db: prisma,
      redis: null,
      queue: null,
      walletService,
      daraja: { stkPush: async () => "ws_CO_never" } as never,
    });

    await assert.rejects(
      () => mpesa.initiateDeposit(walletlessId, 500, "0712345678"),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError, "wallet-less deposit must be a ValidationError");
        assert.match((err as ValidationError).message, /Wallet not found/);
        return true;
      }
    );

    const txCount = await prisma.paymentTransaction.count({ where: { userId: walletlessId } });
    assert.equal(txCount, 0, "no PaymentTransaction may be created without a wallet");
  });

  // ── MP-2 ────────────────────────────────────────────────────────────────────
  await t.test("MP-2: Daraja STK error → transaction FAILED, AppError 502, wallet untouched", async () => {
    const before = await balanceOf(userId);

    const mpesa = new MpesaService({
      db: prisma,
      redis: null,
      queue: null,
      walletService,
      daraja: failingDaraja as never,
      callbackUrl: "https://test.sportsbook.example/webhook",
    });

    await assert.rejects(
      () => mpesa.initiateDeposit(userId, 500, "0712345678"),
      (err: unknown) => {
        assert.ok(err instanceof AppError, "Daraja failure surfaces as AppError");
        assert.equal((err as AppError).code, "STK_PUSH_FAILED");
        assert.equal((err as AppError).statusCode, 502);
        return true;
      }
    );

    // The PENDING record created before the network call must not dangle.
    const tx = await prisma.paymentTransaction.findFirstOrThrow({
      where: { userId, type: PaymentType.DEPOSIT },
      orderBy: { requestedAt: "desc" },
    });
    assert.equal(tx.status, PaymentStatus.FAILED, "dangling PENDING must be marked FAILED");
    assert.equal(tx.failureReason, "STK Push initiation failed — Daraja error");
    assert.equal(tx.providerReference, null, "no checkout id — Daraja never answered");

    assert.equal(await balanceOf(userId), before, "a failed STK push credits nothing");
  });

  // ── MP-3 ────────────────────────────────────────────────────────────────────
  await t.test("MP-3: malformed callback (no stkCallback) → ValidationError, nothing posted", async () => {
    const before = await balanceOf(userId);
    const mpesa = new MpesaService({ db: prisma, redis: null, queue: null, walletService });

    await assert.rejects(
      () => mpesa.processWebhookCallback({ Body: {} } as unknown as DarajaCallbackBody),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /Invalid M-Pesa callback structure/);
        return true;
      }
    );

    assert.equal(await balanceOf(userId), before, "a malformed callback credits nothing");
  });

  // ── MP-4 ────────────────────────────────────────────────────────────────────
  await t.test("MP-4: unknown CheckoutRequestID → silent no-op, no credit", async () => {
    const before = await balanceOf(userId);
    const ledgerBefore = await prisma.ledgerEntry.count({ where: { userId } });

    // Redis null forces the DB fallback; no PaymentTransaction carries this reference.
    const mpesa = new MpesaService({ db: prisma, redis: null, queue: null, walletService });
    await mpesa.processWebhookCallback(successCallback(`ws_CO_unknown_${rand}`, 500));

    assert.equal(await balanceOf(userId), before, "an unknown checkout credits nothing");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId } }),
      ledgerBefore,
      "an unknown checkout posts no ledger entry"
    );
  });

  // ── MP-5 ────────────────────────────────────────────────────────────────────
  await t.test("MP-5: failed ResultCode — empty ResultDesc falls back to \"ResultCode <n>\"", async () => {
    const before = await balanceOf(userId);
    const mpesa = new MpesaService({ db: prisma, redis: null, queue: null, walletService });

    // Side A — Daraja sent no description: the code composes one from the result code.
    const blankId = `ws_CO_blank_${rand}`;
    const blankTx = await seedPendingDeposit(blankId, 500);
    await mpesa.processWebhookCallback({
      Body: {
        stkCallback: {
          MerchantRequestID: "m1",
          CheckoutRequestID: blankId,
          ResultCode: 1032,
          ResultDesc: "",
        },
      },
    });
    const blankAfter = await prisma.paymentTransaction.findUniqueOrThrow({ where: { id: blankTx.id } });
    assert.equal(blankAfter.status, PaymentStatus.FAILED);
    assert.equal(blankAfter.failureReason, "ResultCode 1032", "blank ResultDesc → synthesised reason");

    // Side B — Daraja sent a description: it is stored verbatim.
    const descId = `ws_CO_desc_${rand}`;
    const descTx = await seedPendingDeposit(descId, 500);
    await mpesa.processWebhookCallback({
      Body: {
        stkCallback: {
          MerchantRequestID: "m2",
          CheckoutRequestID: descId,
          ResultCode: 1032,
          ResultDesc: "Request cancelled by user",
        },
      },
    });
    const descAfter = await prisma.paymentTransaction.findUniqueOrThrow({ where: { id: descTx.id } });
    assert.equal(descAfter.status, PaymentStatus.FAILED);
    assert.equal(descAfter.failureReason, "Request cancelled by user", "ResultDesc stored verbatim");

    assert.equal(await balanceOf(userId), before, "a cancelled STK credits nothing");
  });

  // ── MP-6 ────────────────────────────────────────────────────────────────────
  await t.test("MP-6: getDepositStatus without Redis → 503 SERVICE_UNAVAILABLE", async () => {
    const mpesa = new MpesaService({ db: prisma, redis: null, queue: null, walletService });

    await assert.rejects(
      () => mpesa.getDepositStatus(`ws_CO_any_${rand}`, userId),
      (err: unknown) => {
        assert.ok(err instanceof AppError);
        assert.equal((err as AppError).code, "SERVICE_UNAVAILABLE");
        assert.equal((err as AppError).statusCode, 503);
        return true;
      }
    );
  });

  // ── MP-7 ────────────────────────────────────────────────────────────────────
  await t.test("MP-7: getDepositStatus for an unknown checkout session → NotFoundError", async () => {
    const mpesa = new MpesaService({
      db: prisma,
      redis: makeMockRedis() as never,
      queue: null,
      walletService,
    });

    await assert.rejects(
      () => mpesa.getDepositStatus(`ws_CO_missing_${rand}`, userId),
      (err: unknown) => {
        assert.ok(err instanceof NotFoundError);
        assert.equal((err as NotFoundError).statusCode, 404);
        return true;
      }
    );
  });

  // ── MP-8 ────────────────────────────────────────────────────────────────────
  await t.test("MP-8: getDepositStatus for another user's checkout → ForbiddenError", async () => {
    const otherId = await register("o");
    const checkoutId = `ws_CO_owner_${rand}`;

    const mpesa = new MpesaService({
      db: prisma,
      queue: null,
      walletService,
      redis: makeMockRedis({
        [`mpesa:checkout:${checkoutId}`]: JSON.stringify({
          transactionId: "tx-owned-by-a",
          userId, // belongs to the FIRST user
          amount: 500,
          status: "PENDING",
        }),
      }) as never,
    });

    await assert.rejects(
      () => mpesa.getDepositStatus(checkoutId, otherId),
      (err: unknown) => {
        assert.ok(err instanceof ForbiddenError, "another user's checkout must not be readable");
        assert.equal((err as ForbiddenError).statusCode, 403);
        return true;
      }
    );

    // The owner still reads it.
    const owned = await mpesa.getDepositStatus(checkoutId, userId);
    assert.equal(owned.status, "PENDING");
    assert.equal(owned.amount, 500);
  });

  // ── MP-9 ────────────────────────────────────────────────────────────────────
  await t.test("MP-9: a bare 7XXXXXXXX phone is normalised to 254XXXXXXXXX", async () => {
    let sentTo = "";
    const checkoutId = `ws_CO_norm_${rand}`;
    const mpesa = new MpesaService({
      db: prisma,
      redis: null,
      queue: null,
      walletService,
      daraja: {
        stkPush: async (phone: string) => { sentTo = phone; return checkoutId; },
      } as never,
      callbackUrl: "https://test.sportsbook.example/webhook",
    });

    // No leading `+`, no leading `0`, no `254` — the third normalisation branch.
    await mpesa.initiateDeposit(userId, 500, "712345678");

    assert.equal(sentTo, "254712345678", "Daraja must receive the 254-prefixed MSISDN");
    const tx = await prisma.paymentTransaction.findFirstOrThrow({
      where: { userId, providerReference: checkoutId },
    });
    assert.equal(tx.customerPhone, "254712345678", "the stored MSISDN is normalised, not raw");
  });

  // ── MP-10 — replay safety with Redis DOWN ───────────────────────────────────
  await t.test("MP-10: a replayed Daraja callback does not double-credit (Redis down)", async () => {
    const checkoutId = `ws_CO_replay_${rand}`;
    const amount = 500;
    await seedPendingDeposit(checkoutId, amount);

    const before = await balanceOf(userId);

    // redis: null removes the `mpesa:processed:*` fence entirely, so the ONLY thing
    // standing between a Daraja retry and a double-credit is the ledger idempotency
    // key (`mpesa_credit_<checkoutId>`). That is what this asserts.
    const mpesa = new MpesaService({ db: prisma, redis: null, queue: null, walletService });

    await mpesa.processWebhookCallback(successCallback(checkoutId, amount));
    const afterFirst = await balanceOf(userId);
    assert.equal(afterFirst - before, amount, "first callback credits once");

    await mpesa.processWebhookCallback(successCallback(checkoutId, amount));
    assert.equal(await balanceOf(userId), afterFirst, "the retry must not credit a second time");

    const entries = await prisma.ledgerEntry.findMany({ where: { reference: checkoutId } });
    assert.equal(entries.length, 2, "still exactly one balanced pair after the replay");
    assert.equal(entries.reduce((s, e) => s + Number(e.amount), 0), 0, "the pair still sums to zero");
  });

  // ── MP-11 — the callback cannot inflate the amount ───────────────────────────
  await t.test("MP-11: the credit is the INITIATED amount, not the callback's Amount", async () => {
    const checkoutId = `ws_CO_amount_${rand}`;
    const initiated = 500;
    await seedPendingDeposit(checkoutId, initiated);

    const before = await balanceOf(userId);
    const mpesa = new MpesaService({ db: prisma, redis: null, queue: null, walletService });

    // A callback claiming KES 50,000 against a KES 500 STK push.
    await mpesa.processWebhookCallback(successCallback(checkoutId, 50_000));

    assert.equal(
      await balanceOf(userId) - before,
      initiated,
      "the wallet is credited the amount WE initiated, never the amount the callback claims"
    );
    const player = await prisma.ledgerEntry.findFirstOrThrow({
      where: { reference: checkoutId, walletId: { not: null } },
    });
    assert.equal(Number(player.amount), initiated, "the ledger records the initiated amount");
  });

  // ── MP-12 — in-flight guarantee at the service ───────────────────────────────
  await t.test("MP-12: a confirmed deposit still credits while deposit intake is paused", async () => {
    const existing = await prisma.platformFlag.findUnique({ where: { key: "DEPOSITS_ENABLED" } });
    const checkoutId = `ws_CO_paused_${rand}`;
    const amount = 500;
    await seedPendingDeposit(checkoutId, amount);

    try {
      // Kill switch ON (intake paused). Enforcement lives at the route; an STK push
      // already on the wire must still land — otherwise the player's money is gone.
      await prisma.platformFlag.upsert({
        where: { key: "DEPOSITS_ENABLED" },
        create: { key: "DEPOSITS_ENABLED", enabled: false },
        update: { enabled: false },
      });

      const before = await balanceOf(userId);
      const mpesa = new MpesaService({ db: prisma, redis: null, queue: null, walletService });
      await mpesa.processWebhookCallback(successCallback(checkoutId, amount));

      assert.equal(
        await balanceOf(userId) - before,
        amount,
        "an in-flight deposit is credited even with intake paused"
      );
      const tx = await prisma.paymentTransaction.findFirstOrThrow({
        where: { providerReference: checkoutId },
      });
      assert.equal(tx.status, PaymentStatus.SUCCEEDED);
    } finally {
      if (existing) {
        await prisma.platformFlag.update({
          where: { key: "DEPOSITS_ENABLED" },
          data: { enabled: existing.enabled },
        });
      } else {
        await prisma.platformFlag.deleteMany({ where: { key: "DEPOSITS_ENABLED" } });
      }
    }
  });
});
