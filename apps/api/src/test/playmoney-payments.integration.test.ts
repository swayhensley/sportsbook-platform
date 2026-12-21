/**
 * Play-money payments (PAYMENT_PROVIDER=playmoney) — real Postgres.
 *
 * The play-money clients never call a payment network; the services settle the
 * transaction straight away through the real callback path. These tests prove
 * the ledger behaves exactly as with a real provider:
 *
 *   PM-1 deposit → SUCCEEDED at once, wallet += amount, balanced double-entry pair
 *   PM-2 withdrawal → SUCCEEDED at once, wallet −= amount, hold pair sums to zero
 *   PM-3 withdrawal above balance → rejected, nothing posted
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { prisma, PaymentType, PaymentStatus, VerificationStatus } from "@repo/db";
import { MpesaService } from "../services/mpesa.service.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { WalletService } from "../services/wallet.service.js";
import { AuthService } from "../services/auth.service.js";
import { PlayMoneyStkClient, PlayMoneyB2CClient } from "../lib/playmoney.client.js";

test("Play-money payments (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const phone = `0788${rand}`;
  let userId = "";

  t.after(async () => {
    try {
      if (userId) {
        const wallet = await prisma.wallet.findUnique({ where: { userId } });
        await prisma.ledgerEntry.deleteMany({ where: { OR: [{ userId }, ...(wallet ? [{ walletId: wallet.id }] : [])] } });
        await prisma.paymentTransaction.deleteMany({ where: { userId } });
        await prisma.userSession.deleteMany({ where: { userId } });
        await prisma.userProfile.deleteMany({ where: { userId } });
        await prisma.wallet.deleteMany({ where: { userId } });
        await prisma.user.deleteMany({ where: { id: userId } });
      }
    } catch (err) {
      console.error("[pm cleanup]", err);
    }
  });

  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone, password: "PlayMoney1!", email: `pm_${rand}@sportsbook.example`, firstName: "Play", lastName: "Money",
  });
  userId = reg.user.id;
  await prisma.user.update({ where: { id: userId }, data: { verificationStatus: VerificationStatus.VERIFIED } });

  const balance = async () => Number((await walletService.getBalance(userId)).availableAmount);
  const groupSum = async (reference: string) => {
    const entries = await prisma.ledgerEntry.findMany({ where: { reference } });
    return { count: entries.length, sum: entries.reduce((s, e) => s + Number(e.amount), 0) };
  };

  await t.test("PM-1: deposit settles at once with a balanced ledger pair", async () => {
    const before = await balance();
    const svc = new MpesaService({ daraja: new PlayMoneyStkClient(), redis: null, queue: null, walletService });

    const res = await svc.initiateDeposit(userId, 1000, phone);

    assert.equal(res.message, "Play money added to your wallet");
    const tx = await prisma.paymentTransaction.findUniqueOrThrow({ where: { id: res.transactionId } });
    assert.equal(tx.status, PaymentStatus.SUCCEEDED);
    assert.ok(tx.providerReference?.startsWith("PLAY-DEP-"));
    assert.equal(await balance(), before + 1000);

    const pair = await groupSum(res.checkoutRequestId);
    assert.equal(pair.count, 2, "player credit + operator counter-entry");
    assert.equal(pair.sum, 0, "the pair sums to zero");
  });

  await t.test("PM-2: withdrawal settles at once and debits the wallet", async () => {
    const before = await balance();
    const svc = new WithdrawalService({ b2cClient: new PlayMoneyB2CClient(), redis: null, queue: null, walletService });

    const res = await svc.requestWithdrawal(userId, 400, phone);

    assert.equal(res.message, "Play money withdrawal completed");
    const tx = await prisma.paymentTransaction.findUniqueOrThrow({ where: { id: res.withdrawalId } });
    assert.equal(tx.type, PaymentType.WITHDRAWAL);
    assert.equal(tx.status, PaymentStatus.SUCCEEDED);
    assert.equal(await balance(), before - 400);
  });

  await t.test("PM-3: withdrawal above the balance is rejected and posts nothing", async () => {
    const before = await balance();
    const txCount = await prisma.paymentTransaction.count({ where: { userId } });
    const svc = new WithdrawalService({ b2cClient: new PlayMoneyB2CClient(), redis: null, queue: null, walletService });

    await assert.rejects(svc.requestWithdrawal(userId, before + 10_000, phone));

    assert.equal(await balance(), before);
    assert.equal(await prisma.paymentTransaction.count({ where: { userId, status: PaymentStatus.SUCCEEDED } }), txCount);
  });
});
