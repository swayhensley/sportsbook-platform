/**
 * Results ingest /scores → MatchResult → settle — B3a (real Postgres).
 *
 * A fake ResultsProvider (no real API) returns a finished score for an event.
 * ResultsIngestService matches it to the SportEvent, persists MatchResult (the
 * single result source), and settles via the grade() dispatch.
 *
 *   RG-1 finished score → MatchResult row written, bet WON, wallet credited
 *   RG-2 unmatched provider id → counted, no crash
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import {
  prisma,
  EventStatus,
  MarketStatus,
  SelectionStatus,
  MarketType,
} from "@repo/db";
import type { ResultsProvider } from "@repo/shared";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService, calculateKenyaTax } from "../services/bet.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { SettlementService } from "../services/settlement.service.js";
import { ResultsIngestService } from "../services/results-ingest.service.js";

test("Results ingest /scores → MatchResult → settle (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService();
  const compiler = new OddsCompilerService();
  const oddsQuery = new OddsQueryService();
  const settlement = new SettlementService({ redis: null, queue: null });

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const sportKey = `rg-soccer-${rand}`;
  let userId = "";
  let sportId = "";
  let eventId = "";
  let externalId = "";

  t.after(async () => {
    try {
      if (userId) {
        await prisma.betLeg.deleteMany({ where: { betSlip: { userId } } });
        await prisma.betSlip.deleteMany({ where: { userId } });
        await prisma.ledgerEntry.deleteMany({ where: { userId } });
        await prisma.userSession.deleteMany({ where: { userId } });
        await prisma.userProfile.deleteMany({ where: { userId } });
        await prisma.wallet.deleteMany({ where: { userId } });
        await prisma.user.deleteMany({ where: { id: userId } });
      }
      if (eventId) {
        await prisma.oddsSnapshot.deleteMany({ where: { selection: { market: { eventId } } } });
        await prisma.selection.deleteMany({ where: { market: { eventId } } });
        await prisma.market.deleteMany({ where: { eventId } });
        await prisma.sportEvent.deleteMany({ where: { id: eventId } });
      }
      await prisma.matchResult.deleteMany({ where: { sportKey } });
      if (sportId) await prisma.sport.deleteMany({ where: { id: sportId } });
    } catch (err) {
      console.error("[rg cleanup]", err);
    }
  });

  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone: `0744${rand}`,
    password: "Ingest123!",
    email: `ingest_${rand}@sportsbook.example`,
    firstName: "Ingest",
    lastName: "Test",
  });
  userId = reg.user.id;
  await walletService.credit({
    userId, amount: 10_000, type: "DEPOSIT",
    idempotencyKey: `rg_dep_${rand}`, reference: "RG_FUNDING",
  });

  const sport = await prisma.sport.create({ data: { externalId: sportKey, name: "RG Soccer", slug: sportKey } });
  sportId = sport.id;
  externalId = `rg_event_${rand}`;
  const event = await prisma.sportEvent.create({
    data: {
      sportId: sport.id, externalId,
      name: "Alpha FC vs Beta FC", homeName: "Alpha FC", awayName: "Beta FC",
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000), status: EventStatus.SCHEDULED,
    },
  });
  eventId = event.id;

  const market = await prisma.market.create({
    data: { eventId, providerMarketId: "h2h", marketType: MarketType.ONE_X_TWO, name: "h2h", status: MarketStatus.OPEN },
  });
  const sel = await prisma.selection.create({
    data: { marketId: market.id, providerSelectionId: "home", name: "Alpha FC", status: SelectionStatus.ACTIVE, currentOdds: 2.0 },
  });
  await prisma.oddsSnapshot.create({ data: { selectionId: sel.id, odds: 2.0, source: "pinnacle" } });
  await compiler.compileEventOdds(eventId);

  const item = await oddsQuery.getSelectionOdds(sel.id);
  const acceptedOdds = item?.compiledOdds ?? "2.00";
  const placed = await betService.placeBet(userId, {
    type: "SINGLE", stakeAmount: "100.00",
    selections: [{ selectionId: sel.id, acceptedOdds }],
    idempotencyKey: `rg_bet_${rand}`,
  });

  const fakeProvider: ResultsProvider = {
    getScores: async () => [
      { id: externalId, sport_key: sportKey, home_team: "Alpha FC", away_team: "Beta FC", home_score: 3, away_score: 0, completed: true, commence_time: event.startsAt.toISOString() },
      { id: "no-such-event", sport_key: sportKey, home_team: "X", away_team: "Y", home_score: 1, away_score: 1, completed: true, commence_time: event.startsAt.toISOString() },
    ],
  };

  const balanceBefore = Number((await walletService.getBalance(userId)).availableAmount);
  const out = await new ResultsIngestService(fakeProvider, settlement).ingestResults(sportKey);

  await t.test("RG-1: score populates MatchResult, bet settled WON, wallet credited", async () => {
    assert.equal(out.finished, 2, "two finished rows seen");
    assert.equal(out.settled, 1, "one matched event settled");

    const mr = await prisma.matchResult.findUnique({
      where: { sportKey_externalId: { sportKey, externalId } },
    });
    assert.ok(mr, "MatchResult written from /scores");
    assert.equal(mr.homeScore, 3);

    const s = await prisma.betSlip.findUnique({ where: { id: placed.betSlipId } });
    assert.equal(s!.status, "WON");

    const expected = calculateKenyaTax(100, Number(acceptedOdds)).netPayout;
    const balanceAfter = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal((balanceAfter - balanceBefore).toFixed(2), expected.toFixed(2));
  });

  await t.test("RG-2: provider id with no matching event is counted, not crashed", () => {
    assert.equal(out.unmatched, 1, "the unknown id is counted as unmatched");
    assert.equal(out.errors.length, 0, "no errors");
  });
});
