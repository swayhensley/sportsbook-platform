/**
 * WAGERING ACCRUAL + MIN-ODDS gate — ADR-0006 Phase B-impl-5 (real Postgres, zero mocks).
 *
 * B-impl-4 draws a bonus-funded bet from the BONUS bucket and tags it
 * (bonusGrantId + bonusFundedStake). This wires the wagering side:
 *  - PLACEMENT: a bonus-funded bet whose whole-slip odds < the grant's SNAPSHOTTED
 *    minOdds is REFUSED (typed BetRejectedError) — no debit anywhere. (Owner decision
 *    — supersedes ADR §5.1.3's accept-but-zero wording for placement; so a settled
 *    bonus bet always accrues its full stake.) Cash bets are never odds-gated.
 *  - SETTLEMENT: on WON or LOST of a bonus-funded bet, wageringProgress accrues by
 *    bonusFundedStake inside the settlement tx, recorded as an auditable
 *    BonusWageringContribution row (D8); the grant flips ACTIVE → WAGERING (D6).
 *  - VOID: NO accrual, and the stake refunds to the BONUS bucket (balanceKind BONUS,
 *    Σ=0) — never leaking into withdrawable cash.
 *  - No CLEARED transition yet (over-accrual is fine); winnings-bucket routing is B-impl-6.
 *
 *   WA-1 below-min-odds bonus bet → typed rejection, no debit, wallet/ledger unchanged.
 *   WA-2 WON of a bonus bet → wageringProgress += bonusFundedStake, contribution row,
 *        grant ACTIVE → WAGERING (accrual is in the settlement tx).
 *   WA-3 LOST of a bonus bet → same accrual (stake was risked either way).
 *   WA-4 VOID of a bonus bet → NO accrual; stake refunds to bonusAmount (BONUS Σ=0),
 *        cash unchanged; grant stays ACTIVE.
 *   WA-5 idempotency → re-settling a WON bonus bet does NOT double-accrue (one row).
 *   WA-6 cash bet WON → never touches wagering (no contribution, no grant progress).
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BonusService } from "../services/bonus.service.js";
import { BetService } from "../services/bet.service.js";
import { SettlementService } from "../services/settlement.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { config } from "../config.js";
import {
  prisma,
  AccountType,
  BalanceKind,
  BonusStatus,
  LedgerEntryType,
  EventStatus,
  MarketStatus,
  SelectionStatus,
} from "@repo/db";
import { BetRejectedError } from "@repo/shared";

function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

test("Bonus wagering accrual + min-odds gate (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const bonusService = new BonusService();
  const betService = new BetService({ redis: null, queue: null });
  const settlementService = new SettlementService({ redis: null, queue: null });
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const bonusAmount = config.registrationBonusAmount; // 300
  const minOdds = config.bonusMinOdds; // 1.50

  const userIds: string[] = [];
  const eventIds: string[] = [];
  const sportIds: string[] = [];
  const competitionIds: string[] = [];

  // Seed a fresh event with a 2-way market (home + away) and return the compiled
  // HOME odds. A real multi-outcome market is required: the compiler normalises
  // implied probabilities across the market, so a single-selection market collapses
  // to ~certainty (≈1.01). homeOdds/awayOdds set where the compiled home odds land
  // relative to the min-odds floor (favourite home → below floor; even → above).
  async function seedSelection(
    seq: string,
    homeOdds: number,
    awayOdds: number
  ): Promise<{ eventId: string; selectionId: string; acceptedOdds: string }> {
    const sport = await prisma.sport.create({
      data: { externalId: `wa_sport_${seq}_${rand}`, name: "WA Soccer", slug: `wa-soccer-${seq}-${rand}` },
    });
    sportIds.push(sport.id);
    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `wa_comp_${seq}_${rand}`, name: "WA League" },
    });
    competitionIds.push(comp.id);
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `wa_event_${seq}_${rand}`,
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

  async function makeActiveBonusUser(seq: string): Promise<string> {
    const reg = await authService.register({
      dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Wager123!",
      email: `wager_${seq}_${rand}@sportsbook.example`,
      firstName: "W",
      lastName: seq,
    });
    userIds.push(reg.user.id);
    await bonusService.createRegistrationGrant({ userId: reg.user.id });
    const act = await bonusService.activateRegistrationGrant({ userId: reg.user.id });
    assert.equal(act.activated, true, "precondition: grant ACTIVE, bonusAmount funded");
    return reg.user.id;
  }

  // Register + activate + place a qualifying (odds ≥ min) bonus-funded SINGLE bet.
  async function placeQualifyingBonusBet(seq: string, stake: number) {
    const userId = await makeActiveBonusUser(seq);
    // Even 2-way market → compiled home odds ≈ 1.85, comfortably above the 1.50 floor.
    const { eventId, selectionId, acceptedOdds } = await seedSelection(seq, 2.5, 2.5);
    const slip = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: stake.toFixed(2),
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: `wa_bet_${seq}_${rand}`,
    });
    const grant = await prisma.bonusGrant.findFirstOrThrow({ where: { userId } });
    // Sanity: the bet is genuinely bonus-funded (B-impl-4 draw).
    const betSlip = await prisma.betSlip.findUniqueOrThrow({ where: { id: slip.betSlipId } });
    assert.equal(betSlip.bonusGrantId, grant.id, "precondition: bet is bonus-funded");
    assert.equal(Number(betSlip.bonusFundedStake), stake, "precondition: whole stake bonus-funded");
    return { userId, grantId: grant.id, betSlipId: slip.betSlipId, eventId, selectionId, stake };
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
      console.error("[bonus-wagering-accrual cleanup]", err);
    }
  });

  await t.test("WA-1: bonus bet below min-odds → typed rejection, no debit, wallet unchanged", async () => {
    const userId = await makeActiveBonusUser("51");
    // Heavy home favourite → compiled home odds well below the 1.50 floor.
    const { selectionId, acceptedOdds } = await seedSelection("51", 1.2, 8.0);
    assert.ok(Number(acceptedOdds) < minOdds, "test setup: compiled odds are below the floor");

    await assert.rejects(
      () =>
        betService.placeBet(userId, {
          type: "SINGLE",
          stakeAmount: "50.00",
          selections: [{ selectionId, acceptedOdds }],
          idempotencyKey: `wa_lowodds_${rand}`,
        }),
      (err: unknown) => {
        // Distinct code + authoritative details (FE copy reads these, not the
        // message): BONUS_MIN_ODDS { totalOdds, minOdds }.
        if (!(err instanceof BetRejectedError)) return false;
        assert.equal(err.code, "BONUS_MIN_ODDS", "distinct code, not the generic BET_REJECTED");
        assert.deepEqual(
          err.details,
          { totalOdds: Number(acceptedOdds).toFixed(2), minOdds: minOdds.toFixed(2) },
          "details carry the slip odds + the grant's snapshotted min-odds floor"
        );
        return true;
      },
      "below-floor bonus bet is refused with a typed BetRejectedError"
    );

    // No debit anywhere: bonus intact, no bet, no stake ledger entry.
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount, "bonus bucket unchanged");
    assert.equal(await prisma.betSlip.count({ where: { userId } }), 0, "no BetSlip created");
    assert.equal(await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_DEBIT } }), 0, "no stake debit");
  });

  await t.test("WA-2: WON bonus bet accrues wageringProgress += stake (in settlement tx), grant → WAGERING", async () => {
    const { userId, grantId, betSlipId, eventId, selectionId, stake } = await placeQualifyingBonusBet("52", 100);

    const before = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(Number(before.wageringProgress), 0, "progress starts at 0");
    assert.equal(before.status, BonusStatus.ACTIVE, "grant starts ACTIVE");

    const res = await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });
    assert.equal(res.results[0]!.outcome, "WON");

    const after = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(Number(after.wageringProgress), stake, "wageringProgress += bonusFundedStake");
    assert.equal(after.status, BonusStatus.WAGERING, "grant flipped ACTIVE → WAGERING (D6)");

    // Auditable contribution row (D8), linked to bet + grant.
    const contribs = await prisma.bonusWageringContribution.findMany({ where: { bonusGrantId: grantId } });
    assert.equal(contribs.length, 1, "exactly one contribution row");
    assert.equal(contribs[0]!.betSlipId, betSlipId, "linked to the settled bet");
    assert.equal(Number(contribs[0]!.counted), stake, "counted = whole bonus-funded stake");
  });

  await t.test("WA-3: LOST bonus bet accrues the same (stake was risked)", async () => {
    const { userId, grantId, eventId, selectionId, stake } = await placeQualifyingBonusBet("53", 100);

    const res = await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "LOST" }] });
    assert.equal(res.results[0]!.outcome, "LOST");

    const after = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(Number(after.wageringProgress), stake, "LOST accrues wageringProgress += stake");
    assert.equal(after.status, BonusStatus.WAGERING, "grant WAGERING after a LOST bonus bet too");
    assert.equal(
      await prisma.bonusWageringContribution.count({ where: { bonusGrantId: grantId } }),
      1,
      "one contribution row for the LOST bet"
    );
    // LOST posts no wallet movement — bonus stayed debited by the stake at placement.
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount - stake, "bonus bucket still down by the risked stake");
  });

  await t.test("WA-4: VOID bonus bet → NO accrual; stake refunds to BONUS bucket, cash unchanged", async () => {
    const { userId, grantId, betSlipId, eventId, selectionId } = await placeQualifyingBonusBet("54", 100);

    // Bonus debited by the stake at placement; cash never involved.
    const midWallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(midWallet.bonusAmount), bonusAmount - 100, "bonus down by the stake pre-void");
    assert.equal(Number(midWallet.availableAmount), 0, "no cash involved");

    const res = await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "VOID" }] });
    assert.equal(res.results[0]!.outcome, "VOID");

    // NO accrual on a void.
    const after = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(Number(after.wageringProgress), 0, "VOID accrues nothing");
    assert.equal(after.status, BonusStatus.ACTIVE, "grant stays ACTIVE (no accrual → no WAGERING)");
    assert.equal(await prisma.bonusWageringContribution.count({ where: { bonusGrantId: grantId } }), 0, "no contribution row");

    // Stake refunded to the BONUS bucket (never cash) as a balanced BONUS-kind pair.
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount, "stake refunded back into bonusAmount");
    assert.equal(Number(wallet.availableAmount), 0, "cash bucket untouched — no leak");

    const refundPair = await prisma.ledgerEntry.findMany({
      where: { betSlipId, type: LedgerEntryType.BET_REFUND },
    });
    assert.equal(refundPair.length, 2, "refund is a balanced pair");
    assert.equal(Number(sum(refundPair).toFixed(2)), 0, "refund pair sums to zero");
    const playerRefund = refundPair.find((e) => e.walletId !== null)!;
    assert.equal(playerRefund.balanceKind, BalanceKind.BONUS, "player refund lands in the BONUS bucket");
    assert.equal(playerRefund.bonusGrantId, grantId, "refund tagged to the grant");
  });

  await t.test("WA-5: re-settling a WON bonus bet does NOT double-accrue (idempotent)", async () => {
    const { grantId, betSlipId, eventId, selectionId, stake } = await placeQualifyingBonusBet("55", 100);

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });
    const afterFirst = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(Number(afterFirst.wageringProgress), stake, "accrued once on first settle");

    // Re-run settleBet directly — the bet is terminal (WON) → SKIPPED before accrual.
    const again = await settlementService.settleBet(betSlipId);
    assert.equal(again.outcome, "SKIPPED", "already-settled bet is skipped");

    const afterSecond = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(Number(afterSecond.wageringProgress), stake, "no double-accrue on re-settle");
    assert.equal(
      await prisma.bonusWageringContribution.count({ where: { bonusGrantId: grantId } }),
      1,
      "still exactly one contribution row"
    );
  });

  await t.test("WA-6: a cash-funded bet never touches wagering", async () => {
    // A user with NO grant places a cash bet; nothing accrues anywhere.
    const reg = await authService.register({
      dateOfBirth: "1990-01-01",
      phone: `0756${rand}`.slice(0, 13),
      password: "Wager123!",
      email: `wager_cash_${rand}@sportsbook.example`,
      firstName: "C",
      lastName: "Ash",
    });
    userIds.push(reg.user.id);
    const userId = reg.user.id;
    await walletService.credit({ userId, amount: 500, type: "DEPOSIT", idempotencyKey: `wa_cash_fund_${rand}`, reference: "fund" });

    const { eventId, selectionId, acceptedOdds } = await seedSelection("56", 2.5, 2.5);
    const slip = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: `wa_cash_bet_${rand}`,
    });
    const betSlip = await prisma.betSlip.findUniqueOrThrow({ where: { id: slip.betSlipId } });
    assert.equal(betSlip.bonusGrantId, null, "cash bet: no grant tag");

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });

    assert.equal(await prisma.bonusGrant.count({ where: { userId } }), 0, "cash user has no grant");
    assert.equal(
      await prisma.bonusWageringContribution.count({ where: { betSlipId: slip.betSlipId } }),
      0,
      "no wagering contribution for a cash bet"
    );
  });

  await t.test("WA-7: a WAGERING grant still funds bonus bets — second bet is BONUS-funded, gate still applies", async () => {
    // First bonus bet, settled WON → grant flips ACTIVE → WAGERING (D6). The bonus
    // bucket is still funded (300 − 100 = 200), so bonus-first must keep drawing it.
    const userId = await makeActiveBonusUser("57");
    const grantId = (await prisma.bonusGrant.findFirstOrThrow({ where: { userId } })).id;

    const a = await seedSelection("57a", 2.5, 2.5);
    await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId: a.selectionId, acceptedOdds: a.acceptedOdds }],
      idempotencyKey: `wa_g1_${rand}`,
    });
    await settlementService.settleEvent({ eventId: a.eventId, selections: [{ selectionId: a.selectionId, outcome: "WON" }] });

    const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(grant.status, BonusStatus.WAGERING, "precondition: grant is WAGERING after the first WON");
    const wallet0 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    // B-impl-6: the first WON's winnings route to the BONUS bucket (grant still live),
    // so it holds the 200 remainder + net winnings; cash is untouched. (Requirement is
    // 5×300 = 1500, so 100 progress does NOT clear — the grant stays WAGERING.)
    const bonusAfterWin = Number(wallet0.bonusAmount);
    assert.ok(bonusAfterWin > bonusAmount - 100, "winnings booked to BONUS bucket (200 + net winnings)");
    assert.equal(Number(wallet0.availableAmount), 0, "no winnings leaked to withdrawable cash");
    const cashBefore = Number(wallet0.availableAmount); // 0 — nothing withdrawable yet

    // SECOND bet while WAGERING → must be BONUS-funded (this is the fix: getFundingGrant
    // matches WAGERING, not only ACTIVE — otherwise it would silently fall to cash).
    const b = await seedSelection("57b", 2.5, 2.5);
    const slip2 = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId: b.selectionId, acceptedOdds: b.acceptedOdds }],
      idempotencyKey: `wa_g2_${rand}`,
    });

    const betSlip2 = await prisma.betSlip.findUniqueOrThrow({ where: { id: slip2.betSlipId } });
    assert.equal(betSlip2.bonusGrantId, grantId, "second bet tagged to the (WAGERING) grant — BONUS-funded");
    assert.equal(Number(betSlip2.bonusFundedStake), 100, "whole stake bonus-funded");
    const player2 = await prisma.ledgerEntry.findFirstOrThrow({
      where: { betSlipId: slip2.betSlipId, type: LedgerEntryType.BET_DEBIT, walletId: { not: null } },
    });
    assert.equal(player2.balanceKind, BalanceKind.BONUS, "second stake debits the BONUS bucket");

    const wallet1 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet1.bonusAmount).toFixed(2), (bonusAfterWin - 100).toFixed(2), "second stake debits the BONUS bucket (down by 100)");
    assert.equal(Number(wallet1.availableAmount), cashBefore, "cash UNCHANGED by the bonus-funded second bet");

    // The min-odds gate STILL applies to a WAGERING grant: a below-floor second bet is refused.
    const low = await seedSelection("57c", 1.2, 8.0);
    assert.ok(Number(low.acceptedOdds) < minOdds, "test setup: below the floor");
    await assert.rejects(
      () =>
        betService.placeBet(userId, {
          type: "SINGLE",
          stakeAmount: "50.00",
          selections: [{ selectionId: low.selectionId, acceptedOdds: low.acceptedOdds }],
          idempotencyKey: `wa_g3_${rand}`,
        }),
      (err: unknown) => {
        if (!(err instanceof BetRejectedError)) return false;
        assert.equal(err.code, "BONUS_MIN_ODDS", "distinct code while WAGERING too");
        assert.deepEqual(
          err.details,
          { totalOdds: Number(low.acceptedOdds).toFixed(2), minOdds: minOdds.toFixed(2) },
          "details carry the slip odds + the snapshotted floor"
        );
        return true;
      },
      "min-odds gate still fires while WAGERING"
    );
    const wallet2 = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet2.bonusAmount).toFixed(2), (bonusAfterWin - 100).toFixed(2), "no debit from the rejected below-floor bet");
  });
});
