/**
 * Registration-bonus ACTIVATION on KYC_VERIFIED — ADR-0006 Phase B-impl-3 (real Postgres).
 *
 * B-impl-2 creates a PENDING BonusGrant at registration (no money). B-impl-2.5
 * makes admin VERIFY emit KYC_VERIFIED. This wires the consumer: on KYC_VERIFIED
 * the platform bonus worker calls BonusService.activateRegistrationGrant, which
 * flips PENDING → ACTIVE, credits the snapshotted amount into the segregated,
 * non-withdrawable BONUS bucket (player +bonus / OPERATOR_PROMO −bonus, Σ=0), and
 * starts the expiry clock (expiresAt = activatedAt + snapshotted expiryDays, D5).
 *
 *   BA-1 activation → grant ACTIVE; balanced BONUS-kind pair posted (player +bonus
 *        in Wallet.bonusAmount / OPERATOR_PROMO −bonus, Σ=0, both tagged
 *        balanceKind BONUS + bonusGrantId); activatedAt + expiresAt set from the
 *        SNAPSHOTTED expiryDays; availableAmount (cash) UNCHANGED.
 *   BA-2 idempotency → a redelivered KYC_VERIFIED credits ONCE and activates ONCE
 *        (no double bonus): the CAS on status = PENDING no-ops the second delivery.
 *   BA-3 no-op guard → KYC_VERIFIED for a user with NO PENDING grant (never granted)
 *        → clean no-op: no credit, no error, bonus bucket untouched.
 *   BA-4 non-withdrawable → after activation the bonus sits in bonusAmount, so even
 *        a VERIFIED user cannot withdraw it (withdrawal draws availableAmount only) —
 *        the segregated-balance guarantee, proven end-to-end.
 *
 * The queue is null under NODE_ENV=test, so activation logic is exercised directly
 * against Postgres (the T-03 precedent); the worker is thin plumbing over it.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BonusService } from "../services/bonus.service.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { config } from "../config.js";
import type { DarajaB2CClient } from "../lib/daraja-b2c.client.js";
import { prisma, AccountType, LedgerEntryType, BalanceKind, BonusStatus, VerificationStatus } from "@repo/db";
import { InsufficientFundsError } from "@repo/shared";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

test("Registration-bonus activation on KYC_VERIFIED (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const bonusService = new BonusService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];
  const bonusAmount = config.registrationBonusAmount;

  async function makeUser(seq: string): Promise<string> {
    const reg = await authService.register({
      dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Bonus123!",
      email: `activate_${seq}_${rand}@sportsbook.example`,
      firstName: "A",
      lastName: seq,
    });
    userIds.push(reg.user.id);
    return reg.user.id;
  }

  async function makeUserWithPendingGrant(seq: string): Promise<string> {
    const userId = await makeUser(seq);
    const { grant } = await bonusService.createRegistrationGrant({ userId });
    assert.equal(grant.status, BonusStatus.PENDING, "precondition: PENDING grant exists");
    return userId;
  }

  t.before(async () => {
    const promo = await prisma.account.findUnique({ where: { type: AccountType.OPERATOR_PROMO } });
    assert.ok(promo, "OPERATOR_PROMO account must be seeded by migration");
  });

  t.after(async () => {
    try {
      for (const uid of userIds) {
        await prisma.bonusGrant.deleteMany({ where: { userId: uid } });
        await prisma.paymentTransaction.deleteMany({ where: { userId: uid } });
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    } catch (err) {
      console.error("[bonus-activation cleanup]", err);
    }
  });

  await t.test("BA-1: activation → ACTIVE + balanced BONUS pair into bonusAmount, cash unchanged, expiry set", async () => {
    const userId = await makeUserWithPendingGrant("41");

    // Seed some cash so "availableAmount UNCHANGED" is a meaningful assertion.
    await walletService.credit({
      userId, amount: 500, type: "DEPOSIT", idempotencyKey: `act_dep_${userId}`, reference: "SEED_CASH",
    });

    const res = await bonusService.activateRegistrationGrant({ userId });
    assert.equal(res.activated, true, "activation reports success");

    // Grant lifecycle + expiry clock.
    const grant = await prisma.bonusGrant.findFirstOrThrow({ where: { userId } });
    assert.equal(grant.status, BonusStatus.ACTIVE, "grant flipped PENDING → ACTIVE");
    assert.ok(grant.activatedAt, "activatedAt set");
    assert.ok(grant.expiresAt, "expiresAt set");
    assert.equal(
      grant.expiresAt!.getTime() - grant.activatedAt!.getTime(),
      grant.expiryDays * MS_PER_DAY,
      "expiresAt = activatedAt + SNAPSHOTTED expiryDays (D5 — clock starts at activation)"
    );

    // Balanced BONUS-kind pair, Σ=0, tagged to the grant.
    const group = await prisma.ledgerEntry.findMany({ where: { bonusGrantId: grant.id } });
    assert.equal(group.length, 2, "activation posts exactly two entries");
    assert.equal(sum(group), 0, "the pair sums to zero");
    const playerSide = group.find((e) => e.walletId !== null)!;
    const operatorSide = group.find((e) => e.accountId !== null)!;
    assert.equal(Number(playerSide.amount), bonusAmount, "player side +bonus");
    assert.equal(Number(operatorSide.amount), -bonusAmount, "operator side −bonus");
    assert.equal(playerSide.type, LedgerEntryType.BONUS_CREDIT, "player entry is BONUS_CREDIT");
    assert.equal(playerSide.balanceKind, BalanceKind.BONUS, "player entry is BONUS-kind");
    assert.equal(operatorSide.balanceKind, BalanceKind.BONUS, "operator entry tagged BONUS-kind too");
    const promo = await prisma.account.findUniqueOrThrow({ where: { id: operatorSide.accountId! } });
    assert.equal(promo.type, AccountType.OPERATOR_PROMO, "counter-account is OPERATOR_PROMO");

    // Money landed in the BONUS bucket; cash bucket untouched.
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount, "bonus credited to Wallet.bonusAmount");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "500.00", "cash (availableAmount) UNCHANGED");
  });

  await t.test("BA-2: a redelivered KYC_VERIFIED credits ONCE and activates ONCE", async () => {
    const userId = await makeUserWithPendingGrant("42");

    const first = await bonusService.activateRegistrationGrant({ userId });
    assert.equal(first.activated, true, "first delivery activates");
    const grant = await prisma.bonusGrant.findFirstOrThrow({ where: { userId } });
    const activatedAtBefore = grant.activatedAt!.getTime();

    const second = await bonusService.activateRegistrationGrant({ userId });
    assert.equal(second.activated, false, "redelivery is a no-op (already ACTIVE)");

    const grantAfter = await prisma.bonusGrant.findFirstOrThrow({ where: { userId } });
    assert.equal(grantAfter.status, BonusStatus.ACTIVE, "still ACTIVE");
    assert.equal(grantAfter.activatedAt!.getTime(), activatedAtBefore, "activatedAt not overwritten by redelivery");

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount, "bonus credited exactly once (no double)");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BONUS_CREDIT, walletId: { not: null } } }),
      1,
      "exactly one player-side bonus credit after the redelivery"
    );
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BONUS_CREDIT, accountId: { not: null } } }),
      1,
      "exactly one operator-side bonus entry after the redelivery"
    );
  });

  await t.test("BA-3: KYC_VERIFIED for a user with NO PENDING grant → clean no-op", async () => {
    const userId = await makeUser("43"); // registered, but never granted a bonus

    const res = await bonusService.activateRegistrationGrant({ userId });
    assert.equal(res.activated, false, "no grant → activated=false, no error thrown");

    assert.equal(await prisma.bonusGrant.count({ where: { userId } }), 0, "still no grant");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BONUS_CREDIT } }),
      0,
      "no bonus credit posted"
    );
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), 0, "bonus bucket untouched");
  });

  await t.test("BA-4: activated bonus is NON-withdrawable (withdrawal draws cash only)", async () => {
    const userId = await makeUserWithPendingGrant("44");
    await bonusService.activateRegistrationGrant({ userId });

    // The user is KYC-verified (so the KYC gate passes) but holds ZERO cash — only
    // the bonus bucket is funded. A withdrawal of the bonus amount must fail on
    // insufficient CASH, proving the bonus can never be withdrawn.
    await prisma.user.update({ where: { id: userId }, data: { verificationStatus: VerificationStatus.VERIFIED } });

    const withdrawalService = new WithdrawalService({
      b2cClient: { paymentRequest: async () => `ws_act_${rand}` } as unknown as DarajaB2CClient,
      redis: null,
      queue: null,
      b2cResultUrl: "https://test.sportsbook.example/b2c-result",
      b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
    });

    await assert.rejects(
      () => withdrawalService.requestWithdrawal(userId, bonusAmount, `0744${rand}`.slice(0, 13)),
      (err: unknown) => err instanceof InsufficientFundsError,
      "bonus balance is not withdrawable — cash bucket is empty"
    );

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount, "bonus bucket intact after the blocked withdrawal");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "0.00", "cash still zero");
  });
});
