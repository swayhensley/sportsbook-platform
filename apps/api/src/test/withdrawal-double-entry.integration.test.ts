/**
 * Withdrawal double-entry lifecycle — ADR-0003 Phase B (real Postgres).
 *
 * The withdrawal flow now posts double-entry across its whole lifecycle:
 *   request hold   → player −amount / operator(OPERATOR_BANK_CLEARING) +amount  (group G1)
 *   B2C failure    → reversal mirror: player +amount / operator −amount         (group G2, linked to G1)
 *   B2C success    → no second posting (the hold already moved the money)
 *
 *   WD-1 request → paired posting sums to zero; wallet debited by amount
 *   WD-2 failure round-trip → 4 entries / 2 groups, each group zero, grand sum zero, wallet restored
 *   WD-3 reversal idempotency → redelivered failure reverses ONCE (no double credit)
 *   WD-4 request idempotency → same hold key does not double-debit
 *   WD-5 B2C success → no double-post; balance stays debited
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import {
  prisma,
  AccountType,
  LedgerEntryType,
  VerificationStatus,
} from "@repo/db";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { WalletService } from "../services/wallet.service.js";
import { AuthService } from "../services/auth.service.js";
import type { DarajaB2CClient } from "../lib/daraja-b2c.client.js";

function makeMockB2C(conversationId: string) {
  return { paymentRequest: async () => conversationId } as unknown as DarajaB2CClient;
}

async function groupOf(entryId: string): Promise<string> {
  const e = await prisma.ledgerEntry.findUniqueOrThrow({ where: { id: entryId } });
  return e.transactionGroupId!;
}
async function entriesInGroup(groupId: string) {
  return prisma.ledgerEntry.findMany({ where: { transactionGroupId: groupId } });
}
function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

test("Withdrawal double-entry lifecycle (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];

  async function makeUser(seq: string, funds: number): Promise<{ userId: string; phone: string }> {
    const phone = `07${seq}${rand}`.slice(0, 13);
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone, password: "Withdraw1!", email: `wd_${seq}_${rand}@sportsbook.example`, firstName: "W", lastName: seq,
    });
    await prisma.user.update({ where: { id: reg.user.id }, data: { verificationStatus: VerificationStatus.VERIFIED } });
    await walletService.credit({ userId: reg.user.id, amount: funds, type: "DEPOSIT", idempotencyKey: `wd_fund_${seq}_${rand}`, reference: "fund" });
    userIds.push(reg.user.id);
    return { userId: reg.user.id, phone };
  }

  t.after(async () => {
    try {
      for (const uid of userIds) {
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.paymentTransaction.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    } catch (err) {
      console.error("[wd cleanup]", err);
    }
  });

  await t.test("WD-1: request posts a balanced hold pair (player −amt / operator +amt), wallet debited", async () => {
    const { userId, phone } = await makeUser("11", 1000);
    const svc = new WithdrawalService({ b2cClient: makeMockB2C(`ws_wd1_${rand}`), redis: null, queue: null });

    await svc.requestWithdrawal(userId, 600, phone);

    const holdPlayer = await prisma.ledgerEntry.findFirstOrThrow({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD, walletId: { not: null } },
    });
    const group = await entriesInGroup(holdPlayer.transactionGroupId!);
    assert.equal(group.length, 2, "hold posts exactly two entries");
    assert.equal(sum(group), 0, "hold pair sums to zero");

    const player = group.find((e) => e.walletId !== null)!;
    const operator = group.find((e) => e.accountId !== null)!;
    assert.equal(Number(player.amount), -600, "player side −amount (debit)");
    assert.equal(Number(operator.amount), 600, "operator side +amount");
    const acct = await prisma.account.findUniqueOrThrow({ where: { id: operator.accountId! } });
    assert.equal(acct.type, AccountType.OPERATOR_BANK_CLEARING, "counter-account is OPERATOR_BANK_CLEARING");

    assert.equal((await walletService.getBalance(userId)).availableAmount, "400.00", "wallet debited by amount");
  });

  await t.test("WD-2/WD-3: B2C failure reverses (round-trip net zero, wallet restored) and is idempotent", async () => {
    const { userId, phone } = await makeUser("12", 1000);
    const conversationId = `ws_wd2_${rand}`;
    const svc = new WithdrawalService({ b2cClient: makeMockB2C(conversationId), redis: null, queue: null });

    const { withdrawalId } = await svc.requestWithdrawal(userId, 600, phone);
    assert.equal((await walletService.getBalance(userId)).availableAmount, "400.00");
    const holdPlayer = await prisma.ledgerEntry.findFirstOrThrow({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD, walletId: { not: null } },
    });
    const holdGroup = holdPlayer.transactionGroupId!;

    // B2C failure callback (redis null → DB lookup by providerReference)
    await svc.processB2CCallback({
      Result: { ConversationID: conversationId, ResultCode: 1, ResultDesc: "Insufficient B2C float" },
    } as Parameters<WithdrawalService["processB2CCallback"]>[0]);

    const reversalPlayer = await prisma.ledgerEntry.findFirstOrThrow({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_REVERSAL, walletId: { not: null } },
    });
    const reversalGroup = reversalPlayer.transactionGroupId!;

    const all = await prisma.ledgerEntry.findMany({ where: { userId, type: { in: [LedgerEntryType.WITHDRAWAL_HOLD, LedgerEntryType.WITHDRAWAL_REVERSAL] } } });
    assert.equal(all.length, 4, "4 entries: hold pair + reversal pair");
    assert.notEqual(holdGroup, reversalGroup, "reversal is a NEW transactionGroupId");
    assert.equal(sum(await entriesInGroup(holdGroup)), 0, "hold group sums to zero");
    assert.equal(sum(await entriesInGroup(reversalGroup)), 0, "reversal group sums to zero");
    assert.equal(sum(all), 0, "grand sum of request + reversal is zero");
    assert.equal((reversalPlayer.metadata as { reversalOf?: string }).reversalOf, holdGroup, "reversal links to the original hold group");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "1000.00", "wallet restored to starting balance");

    // WD-3: redelivered failure callback must reverse ONCE (no double credit)
    await svc.processB2CCallback({
      Result: { ConversationID: conversationId, ResultCode: 1, ResultDesc: "Insufficient B2C float" },
    } as Parameters<WithdrawalService["processB2CCallback"]>[0]);
    const afterRedeliver = await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.WITHDRAWAL_REVERSAL } });
    assert.equal(afterRedeliver, 2, "still exactly one reversal pair after redelivered callback");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "1000.00", "wallet not credited twice");
  });

  await t.test("WD-4: same hold idempotency key does not double-debit", async () => {
    const { userId } = await makeUser("13", 1000);
    const key = `withdraw:hold:retry_${rand}`;
    const first = await walletService.postDoubleEntry({
      userId, amount: 200, type: LedgerEntryType.WITHDRAWAL_HOLD,
      operatorAccountType: AccountType.OPERATOR_BANK_CLEARING, idempotencyKey: key, direction: "DEBIT",
    });
    assert.equal((await walletService.getBalance(userId)).availableAmount, "800.00", "debited once");
    const second = await walletService.postDoubleEntry({
      userId, amount: 200, type: LedgerEntryType.WITHDRAWAL_HOLD,
      operatorAccountType: AccountType.OPERATOR_BANK_CLEARING, idempotencyKey: key, direction: "DEBIT",
    });
    assert.equal(second.playerEntry.id, first.playerEntry.id, "retry returns the same entry");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "800.00", "not double-debited");
  });

  await t.test("WD-5: B2C success does not double-post; balance stays debited", async () => {
    const { userId, phone } = await makeUser("14", 1000);
    const conversationId = `ws_wd5_${rand}`;
    const svc = new WithdrawalService({ b2cClient: makeMockB2C(conversationId), redis: null, queue: null });

    await svc.requestWithdrawal(userId, 600, phone);
    const before = await prisma.ledgerEntry.count({ where: { userId } });

    await svc.processB2CCallback({
      Result: { ConversationID: conversationId, ResultCode: 0, ResultDesc: "Success" },
    } as Parameters<WithdrawalService["processB2CCallback"]>[0]);

    const after = await prisma.ledgerEntry.count({ where: { userId } });
    assert.equal(after, before, "success posts NO new ledger entries");
    assert.equal(await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.WITHDRAWAL_REVERSAL } }), 0, "no reversal on success");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "400.00", "balance stays debited on success");
  });
});
