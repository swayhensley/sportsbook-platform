/**
 * CLEARED conversion (bonus → cash) — ADR-0006 Phase B-impl-6 (real Postgres, zero mocks).
 *
 * B-impl-5 accrues wagering progress on settled bonus-funded bets. This wires the
 * terminal step: once wageringProgress ≥ wageringRequired, the grant clears
 * WAGERING → CLEARED and its ENTIRE bonus bucket (grant remainder + bonus-funded
 * winnings) converts to withdrawable cash — a player-internal balanced pair
 * (player −B BONUS / player +B CASH, Σ=0, D9) — all inside the settlement tx that
 * crossed the line.
 *
 * Winnings routing (the B-impl-5 leftover, per §5.3): a bonus-funded bet's winnings
 * are booked into the BONUS bucket while the grant is live (ACTIVE/WAGERING), so they
 * inherit non-withdrawability and clear together; once the grant is already CLEARED a
 * late straggler's winnings go to CASH (never stranded in a dead bonus bucket).
 *
 *   CL-1 accrual crossing the requirement → grant CLEARED (clearedAt set), whole bonus
 *        bucket (remainder + winnings) → availableAmount (Σ=0 pair, tagged), bonusAmount 0.
 *   CL-2 the converted cash IS withdrawable — post-clear withdrawal succeeds where the
 *        same amount was refused pre-clear (bonus is structurally un-withdrawable).
 *   CL-3 exactly-once — re-settling the crossing bet is SKIPPED; no double-convert.
 *   CL-4 post-clear placement is CASH-funded (getFundingGrant excludes CLEARED); the
 *        min-odds gate does NOT apply to a post-clear cash bet.
 *   CL-5 late-settling in-flight bonus bet after clearing → no re-accrual/double-convert;
 *        its winnings route to CASH (grant already CLEARED), contribution still recorded.
 *   CL-6 progress < required → nothing clears (WAGERING persists; winnings stay in BONUS).
 *   CL-7 all-in LOSS that crosses the requirement → grant still CLEARS, empty bucket →
 *        no vacuous zero-value conversion posting.
 *   CL-8 late in-flight bonus bet VOIDED after clearing → refund routes to CASH (grant
 *        terminal), bonusAmount stays 0, no re-accrual, clearedAt unchanged.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { BonusService } from "../services/bonus.service.js";
import { BetService } from "../services/bet.service.js";
import { SettlementService } from "../services/settlement.service.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { calculateKenyaTax } from "../services/bet.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { config } from "../config.js";
import {
  prisma,
  BalanceKind,
  BonusStatus,
  LedgerEntryType,
  EventStatus,
  MarketStatus,
  SelectionStatus,
  VerificationStatus,
} from "@repo/db";
import { InsufficientFundsError } from "@repo/shared";
import type { DarajaB2CClient } from "../lib/daraja-b2c.client.js";

function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

test("Bonus CLEARED conversion — bonus → cash (real Postgres)", async (t) => {
  const authService = new AuthService();
  const bonusService = new BonusService();
  const betService = new BetService({ redis: null, queue: null });
  const settlementService = new SettlementService({ redis: null, queue: null });
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const bonusAmount = config.registrationBonusAmount; // 300

  const userIds: string[] = [];
  const eventIds: string[] = [];
  const sportIds: string[] = [];
  const competitionIds: string[] = [];

  // Seed a fresh event + 2-way market (home + away); returns the compiled HOME odds.
  // A real multi-outcome market is required — the compiler normalises implied
  // probabilities, so a single-selection market collapses to ~certainty (≈1.01).
  async function seedSelection(
    seq: string,
    homeOdds: number,
    awayOdds: number
  ): Promise<{ eventId: string; selectionId: string; acceptedOdds: string }> {
    const sport = await prisma.sport.create({
      data: { externalId: `cl_sport_${seq}_${rand}`, name: "CL Soccer", slug: `cl-soccer-${seq}-${rand}` },
    });
    sportIds.push(sport.id);
    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `cl_comp_${seq}_${rand}`, name: "CL League" },
    });
    competitionIds.push(comp.id);
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `cl_event_${seq}_${rand}`,
        name: "Home FC vs Away FC",
        homeName: "Home FC",
        awayName: "Away FC",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: EventStatus.SCHEDULED,
      },
    });
    eventIds.push(event.id);
    const market = await prisma.market.create({
      data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", status: MarketStatus.OPEN },
    });
    const home = await prisma.selection.create({
      data: { marketId: market.id, providerSelectionId: "home", name: "Home FC", status: SelectionStatus.ACTIVE, currentOdds: homeOdds },
    });
    const away = await prisma.selection.create({
      data: { marketId: market.id, providerSelectionId: "away", name: "Away FC", status: SelectionStatus.ACTIVE, currentOdds: awayOdds },
    });
    await prisma.oddsSnapshot.createMany({
      data: [
        { selectionId: home.id, odds: homeOdds, source: "pinnacle" },
        { selectionId: away.id, odds: awayOdds, source: "pinnacle" },
      ],
    });
    await compilerService.compileEventOdds(event.id);
    const acceptedOdds = (await oddsQueryService.getSelectionOdds(home.id))?.compiledOdds ?? String(homeOdds);
    return { eventId: event.id, selectionId: home.id, acceptedOdds };
  }

  // Register (age-gated adult) + create + activate a registration grant (bonusAmount
  // funded into the BONUS bucket). Optionally KYC-verify for the withdrawal path.
  async function makeActiveBonusUser(seq: string, verified = false): Promise<{ userId: string; grantId: string }> {
    const reg = await authService.register({
      dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Clear123!",
      email: `clear_${seq}_${rand}@sportsbook.example`,
      firstName: "C",
      lastName: seq,
    });
    userIds.push(reg.user.id);
    if (verified) {
      await prisma.user.update({ where: { id: reg.user.id }, data: { verificationStatus: VerificationStatus.VERIFIED } });
    }
    await bonusService.createRegistrationGrant({ userId: reg.user.id });
    const act = await bonusService.activateRegistrationGrant({ userId: reg.user.id });
    assert.equal(act.activated, true, "precondition: grant ACTIVE, bonusAmount funded");
    const grant = await prisma.bonusGrant.findFirstOrThrow({ where: { userId: reg.user.id } });
    return { userId: reg.user.id, grantId: grant.id };
  }

  // Lower the (5×300=1500) snapshotted requirement so a small bet can cross it.
  async function setRequirement(grantId: string, required: number): Promise<void> {
    await prisma.bonusGrant.update({ where: { id: grantId }, data: { wageringRequired: required } });
  }

  // Place a qualifying (odds ≥ min) bonus-funded SINGLE bet on a fresh 2-way market.
  async function placeBonusBet(
    userId: string,
    seq: string,
    stake: number,
    homeOdds = 2.5,
    awayOdds = 2.5
  ): Promise<{ betSlipId: string; eventId: string; selectionId: string; compiledOdds: number }> {
    const { eventId, selectionId, acceptedOdds } = await seedSelection(seq, homeOdds, awayOdds);
    const slip = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: stake.toFixed(2),
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: `cl_bet_${seq}_${rand}`,
    });
    return { betSlipId: slip.betSlipId, eventId, selectionId, compiledOdds: Number(acceptedOdds) };
  }

  t.after(async () => {
    try {
      await prisma.bonusWageringContribution.deleteMany({ where: { bonusGrant: { userId: { in: userIds } } } });
      await prisma.betLeg.deleteMany({ where: { betSlip: { userId: { in: userIds } } } });
      await prisma.betSlip.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.bonusGrant.deleteMany({ where: { userId: { in: userIds } } });
      for (const uid of userIds) {
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.paymentTransaction.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
      for (const eid of eventIds) {
        await prisma.oddsSnapshot.deleteMany({ where: { selection: { market: { eventId: eid } } } });
        await prisma.selection.deleteMany({ where: { market: { eventId: eid } } });
        await prisma.market.deleteMany({ where: { eventId: eid } });
        await prisma.sportEvent.deleteMany({ where: { id: eid } });
      }
      await prisma.competition.deleteMany({ where: { id: { in: competitionIds } } });
      await prisma.sport.deleteMany({ where: { id: { in: sportIds } } });
    } catch (err) {
      console.error("[bonus-cleared-conversion cleanup]", err);
    }
  });

  await t.test("CL-1: crossing the requirement CLEARS the grant and converts the whole bonus bucket to cash", async () => {
    const { userId, grantId } = await makeActiveBonusUser("61");
    await setRequirement(grantId, 100); // 100 stake crosses in one WON bet
    const { eventId, selectionId, compiledOdds } = await placeBonusBet(userId, "61", 100);

    // Winnings of the WON bet (routed to BONUS while live) then convert together with
    // the 200 remainder. netPayout mirrors settlement's recalc (stake × compiled odds).
    const netPayout = calculateKenyaTax(100, compiledOdds).netPayout;
    const expectedCash = bonusAmount - 100 + netPayout; // 200 remainder + winnings

    const res = await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });
    assert.equal(res.results[0]!.outcome, "WON");

    const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(grant.status, BonusStatus.CLEARED, "grant WAGERING → CLEARED");
    assert.notEqual(grant.clearedAt, null, "clearedAt is set");
    assert.equal(Number(grant.wageringProgress), 100, "progress = accrued stake");

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), 0, "bonus bucket fully converted to 0");
    assert.equal(Number(wallet.availableAmount).toFixed(2), expectedCash.toFixed(2), "remainder + winnings now in withdrawable cash");

    // Conversion is a player-internal balanced pair (−BONUS / +CASH), Σ=0, tagged.
    const convert = await prisma.ledgerEntry.findMany({
      where: { bonusGrantId: grantId, idempotencyKey: { startsWith: `bonusgrant:clear:${grantId}` } },
    });
    assert.equal(convert.length, 2, "exactly two conversion legs");
    assert.equal(Number(sum(convert).toFixed(2)), 0, "conversion pair sums to zero");
    assert.ok(convert.every((e) => e.walletId !== null), "both legs are player-internal (WALLET)");
    const bonusLeg = convert.find((e) => e.balanceKind === BalanceKind.BONUS)!;
    const cashLeg = convert.find((e) => e.balanceKind === BalanceKind.CASH)!;
    assert.ok(Number(bonusLeg.amount) < 0, "BONUS leg debits the bucket");
    assert.equal(Number(cashLeg.amount).toFixed(2), expectedCash.toFixed(2), "CASH leg credits the whole bucket");
  });

  await t.test("CL-2: converted cash is withdrawable — post-clear withdrawal succeeds, pre-clear refused", async () => {
    const { userId, grantId } = await makeActiveBonusUser("62", /* verified */ true);
    await setRequirement(grantId, 100);
    const phone = (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).phone;

    const fakeB2C = { paymentRequest: async () => `cl2_conv_${rand}` } as unknown as DarajaB2CClient;
    const withdrawalService = new WithdrawalService({ redis: null, queue: null, b2cClient: fakeB2C });

    const { eventId, selectionId } = await placeBonusBet(userId, "62", 100);

    // PRE-CLEAR: the bonus (200) sits in bonusAmount, cash is 0 → a KES 150 withdrawal
    // is refused. Bonus is structurally un-withdrawable (withdrawal reads availableAmount).
    await assert.rejects(
      () => withdrawalService.requestWithdrawal(userId, 150, phone),
      (err: unknown) => err instanceof InsufficientFundsError,
      "pre-clear: bonus is not withdrawable"
    );

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });
    const cleared = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(cleared.status, BonusStatus.CLEARED, "grant cleared");
    const walletCleared = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.ok(Number(walletCleared.availableAmount) >= 150, "converted cash is now in the withdrawable bucket");

    // POST-CLEAR: the SAME KES 150 withdrawal now succeeds against the converted cash.
    const availBefore = Number(walletCleared.availableAmount);
    const out = await withdrawalService.requestWithdrawal(userId, 150, phone);
    assert.ok(out.withdrawalId, "post-clear: withdrawal accepted");
    const walletAfter = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(walletAfter.availableAmount).toFixed(2), (availBefore - 150).toFixed(2), "cash debited by the withdrawal");
    assert.equal(Number(walletAfter.bonusAmount), 0, "bonus bucket stays 0");
  });

  await t.test("CL-3: exactly-once — re-settling the crossing bet is SKIPPED, no double-convert", async () => {
    const { userId, grantId } = await makeActiveBonusUser("63");
    await setRequirement(grantId, 100);
    const { betSlipId, eventId, selectionId } = await placeBonusBet(userId, "63", 100);

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });
    const w1 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    const cash1 = Number(w1.availableAmount);
    const clearedAt1 = (await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } })).clearedAt;

    // Re-run settleBet directly — terminal bet is SKIPPED before accrual/clearing.
    const again = await settlementService.settleBet(betSlipId);
    assert.equal(again.outcome, "SKIPPED", "already-settled crossing bet is skipped");

    const grant2 = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    const w2 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(grant2.status, BonusStatus.CLEARED, "grant stays CLEARED");
    assert.deepEqual(grant2.clearedAt, clearedAt1, "clearedAt unchanged (not re-cleared)");
    assert.equal(Number(w2.availableAmount), cash1, "cash unchanged — no second conversion");
    assert.equal(Number(w2.bonusAmount), 0, "bonus bucket unchanged");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { bonusGrantId: grantId, type: LedgerEntryType.BONUS_DEBIT } }),
      1,
      "exactly one BONUS_DEBIT conversion leg total",
    );
  });

  await t.test("CL-4: post-clear placement is CASH-funded — getFundingGrant excludes CLEARED, min-odds not applied", async () => {
    const { userId, grantId } = await makeActiveBonusUser("64");
    await setRequirement(grantId, 100);
    const first = await placeBonusBet(userId, "64", 100);
    await settlementService.settleEvent({ eventId: first.eventId, selections: [{ selectionId: first.selectionId, outcome: "WON" }] });
    assert.equal((await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } })).status, BonusStatus.CLEARED);

    // Belt & braces: a CLEARED grant is NOT a funding grant.
    assert.equal(await bonusService.getFundingGrant(userId), null, "getFundingGrant excludes CLEARED");

    // Post-clear, a BELOW-min-odds bet is accepted (cash bets are never odds-gated) and
    // is CASH-funded (bonusAmount is 0 → placement skips the bonus branch entirely).
    const w0 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    const cash0 = Number(w0.availableAmount);
    assert.ok(cash0 >= 50, "converted cash available to stake");
    const low = await seedSelection("64b", 1.2, 8.0); // compiled home ≈ below the 1.50 floor
    assert.ok(Number(low.acceptedOdds) < config.bonusMinOdds, "test setup: below the floor");
    const cashBet = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "50.00",
      selections: [{ selectionId: low.selectionId, acceptedOdds: low.acceptedOdds }],
      idempotencyKey: `cl_cashbet_64_${rand}`,
    });

    const slip = await prisma.betSlip.findUniqueOrThrow({ where: { id: cashBet.betSlipId } });
    assert.equal(slip.bonusGrantId, null, "post-clear bet is CASH-funded (no grant tag)");
    assert.equal(Number(slip.bonusFundedStake), 0, "no bonus-funded stake");
    const debit = await prisma.ledgerEntry.findFirstOrThrow({
      where: { betSlipId: cashBet.betSlipId, type: LedgerEntryType.BET_DEBIT, walletId: { not: null } },
    });
    assert.equal(debit.balanceKind, BalanceKind.CASH, "stake debits the CASH bucket");
    const w1 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(w1.availableAmount).toFixed(2), (cash0 - 50).toFixed(2), "cash bucket debited");
    assert.equal(Number(w1.bonusAmount), 0, "bonus bucket stays 0");
  });

  await t.test("CL-5: a late in-flight bonus bet settling AFTER clearing does not re-accrue/double-convert; its winnings go to CASH", async () => {
    const { userId, grantId } = await makeActiveBonusUser("65");
    await setRequirement(grantId, 100);

    // Two in-flight bonus bets; bet1 alone will cross the requirement.
    const bet1 = await placeBonusBet(userId, "65a", 100);
    const bet2 = await placeBonusBet(userId, "65b", 100);

    // Settle bet1 → grant CLEARS (bucket = 100 remainder + bet1 winnings → cash).
    await settlementService.settleEvent({ eventId: bet1.eventId, selections: [{ selectionId: bet1.selectionId, outcome: "WON" }] });
    const clearedGrant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(clearedGrant.status, BonusStatus.CLEARED, "bet1 cleared the grant");
    const clearedAt1 = clearedGrant.clearedAt;
    const wAfter1 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    const cashAfter1 = Number(wAfter1.availableAmount);
    assert.equal(Number(wAfter1.bonusAmount), 0, "bonus bucket emptied by the clear");

    // Settle the late bet2 (was placed while WAGERING, so bonus-funded). Grant is now
    // CLEARED → its winnings route to CASH (not stranded in a dead bonus bucket), no
    // second conversion fires, but the contribution is still recorded (audit).
    const bet2Net = calculateKenyaTax(100, bet2.compiledOdds).netPayout;
    await settlementService.settleEvent({ eventId: bet2.eventId, selections: [{ selectionId: bet2.selectionId, outcome: "WON" }] });

    const grant2 = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    const wAfter2 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(grant2.status, BonusStatus.CLEARED, "grant stays CLEARED");
    assert.deepEqual(grant2.clearedAt, clearedAt1, "clearedAt unchanged — not re-cleared");
    assert.equal(Number(grant2.wageringProgress), 200, "progress still accrues (audit), 100 + 100");
    assert.equal(Number(wAfter2.bonusAmount), 0, "bonus bucket NOT revived by the late winnings");
    assert.equal(Number(wAfter2.availableAmount).toFixed(2), (cashAfter1 + bet2Net).toFixed(2), "late winnings landed in CASH");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { bonusGrantId: grantId, type: LedgerEntryType.BONUS_DEBIT } }),
      1,
      "still exactly one conversion (no double-convert)",
    );
    assert.equal(
      await prisma.bonusWageringContribution.count({ where: { bonusGrantId: grantId } }),
      2,
      "both bets recorded a contribution row",
    );
  });

  await t.test("CL-6: progress below the requirement → nothing clears (WAGERING persists, winnings stay in BONUS)", async () => {
    const { userId, grantId } = await makeActiveBonusUser("66");
    await setRequirement(grantId, 500); // 100 stake cannot cross
    const { eventId, selectionId, compiledOdds } = await placeBonusBet(userId, "66", 100);
    const netPayout = calculateKenyaTax(100, compiledOdds).netPayout;

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });

    const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(grant.status, BonusStatus.WAGERING, "grant stays WAGERING (requirement unmet)");
    assert.equal(grant.clearedAt, null, "not cleared");
    assert.equal(Number(grant.wageringProgress), 100, "progress accrued but below 500");

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.availableAmount), 0, "no cash — nothing converted");
    assert.equal(Number(wallet.bonusAmount).toFixed(2), (bonusAmount - 100 + netPayout).toFixed(2), "winnings remain in the BONUS bucket");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { bonusGrantId: grantId, type: LedgerEntryType.BONUS_DEBIT } }),
      0,
      "no conversion posting",
    );
  });

  await t.test("CL-7: an all-in LOSS that crosses the requirement still CLEARS the grant, with no vacuous zero-value conversion", async () => {
    const { userId, grantId } = await makeActiveBonusUser("67");
    await setRequirement(grantId, 100);
    // Stake the ENTIRE bonus (300) on one bet → bucket 0 at placement; a LOSS accrues
    // the full 300 (> 100) and crosses. The grant clears, but there is nothing left to
    // convert — the zero-value posting is skipped.
    const { eventId, selectionId } = await placeBonusBet(userId, "67", bonusAmount);

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "LOST" }] });

    const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(grant.status, BonusStatus.CLEARED, "requirement met by the risked stake → CLEARED");
    assert.notEqual(grant.clearedAt, null, "clearedAt set");
    assert.equal(Number(grant.wageringProgress), bonusAmount, "full risked stake accrued");

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), 0, "bonus wagered away — bucket empty");
    assert.equal(Number(wallet.availableAmount), 0, "no cash conjured from an empty bucket");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { bonusGrantId: grantId, type: LedgerEntryType.BONUS_DEBIT } }),
      0,
      "no conversion posting for an empty bucket",
    );
  });

  await t.test("CL-8: a late in-flight bonus bet VOIDED after clearing refunds to CASH (terminal grant), not into a dead bonus bucket", async () => {
    const { userId, grantId } = await makeActiveBonusUser("68");
    await setRequirement(grantId, 100);

    // Two in-flight bonus bets; bet1 will cross + clear, bet2 will VOID afterwards.
    const bet1 = await placeBonusBet(userId, "68a", 100);
    const bet2 = await placeBonusBet(userId, "68b", 100);

    // Settle bet1 → grant CLEARS, bonus bucket converts to cash.
    await settlementService.settleEvent({ eventId: bet1.eventId, selections: [{ selectionId: bet1.selectionId, outcome: "WON" }] });
    const cleared = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(cleared.status, BonusStatus.CLEARED, "bet1 cleared the grant");
    const clearedAt1 = cleared.clearedAt;
    const wAfter1 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    const cashAfter1 = Number(wAfter1.availableAmount);
    assert.equal(Number(wAfter1.bonusAmount), 0, "bonus bucket emptied by the clear");

    // VOID the late bet2 (placed while live → bonus-funded). Grant is now TERMINAL, so
    // the stake refund must land in CASH — NOT stranded in the dead bonus bucket.
    const res = await settlementService.settleEvent({ eventId: bet2.eventId, selections: [{ selectionId: bet2.selectionId, outcome: "VOID" }] });
    assert.equal(res.results[0]!.outcome, "VOID");

    const grant2 = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    const wAfter2 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(grant2.status, BonusStatus.CLEARED, "grant stays CLEARED");
    assert.deepEqual(grant2.clearedAt, clearedAt1, "clearedAt unchanged — VOID does not re-touch the grant");
    assert.equal(Number(grant2.wageringProgress), 100, "no re-accrual on VOID (bet1's 100 only)");
    assert.equal(Number(wAfter2.bonusAmount), 0, "bonus bucket NOT revived by the void refund");
    assert.equal(Number(wAfter2.availableAmount).toFixed(2), (cashAfter1 + 100).toFixed(2), "stake refunded into withdrawable CASH");
    assert.equal(
      await prisma.bonusWageringContribution.count({ where: { bonusGrantId: grantId } }),
      1,
      "VOID recorded no contribution (only bet1's)",
    );

    // The refund pair is balanced and the player leg is CASH-tagged, untied to the grant.
    const refundPair = await prisma.ledgerEntry.findMany({
      where: { betSlipId: bet2.betSlipId, type: LedgerEntryType.BET_REFUND },
    });
    assert.equal(refundPair.length, 2, "refund is a balanced pair");
    assert.equal(Number(sum(refundPair).toFixed(2)), 0, "refund pair sums to zero");
    const playerRefund = refundPair.find((e) => e.walletId !== null)!;
    assert.equal(playerRefund.balanceKind, BalanceKind.CASH, "terminal-grant void refunds to CASH");
    assert.equal(playerRefund.bonusGrantId, null, "refund not tagged to the terminal grant");
  });
});
