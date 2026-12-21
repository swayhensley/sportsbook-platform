/**
 * Money conservation / Ledger conservation integration test.
 *
 * Verifies that placed stakes, wins, refunds, and cashouts conserve money
 * (sum of all ledger entry amounts in each transaction group matches zero).
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService } from "../services/bet.service.js";
import { SettlementService } from "../services/settlement.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import {
  prisma,
  LedgerEntryType,
  EventStatus,
  MarketStatus,
  SelectionStatus,
  BetStatus,
} from "@repo/db";

function sum(entries: { amount: any }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

function centSum(entries: { amount: any }[]): number {
  return Number(sum(entries).toFixed(2));
}

test("Ledger double-entry conservation (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService({ redis: null, queue: null });
  const settlementService = new SettlementService({ redis: null, queue: null });
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];
  const betSlipIds: string[] = [];
  const eventIds: string[] = [];
  const sportIds: string[] = [];
  const competitionIds: string[] = [];

  t.after(async () => {
    try {
      await prisma.settlementDlqEntry.deleteMany({ where: { betSlipId: { in: betSlipIds } } });
      await prisma.betLeg.deleteMany({ where: { betSlip: { userId: { in: userIds } } } });
      await prisma.betSlip.deleteMany({ where: { userId: { in: userIds } } });
      for (const uid of userIds) {
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
      await prisma.selection.deleteMany({ where: { market: { eventId: { in: eventIds } } } });
      await prisma.oddsSnapshot.deleteMany({ where: { selection: { market: { eventId: { in: eventIds } } } } });
      await prisma.market.deleteMany({ where: { eventId: { in: eventIds } } });
      await prisma.sportEvent.deleteMany({ where: { id: { in: eventIds } } });
      await prisma.competition.deleteMany({ where: { id: { in: competitionIds } } });
      await prisma.sport.deleteMany({ where: { id: { in: sportIds } } });
    } catch (err) {
      console.error("[conservation cleanup]", err);
    }
  });

  async function setupBet(
    seq: string,
    funds: number,
    stake: number,
    odds: number
  ): Promise<{ userId: string; betSlipId: string; eventId: string; selectionId: string; sportSlug: string; eventExternalId: string }> {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Conserve123!",
      email: `con_${seq}_${rand}@sportsbook.example`,
      firstName: "C",
      lastName: seq,
    });
    const userId = reg.user.id;
    userIds.push(userId);

    await walletService.credit({
      userId,
      amount: funds,
      type: LedgerEntryType.DEPOSIT,
      idempotencyKey: `con_fund_${seq}_${rand}`,
      reference: "fund",
    });

    const sport = await prisma.sport.create({
      data: { externalId: `con_sport_${seq}_${rand}`, name: "Conserve Soccer", slug: `con-soccer-${seq}-${rand}` },
    });
    sportIds.push(sport.id);
    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `con_comp_${seq}_${rand}`, name: "Conserve League" },
    });
    competitionIds.push(comp.id);
    const eventExternalId = `con_event_${seq}_${rand}`;
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: eventExternalId,
        name: "Alpha FC vs Beta FC",
        homeName: "Alpha FC",
        awayName: "Beta FC",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: EventStatus.SCHEDULED,
      },
    });
    eventIds.push(event.id);
    const market = await prisma.market.create({
      data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", status: MarketStatus.OPEN },
    });
    const selection = await prisma.selection.create({
      data: {
        marketId: market.id,
        providerSelectionId: "home",
        name: "Alpha FC",
        status: SelectionStatus.ACTIVE,
        currentOdds: odds,
      },
    });
    await prisma.oddsSnapshot.createMany({ data: [{ selectionId: selection.id, odds, source: "pinnacle" }] });
    await compilerService.compileEventOdds(event.id);
    const acceptedOdds = (await oddsQueryService.getSelectionOdds(selection.id))?.compiledOdds ?? String(odds);

    const slip = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: stake.toFixed(2),
      selections: [{ selectionId: selection.id, acceptedOdds }],
      idempotencyKey: `con_bet_${seq}_${rand}`,
    });
    betSlipIds.push(slip.betSlipId);
    return { userId, betSlipId: slip.betSlipId, eventId: event.id, selectionId: selection.id, sportSlug: sport.slug, eventExternalId };
  }

  await t.test("Stakes, Wins, and Refunds conserve money (Σ=0)", async () => {
    // 1. Placed Stake
    const { userId, betSlipId, eventId, selectionId, sportSlug, eventExternalId } = await setupBet("11", 500, 100, 2.5);

    // Load stake debit double entry
    const stakeEntries = await prisma.ledgerEntry.findMany({
      where: { betSlipId },
    });
    const stakeGroup = stakeEntries.filter(e => e.type === LedgerEntryType.BET_DEBIT);
    assert.equal(stakeGroup.length, 2, "Should have player and operator entries");
    assert.equal(centSum(stakeGroup), 0, "Stake double-entry group must sum to 0");

    // 2. Win Settlement
    // Settle selection as won
    await prisma.selection.update({
      where: { id: selectionId },
      data: { status: SelectionStatus.WON },
    });
    await prisma.sportEvent.update({
      where: { id: eventId },
      data: { status: EventStatus.SETTLED },
    });
    await prisma.matchResult.upsert({
      where: { sportKey_externalId: { sportKey: sportSlug, externalId: eventExternalId } },
      update: { homeScore: 2, awayScore: 0, playedAt: new Date() },
      create: { sportKey: sportSlug, externalId: eventExternalId, homeName: "Alpha FC", awayName: "Beta FC", homeScore: 2, awayScore: 0, playedAt: new Date() },
    });

    // Settle via the real grading engine: settleEvent grades the leg from the
    // explicit outcome (gradeLegsForEvent) then finalises. settleBet alone reads
    // leg.status, which is never graded by the selection.status update above.
    await settlementService.settleEvent({
      eventId,
      selections: [{ selectionId, outcome: "WON" }],
    });

    // Load all settlement entries
    const winEntries = await prisma.ledgerEntry.findMany({
      where: { betSlipId },
    });
    const winGroup = winEntries.filter(e => e.type === LedgerEntryType.BET_WIN_CREDIT);
    // Since withholding tax is split out since #62, should have player (+net), operator PNL (-gross), operator TAX (+wht)
    assert.ok(winGroup.length >= 2, "Should have win double-entry group");
    assert.equal(centSum(winGroup), 0, "Win double-entry group must sum to 0");
  });

  await t.test("Bet voids (refunds) conserve money (Σ=0)", async () => {
    const { betSlipId, eventId, selectionId, sportSlug, eventExternalId } = await setupBet("22", 500, 100, 2.5);

    // Settle selection as voided
    await prisma.selection.update({
      where: { id: selectionId },
      data: { status: SelectionStatus.VOID },
    });
    await prisma.sportEvent.update({
      where: { id: eventId },
      data: { status: EventStatus.SETTLED },
    });
    await prisma.matchResult.upsert({
      where: { sportKey_externalId: { sportKey: sportSlug, externalId: eventExternalId } },
      update: { homeScore: 0, awayScore: 0, playedAt: new Date() },
      create: { sportKey: sportSlug, externalId: eventExternalId, homeName: "Alpha FC", awayName: "Beta FC", homeScore: 0, awayScore: 0, playedAt: new Date() },
    });

    // Settle via the real grading engine (see WON test above): settleEvent grades
    // the leg VOID then finalises, posting the refund double-entry pair.
    await settlementService.settleEvent({
      eventId,
      selections: [{ selectionId, outcome: "VOID" }],
    });

    // Load refund entries
    const refundEntries = await prisma.ledgerEntry.findMany({
      where: { betSlipId, type: LedgerEntryType.BET_REFUND },
    });
    assert.equal(refundEntries.length, 2, "Void refund must have player and operator entries");
    assert.equal(centSum(refundEntries), 0, "Refund double-entry group must sum to 0");
  });

  await t.test("Bet cashouts conserve money (Σ=0)", async () => {
    const { userId, betSlipId } = await setupBet("33", 500, 100, 2.5);

    // Execute Cashout
    const cashoutRes = await betService.cashoutBet(userId, betSlipId);
    assert.equal(cashoutRes.status, "CASHED_OUT");

    // Load cashout entries
    const cashoutEntries = await prisma.ledgerEntry.findMany({
      where: { betSlipId, type: LedgerEntryType.BET_WIN_CREDIT },
    });
    assert.equal(cashoutEntries.length, 2, "Cashout must have player and operator entries");
    assert.equal(centSum(cashoutEntries), 0, "Cashout double-entry group must sum to 0");
  });
});
