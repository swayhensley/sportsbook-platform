/**
 * Closing a match for betting, and rescuing unpaid bets (real Postgres).
 *
 *   MC-1 a scheduled match refuses bets once kickoff has passed
 *   MC-2 a LIVE match still takes in-play bets
 *   MC-3 recording a result closes the match, so late bets are refused
 *   MC-4 an odds feed that still lists a settled match does not reopen it
 *   MC-5 the stuck-bet sweep pays a graded winner even when fetching scores fails
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { prisma, EventStatus, MarketStatus, MarketType, SelectionStatus } from "@repo/db";
import { BetRejectedError } from "@repo/shared";
import { runResultsIngestTick } from "../jobs/results-ingest.job.js";
import { OddsRepository } from "../repositories/odds.repository.js";
import { AuthService } from "../services/auth.service.js";
import { BetService } from "../services/bet.service.js";
import { SettlementService } from "../services/settlement.service.js";
import { WalletService } from "../services/wallet.service.js";

const HOUR = 60 * 60 * 1000;

test("Match closing and stuck-bet rescue", async (t) => {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const settlement = new SettlementService({ redis: null, queue: null });
  const bets = new BetService({
    redis: null,
    queue: null,
    oddsQueryService: { getSelectionOdds: async () => ({ compiledOdds: "2.00" }) } as never,
  });

  const { user } = await new AuthService().register({
    dateOfBirth: "1990-01-01",
    phone: `0733${rand}`,
    password: "Closing123!",
    email: `closing_${rand}@sportsbook.example`,
    firstName: "Match",
    lastName: "Closing",
  });
  const sport = await prisma.sport.create({ data: { name: `Closing ${rand}`, slug: `closing_${rand}` } });

  t.after(async () => {
    await prisma.betLeg.deleteMany({ where: { betSlip: { userId: user.id } } });
    await prisma.ledgerEntry.deleteMany({ where: { betSlip: { userId: user.id } } });
    await prisma.betSlip.deleteMany({ where: { userId: user.id } });
    await prisma.ledgerEntry.deleteMany({ where: { userId: user.id } });
    await prisma.userSession.deleteMany({ where: { userId: user.id } });
    await prisma.userProfile.deleteMany({ where: { userId: user.id } });
    await prisma.wallet.deleteMany({ where: { userId: user.id } });
    await prisma.user.deleteMany({ where: { id: user.id } });
    await prisma.matchResult.deleteMany({ where: { sportKey: sport.slug } });
    await prisma.sport.delete({ where: { id: sport.id } });
  });

  await new WalletService().credit({
    userId: user.id,
    amount: 1000,
    type: "DEPOSIT",
    idempotencyKey: `closing_deposit_${rand}`,
  });

  let n = 0;
  const createMatch = async (startsAt: Date, status: EventStatus = EventStatus.SCHEDULED) => {
    const externalId = `closing_${rand}_${++n}`;
    const event = await prisma.sportEvent.create({
      data: { sportId: sport.id, externalId, name: "Alpha vs Beta", homeName: "Alpha", awayName: "Beta", startsAt, status },
    });
    const market = await prisma.market.create({
      data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", marketType: MarketType.ONE_X_TWO, status: MarketStatus.OPEN },
    });
    const selection = await prisma.selection.create({
      data: { marketId: market.id, providerSelectionId: "home", name: "Alpha", currentOdds: 2, status: SelectionStatus.ACTIVE },
    });
    return { event, selectionId: selection.id };
  };
  const placeBet = (selectionId: string) =>
    bets.placeBet(user.id, {
      type: "SINGLE",
      stakeAmount: "100",
      selections: [{ selectionId, acceptedOdds: "2.00" }],
      idempotencyKey: `closing_bet_${rand}_${++n}`,
    });
  const refusedWith = (message: RegExp) => (err: unknown) => {
    assert.ok(err instanceof BetRejectedError);
    assert.match(err.message, message);
    return true;
  };

  await t.test("MC-1: a scheduled match refuses bets after kickoff", async () => {
    const { selectionId } = await createMatch(new Date(Date.now() - 3 * HOUR));
    await assert.rejects(() => placeBet(selectionId), refusedWith(/already started/));
  });

  await t.test("MC-2: a LIVE match still takes in-play bets", async () => {
    const { selectionId } = await createMatch(new Date(Date.now() - HOUR), EventStatus.LIVE);
    assert.equal((await placeBet(selectionId)).status, "ACCEPTED");
  });

  await t.test("MC-3 + MC-4: a recorded result closes the match for good", async () => {
    const { event, selectionId } = await createMatch(new Date(Date.now() + 24 * HOUR));
    await settlement.recordResultAndSettle(event.id, { homeScore: 1, awayScore: 0 });
    await assert.rejects(() => placeBet(selectionId), refusedWith(/already ended/));

    await new OddsRepository().upsertEvent({
      sportId: sport.id,
      externalId: event.externalId!,
      name: event.name,
      startsAt: event.startsAt,
      status: EventStatus.LIVE,
    });
    await assert.rejects(() => placeBet(selectionId), refusedWith(/already ended/));
  });

  await t.test("MC-5: the sweep pays a stuck winner even when scores cannot be fetched", async () => {
    const savedKey = process.env.ODDS_API_KEY;
    delete process.env.ODDS_API_KEY;
    try {
      // MC-2's bet is still open, so the scores step runs — and throws without a key.
      const { selectionId } = await createMatch(new Date(Date.now() + 24 * HOUR));
      const slip = await placeBet(selectionId);
      await prisma.betLeg.updateMany({ where: { betSlipId: slip.betSlipId }, data: { status: "WON" } });

      await runResultsIngestTick();

      const after = await prisma.betSlip.findUniqueOrThrow({ where: { id: slip.betSlipId } });
      assert.equal(after.status, "WON");
    } finally {
      if (savedKey !== undefined) process.env.ODDS_API_KEY = savedKey;
    }
  });
});
