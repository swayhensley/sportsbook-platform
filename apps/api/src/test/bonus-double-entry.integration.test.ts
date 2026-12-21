/**
 * Registration-bonus credit double-entry — ADR-0005 Phase A (real Postgres).
 *
 * A bonus grant posts a balanced pair through the existing postDoubleEntry
 * primitive:
 *   bonus → player +bonus (BONUS_CREDIT) / OPERATOR_PROMO −bonus   (one
 *           transactionGroupId, Σ=0)
 *
 *   BN-1 grant → paired posting sums to zero (player +bonus, operator −bonus),
 *        one transactionGroupId, counter-account is OPERATOR_PROMO, wallet += bonus
 *   BN-2 idempotency → re-invoking on the same bonus key credits exactly once
 *        (no second player entry, no double balance, one operator entry)
 *   BN-3 validation → a non-positive bonus is refused with NO ledger entry
 *   BN-4 atomicity → if the enclosing tx aborts after the grant, the pair rolls
 *        back (no orphan credit, wallet restored) — real Postgres transaction
 *
 * Phase A only: the primitive is callable + tested but NOT wired into register.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BonusService } from "../services/bonus.service.js";
import { prisma, AccountType, LedgerEntryType } from "@repo/db";
import { ValidationError } from "@repo/shared";

function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

test("Registration-bonus credit double-entry (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const bonusService = new BonusService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];

  async function makeUser(seq: string): Promise<string> {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Bonus123!",
      email: `bonus_${seq}_${rand}@sportsbook.example`,
      firstName: "B",
      lastName: seq,
    });
    userIds.push(reg.user.id);
    return reg.user.id;
  }

  t.before(async () => {
    // The OPERATOR_PROMO singleton is seeded by migration; the grant depends on it.
    const promo = await prisma.account.findUnique({ where: { type: AccountType.OPERATOR_PROMO } });
    assert.ok(promo, "OPERATOR_PROMO account must be seeded by migration");
  });

  t.after(async () => {
    try {
      for (const uid of userIds) {
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    } catch (err) {
      console.error("[bonus cleanup]", err);
    }
  });

  await t.test("BN-1: grant posts a balanced pair (player +bonus / OPERATOR_PROMO −bonus), wallet credited", async () => {
    const userId = await makeUser("31");
    const { transactionGroupId, playerEntry, operatorEntry } = await bonusService.creditBonus({
      userId,
      amount: 250,
      bonusKey: `regbonus:${userId}`,
      reference: "Registration bonus",
    });

    const group = await prisma.ledgerEntry.findMany({ where: { transactionGroupId } });
    assert.equal(group.length, 2, "bonus posts exactly two entries");
    assert.equal(sum(group), 0, "bonus pair sums to zero");

    const playerSide = group.find((e) => e.walletId !== null)!;
    const operatorSide = group.find((e) => e.accountId !== null)!;
    assert.equal(Number(playerSide.amount), 250, "player side +bonus");
    assert.equal(Number(operatorSide.amount), -250, "operator side −bonus");
    assert.equal(playerSide.type, LedgerEntryType.BONUS_CREDIT, "player entry is BONUS_CREDIT");
    assert.equal(operatorSide.type, LedgerEntryType.BONUS_CREDIT, "operator entry is BONUS_CREDIT");
    assert.equal(playerEntry.id, playerSide.id, "returned playerEntry matches the wallet-side row");
    assert.equal(operatorEntry.id, operatorSide.id, "returned operatorEntry matches the account-side row");

    const acct = await prisma.account.findUniqueOrThrow({ where: { id: operatorSide.accountId! } });
    assert.equal(acct.type, AccountType.OPERATOR_PROMO, "counter-account is OPERATOR_PROMO");

    assert.equal((await walletService.getBalance(userId)).availableAmount, "250.00", "wallet credited by bonus");
  });

  await t.test("BN-2: re-invoking on the same bonus key credits exactly once", async () => {
    const userId = await makeUser("32");
    const key = `regbonus:${userId}`;

    const first = await bonusService.creditBonus({ userId, amount: 100, bonusKey: key });
    assert.equal((await walletService.getBalance(userId)).availableAmount, "100.00", "credited once");

    const second = await bonusService.creditBonus({ userId, amount: 100, bonusKey: key });
    assert.equal(second.playerEntry.id, first.playerEntry.id, "retry returns the same player entry");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "100.00", "not double-credited");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BONUS_CREDIT, walletId: { not: null } } }),
      1,
      "exactly one player-side bonus credit after the retry"
    );
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BONUS_CREDIT, accountId: { not: null } } }),
      1,
      "exactly one operator-side bonus entry after the retry"
    );
  });

  await t.test("BN-3: a non-positive bonus is refused with NO ledger entry", async () => {
    const userId = await makeUser("33");
    await assert.rejects(
      bonusService.creditBonus({ userId, amount: 0, bonusKey: `regbonus:${userId}` }),
      (err: unknown) => err instanceof ValidationError,
      "a zero/negative bonus must be rejected with ValidationError"
    );
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BONUS_CREDIT } }),
      0,
      "no bonus ledger entry (player or operator) on a refused grant"
    );
    assert.equal((await walletService.getBalance(userId)).availableAmount, "0.00", "wallet unchanged on refusal");
  });

  await t.test("BN-4: if the enclosing tx aborts after the grant, the pair rolls back (no orphan credit)", async () => {
    const userId = await makeUser("34");
    const key = `regbonus:${userId}`;
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        await bonusService.creditBonus({ userId, amount: 100, bonusKey: key }, tx);
        // Simulate a downstream failure in the same transaction.
        throw new Error("simulated post-grant failure");
      }),
      /simulated post-grant failure/
    );

    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BONUS_CREDIT } }),
      0,
      "no orphan credit — both sides rolled back with the aborted transaction"
    );
    assert.equal((await walletService.getBalance(userId)).availableAmount, "0.00", "wallet restored after rollback");
  });
});
