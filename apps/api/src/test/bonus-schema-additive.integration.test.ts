/**
 * Bonus schema foundation — ADR-0006 Phase B-impl-1 (real Postgres).
 *
 * SCHEMA ONLY: this PR lands the segregated-balance + BonusGrant state-machine
 * schema additively and wires NO behaviour (no register hook, no activation, no
 * placement/withdrawal/settlement change — those are B-impl-2+). These tests
 * prove exactly that: the new columns default so every existing flow is
 * unaffected, and the new entities are usable + carry their invariants.
 *
 *   BI-1 additive defaults → a normal (cash) double-entry posted through the
 *        EXISTING postDoubleEntry path tags every player row balanceKind=CASH,
 *        leaves bonusGrantId null, keeps Σ=0, and the wallet's new bonusAmount
 *        sub-balance defaults to 0 — i.e. no behaviour change.
 *   BI-2 BonusGrant lifecycle entity → a PENDING grant persists with NO money
 *        moved, defaults (status=PENDING, wageringProgress=0), snapshotted policy
 *        preserved, and the one-grant-per-(user,campaign) @@unique is enforced.
 *   BI-3 BonusWageringContribution audit → an accrual row links grant→bet→amount
 *        and the idempotent-per-bet @@unique is enforced.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { prisma, AccountType, LedgerEntryType, BonusStatus, BalanceKind } from "@repo/db";

function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

test("Bonus schema foundation is additive + un-wired (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];

  async function makeUser(seq: string): Promise<string> {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Bonus123!",
      email: `bschema_${seq}_${rand}@sportsbook.example`,
      firstName: "S",
      lastName: seq,
    });
    userIds.push(reg.user.id);
    return reg.user.id;
  }

  t.after(async () => {
    try {
      for (const uid of userIds) {
        await prisma.bonusWageringContribution.deleteMany({ where: { bonusGrant: { userId: uid } } });
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.betSlip.deleteMany({ where: { userId: uid } });
        await prisma.bonusGrant.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    } catch (err) {
      console.error("[bonus-schema cleanup]", err);
    }
  });

  await t.test("BI-1: an existing cash double-entry defaults balanceKind=CASH, wallet.bonusAmount=0, Σ=0 intact", async () => {
    const userId = await makeUser("41");

    // Post through the UNCHANGED primitive — no caller here sets balanceKind or
    // bonusGrantId, so the additive column defaults must cover the row.
    const { transactionGroupId } = await walletService.postDoubleEntry({
      userId,
      amount: 500,
      type: LedgerEntryType.DEPOSIT,
      operatorAccountType: AccountType.OPERATOR_BANK_CLEARING,
      idempotencyKey: `schema-cash:${userId}`,
      direction: "CREDIT",
      reference: "additive-defaults probe",
    });

    const group = await prisma.ledgerEntry.findMany({ where: { transactionGroupId } });
    assert.equal(group.length, 2, "double-entry still posts exactly two rows");
    assert.equal(sum(group), 0, "Σ=0 conservation unchanged by the new columns");

    // Every row reads the CASH default; the bonus FK stays null (nothing wired it).
    for (const e of group) {
      assert.equal(e.balanceKind, BalanceKind.CASH, "new balanceKind column defaults to CASH");
      assert.equal(e.bonusGrantId, null, "bonusGrantId is null on an ordinary posting");
    }

    // The new segregated bonus sub-balance defaults to 0; cash lands where it always did.
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(wallet.bonusAmount.toString(), "0", "wallet.bonusAmount defaults to 0");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "500.00", "cash still credits availableAmount");
  });

  await t.test("BI-2: a PENDING BonusGrant persists (no money), defaults hold, one-per-(user,campaign) is enforced", async () => {
    const userId = await makeUser("42");

    const grant = await prisma.bonusGrant.create({
      data: {
        userId,
        campaignKey: "REGISTRATION_2026",
        amount: "300.00",
        wageringMultiplier: "5",
        minOdds: "1.50",
        expiryDays: 30,
        wageringRequired: "1500.00",
      },
    });

    assert.equal(grant.status, BonusStatus.PENDING, "grant defaults to PENDING");
    assert.equal(grant.wageringProgress.toString(), "0", "wageringProgress defaults to 0");
    assert.equal(grant.activatedAt, null, "not activated — no money has moved");
    // Snapshotted policy is preserved verbatim (immutable per grant).
    assert.equal(grant.wageringMultiplier.toString(), "5", "multiplier snapshot preserved");
    assert.equal(grant.minOdds.toString(), "1.5", "minOdds snapshot preserved");
    assert.equal(grant.expiryDays, 30, "expiryDays snapshot preserved");

    // Creating the PENDING grant moved NO money: no ledger rows for this user.
    assert.equal(await prisma.ledgerEntry.count({ where: { userId } }), 0, "PENDING grant posts no ledger entry");

    // Idempotency: the @@unique([userId, campaignKey]) refuses a second grant.
    await assert.rejects(
      prisma.bonusGrant.create({
        data: {
          userId,
          campaignKey: "REGISTRATION_2026",
          amount: "300.00",
          wageringMultiplier: "5",
          minOdds: "1.50",
          expiryDays: 30,
          wageringRequired: "1500.00",
        },
      }),
      "second grant for the same (user, campaignKey) is rejected by the unique constraint"
    );
  });

  await t.test("BI-3: a BonusWageringContribution records an auditable accrual, idempotent per bet", async () => {
    const userId = await makeUser("43");
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });

    const grant = await prisma.bonusGrant.create({
      data: {
        userId,
        campaignKey: "REGISTRATION_2026",
        amount: "300.00",
        wageringMultiplier: "5",
        minOdds: "1.50",
        expiryDays: 30,
        wageringRequired: "1500.00",
      },
    });

    const betSlip = await prisma.betSlip.create({
      data: {
        userId,
        walletId: wallet.id,
        stakeAmount: "100.00",
        potentialPayout: "200.00",
        totalOdds: "2.0000",
        idempotencyKey: `schema-slip:${userId}`,
      },
    });
    // The bonus-funding columns default to unfunded until placement sets them (B-impl-4/5).
    assert.equal(betSlip.bonusFundedStake.toString(), "0", "bonusFundedStake defaults to 0");
    assert.equal(betSlip.bonusGrantId, null, "bonusGrantId is null until a bonus bet is placed");

    const contribution = await prisma.bonusWageringContribution.create({
      data: {
        bonusGrantId: grant.id,
        betSlipId: betSlip.id,
        bonusFundedStake: "100.00",
        counted: "100.00",
        oddsBasis: "2.0000",
        settledAt: new Date(),
      },
    });
    assert.equal(contribution.bonusGrantId, grant.id, "contribution links to its grant");
    assert.equal(contribution.betSlipId, betSlip.id, "contribution links to the settled bet");

    // Idempotent accrual: @@unique([bonusGrantId, betSlipId]) refuses a duplicate.
    await assert.rejects(
      prisma.bonusWageringContribution.create({
        data: {
          bonusGrantId: grant.id,
          betSlipId: betSlip.id,
          bonusFundedStake: "100.00",
          counted: "100.00",
          oddsBasis: "2.0000",
          settledAt: new Date(),
        },
      }),
      "a second contribution for the same (grant, bet) is rejected by the unique constraint"
    );
  });
});
