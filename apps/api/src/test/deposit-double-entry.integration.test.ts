/**
 * Deposit double-entry posting — ADR-0003 Phase B (real Postgres).
 *
 * The confirmed-deposit credit now posts a balanced pair: player +amount and the
 * OPERATOR_BANK_CLEARING counter-entry −amount, sharing one transactionGroupId,
 * summing to zero. Mocked tests miss transaction-ordering bugs → real DB.
 *
 *   DD-1 confirmed M-Pesa deposit (real processWebhookCallback) → EXACTLY 2 entries,
 *        one transactionGroupId, sum-to-zero, player(walletId,+amt)/operator(accountId,−amt),
 *        wallet balance += amount
 *   DD-2 ATOMICITY: forced failure on the operator (second) insert rolls back the
 *        player (first) — no orphan single-side entry; wallet unchanged
 *   DD-3 idempotency: posting the same key twice does not double-post
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import {
  prisma,
  AccountType,
  LedgerEntryType,
  LedgerEntryStatus,
  PaymentType,
  PaymentStatus,
  Prisma,
} from "@repo/db";
import { MpesaService } from "../services/mpesa.service.js";
import { WalletService } from "../services/wallet.service.js";
import { AuthService } from "../services/auth.service.js";

test("Deposit double-entry posting (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  let userId = "";
  let walletId = "";

  t.after(async () => {
    try {
      if (userId) {
        await prisma.ledgerEntry.deleteMany({ where: { OR: [{ userId }, { walletId }] } });
        await prisma.paymentTransaction.deleteMany({ where: { userId } });
        await prisma.userSession.deleteMany({ where: { userId } });
        await prisma.userProfile.deleteMany({ where: { userId } });
        await prisma.wallet.deleteMany({ where: { userId } });
        await prisma.user.deleteMany({ where: { id: userId } });
      }
    } catch (err) {
      console.error("[dd cleanup]", err);
    }
  });

  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone: `0799${rand}`, password: "Deposit123!", email: `dep_${rand}@sportsbook.example`, firstName: "Dep", lastName: "Osit",
  });
  userId = reg.user.id;
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
  walletId = wallet.id;

  await t.test("DD-1: confirmed deposit posts a balanced pair (real callback path)", async () => {
    const checkoutId = `ws_CO_dd1_${rand}`;
    const amount = 500;
    await prisma.paymentTransaction.create({
      data: {
        userId, walletId, type: PaymentType.DEPOSIT, status: PaymentStatus.PENDING,
        amount: new Prisma.Decimal(amount), currency: "KES", customerPhone: `0799${rand}`,
        providerReference: checkoutId, idempotencyKey: `dep_init_${rand}`,
      },
    });

    const balanceBefore = Number((await walletService.getBalance(userId)).availableAmount);

    // Real deposit-confirmation path: redis null → DB lookup by providerReference.
    const mpesa = new MpesaService({ db: prisma, redis: null, walletService });
    await mpesa.processWebhookCallback({
      Body: { stkCallback: { CheckoutRequestID: checkoutId, ResultCode: 0, ResultDesc: "Success" } },
    } as Parameters<MpesaService["processWebhookCallback"]>[0]);

    const entries = await prisma.ledgerEntry.findMany({
      where: { reference: checkoutId },
      orderBy: { amount: "desc" },
    });
    assert.equal(entries.length, 2, "exactly two ledger entries for the deposit");

    const groups = new Set(entries.map((e) => e.transactionGroupId));
    assert.equal(groups.size, 1, "both entries share ONE transactionGroupId");
    assert.ok([...groups][0], "transactionGroupId is set");

    const sum = entries.reduce((s, e) => s + Number(e.amount), 0);
    assert.equal(sum, 0, "the pair sums to zero");

    const player = entries.find((e) => e.walletId !== null)!;
    const operator = entries.find((e) => e.accountId !== null)!;
    assert.ok(player && operator, "one player-side and one operator-side entry");
    assert.equal(player.walletId, walletId);
    assert.equal(player.accountId, null);
    assert.equal(Number(player.amount), amount, "player side +amount");
    assert.equal(operator.walletId, null);
    assert.equal(Number(operator.amount), -amount, "operator side −amount");
    assert.equal(operator.userId, userId, "operator side carries the related depositor");

    const opAccount = await prisma.account.findUniqueOrThrow({ where: { id: operator.accountId! } });
    assert.equal(opAccount.type, AccountType.OPERATOR_BANK_CLEARING, "deposit counter-account is OPERATOR_BANK_CLEARING");

    const balanceAfter = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal((balanceAfter - balanceBefore).toFixed(2), amount.toFixed(2), "wallet increased by amount");
  });

  await t.test("DD-2: atomicity — forced operator-insert failure rolls back the player entry (no orphan)", async () => {
    const key = `dd2_${rand}`;
    const amount = 300;
    // Pre-seed a row that collides with the operator-side idempotency key (`${key}:op`),
    // so the operator insert throws a unique violation AFTER the player insert.
    await prisma.ledgerEntry.create({
      data: {
        accountId: "acct_operator_bank_clearing", userId, type: LedgerEntryType.DEPOSIT,
        status: LedgerEntryStatus.POSTED, amount: new Prisma.Decimal(0),
        balanceBefore: new Prisma.Decimal(0), balanceAfter: new Prisma.Decimal(0),
        idempotencyKey: `${key}:op`,
      },
    });

    const balanceBefore = Number((await walletService.getBalance(userId)).availableAmount);

    await assert.rejects(
      () => walletService.postDoubleEntry({
        userId, amount, type: LedgerEntryType.DEPOSIT,
        operatorAccountType: AccountType.OPERATOR_BANK_CLEARING, idempotencyKey: key,
      }),
      "operator-side unique violation must throw"
    );

    // The player entry (key) must NOT exist — the whole tx rolled back.
    const orphan = await prisma.ledgerEntry.findUnique({ where: { idempotencyKey: key } });
    assert.equal(orphan, null, "no orphan player-side entry after rollback");

    const balanceAfter = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal(balanceBefore.toFixed(2), balanceAfter.toFixed(2), "wallet unchanged after rollback");
  });

  await t.test("DD-3: idempotency — re-posting the same key does not double-post", async () => {
    const key = `dd3_${rand}`;
    const amount = 200;
    const first = await walletService.postDoubleEntry({
      userId, amount, type: LedgerEntryType.DEPOSIT,
      operatorAccountType: AccountType.OPERATOR_BANK_CLEARING, idempotencyKey: key,
    });
    const balanceAfterFirst = Number((await walletService.getBalance(userId)).availableAmount);

    const second = await walletService.postDoubleEntry({
      userId, amount, type: LedgerEntryType.DEPOSIT,
      operatorAccountType: AccountType.OPERATOR_BANK_CLEARING, idempotencyKey: key,
    });
    assert.equal(second.playerEntry.id, first.playerEntry.id, "same player entry returned (no new post)");

    const count = await prisma.ledgerEntry.count({ where: { idempotencyKey: { in: [key, `${key}:op`] } } });
    assert.equal(count, 2, "still exactly two entries after re-post");
    const balanceAfterSecond = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal(balanceAfterFirst.toFixed(2), balanceAfterSecond.toFixed(2), "balance not credited twice");
  });
});
