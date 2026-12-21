/**
 * Double-entry ledger FOUNDATION — ADR-0003 Phase A (real Postgres).
 *
 * Additive schema only: operator Account model + seed, nullable accountId /
 * transactionGroupId on LedgerEntry, and the {walletId XOR accountId} CHECK
 * constraint. NO posting-behaviour change in this phase.
 *
 *   DE-1 operator accounts seeded (one per AccountType, deterministic ids)
 *   DE-2 player-side entry (walletId set, accountId null) — allowed (today's shape)
 *   DE-3 operator-side entry (accountId set, walletId null) — now allowed
 *   DE-4 BOTH walletId + accountId set → REJECTED by the XOR constraint
 *   DE-5 NEITHER set → REJECTED by the XOR constraint
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { prisma, AccountType, LedgerEntryType, LedgerEntryStatus, Prisma } from "@repo/db";
import { AuthService } from "../services/auth.service.js";

test("Double-entry ledger foundation (real Postgres)", async (t) => {
  const authService = new AuthService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  let userId = "";
  let walletId = "";
  let operatorAccountId = "";

  t.after(async () => {
    try {
      if (userId) {
        await prisma.ledgerEntry.deleteMany({ where: { userId } });
        await prisma.userSession.deleteMany({ where: { userId } });
        await prisma.userProfile.deleteMany({ where: { userId } });
        await prisma.wallet.deleteMany({ where: { userId } });
        await prisma.user.deleteMany({ where: { id: userId } });
      }
      // Seeded Account rows are global infra — left in place.
    } catch (err) {
      console.error("[de cleanup]", err);
    }
  });

  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone: `0788${rand}`, password: "Ledger123!", email: `ledger_${rand}@sportsbook.example`, firstName: "Led", lastName: "Ger",
  });
  userId = reg.user.id;
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
  walletId = wallet.id;

  const base = (idempotencyKey: string) => ({
    userId,
    type: LedgerEntryType.ADJUSTMENT_CREDIT,
    status: LedgerEntryStatus.POSTED,
    amount: new Prisma.Decimal(0),
    balanceBefore: new Prisma.Decimal(0),
    balanceAfter: new Prisma.Decimal(0),
    idempotencyKey,
  });

  await t.test("DE-1: operator accounts seeded (one per type)", async () => {
    const accounts = await prisma.account.findMany({ orderBy: { type: "asc" } });
    const byType = new Map(accounts.map((a) => [a.type, a]));
    assert.ok(byType.get(AccountType.OPERATOR_PNL), "OPERATOR_PNL seeded");
    assert.ok(byType.get(AccountType.OPERATOR_TAX), "OPERATOR_TAX seeded");
    assert.ok(byType.get(AccountType.OPERATOR_BANK_CLEARING), "OPERATOR_BANK_CLEARING seeded");
    assert.equal(byType.get(AccountType.OPERATOR_PNL)!.id, "acct_operator_pnl", "deterministic id");
    operatorAccountId = byType.get(AccountType.OPERATOR_PNL)!.id;
  });

  await t.test("DE-2: player-side entry (walletId set, accountId null) is allowed", async () => {
    const e = await prisma.ledgerEntry.create({
      data: { ...base(`de_wallet_${rand}`), walletId, accountId: null },
    });
    assert.equal(e.walletId, walletId);
    assert.equal(e.accountId, null);
  });

  await t.test("DE-3: operator-side entry (accountId set, walletId null) is allowed", async () => {
    const e = await prisma.ledgerEntry.create({
      data: { ...base(`de_account_${rand}`), walletId: null, accountId: operatorAccountId, transactionGroupId: `grp_${rand}` },
    });
    assert.equal(e.walletId, null);
    assert.equal(e.accountId, operatorAccountId);
    assert.equal(e.transactionGroupId, `grp_${rand}`);
  });

  await t.test("DE-4: BOTH walletId and accountId set → rejected by XOR constraint", async () => {
    await assert.rejects(
      () => prisma.ledgerEntry.create({ data: { ...base(`de_both_${rand}`), walletId, accountId: operatorAccountId } }),
      /ledger_entry_wallet_xor_account|constraint|check/i
    );
  });

  await t.test("DE-5: NEITHER walletId nor accountId set → rejected by XOR constraint", async () => {
    await assert.rejects(
      () => prisma.ledgerEntry.create({ data: { ...base(`de_neither_${rand}`), walletId: null, accountId: null } }),
      /ledger_entry_wallet_xor_account|constraint|check/i
    );
  });
});
