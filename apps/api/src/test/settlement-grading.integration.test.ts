/**
 * Settlement grading per market family — B3a (real Postgres).
 *
 * One event, five single bets (1X2, Double Chance, Over/Under win, Over/Under
 * integer-line PUSH, BTTS). A single MatchResult (2–1) is recorded, then
 * settleEventByResult grades every leg through the one grade() dispatch and
 * settles. Asserts each leg outcome AND the wallet credit/refund.
 *
 *   SG-1 1X2 home (score 2–1)        → WON,  win credit
 *   SG-2 Double Chance home_or_draw  → WON,  win credit
 *   SG-3 Over/Under 2.5 over (tot 3) → WON,  win credit
 *   SG-4 Over/Under 3 over (tot 3)   → VOID, stake refund (push)
 *   SG-5 BTTS yes (2–1)              → WON,  win credit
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
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService, calculateKenyaTax } from "../services/bet.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { SettlementService } from "../services/settlement.service.js";

test("Settlement grading per family (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService();
  const compiler = new OddsCompilerService();
  const oddsQuery = new OddsQueryService();
  const settlement = new SettlementService({ redis: null, queue: null });

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  let userId = "";
  let sportId = "";
  let eventId = "";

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
        const ev = await prisma.sportEvent.findUnique({ where: { id: eventId }, include: { sport: true } });
        if (ev) await prisma.matchResult.deleteMany({ where: { sportKey: ev.sport.slug, externalId: ev.externalId ?? eventId } });
        await prisma.sportEvent.deleteMany({ where: { id: eventId } });
      }
      if (sportId) await prisma.sport.deleteMany({ where: { id: sportId } });
    } catch (err) {
      console.error("[sg cleanup]", err);
    }
  });

  // ── Setup: user + funds + event with five settleable markets ────────────────
  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone: `0733${rand}`,
    password: "Grade123!",
    email: `grade_${rand}@sportsbook.example`,
    firstName: "Grade",
    lastName: "Test",
  });
  userId = reg.user.id;
  await walletService.credit({
    userId,
    amount: 100_000,
    type: "DEPOSIT",
    idempotencyKey: `grade_dep_${rand}`,
    reference: "GRADING_TEST_FUNDING",
  });

  const sport = await prisma.sport.create({
    data: { externalId: `sg_sport_${rand}`, name: "SG Soccer", slug: `sg-soccer-${rand}` },
  });
  sportId = sport.id;
  const event = await prisma.sportEvent.create({
    data: {
      sportId: sport.id,
      externalId: `sg_event_${rand}`,
      name: "Alpha FC vs Beta FC",
      homeName: "Alpha FC",
      awayName: "Beta FC",
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      status: EventStatus.SCHEDULED,
    },
  });
  eventId = event.id;

  async function seedMarket(
    providerMarketId: string,
    marketType: MarketType,
    line: number | null,
    role: string,
    name: string,
    odds: number
  ): Promise<string> {
    const market = await prisma.market.create({
      data: {
        eventId,
        providerMarketId,
        marketType,
        line,
        name: providerMarketId,
        status: MarketStatus.OPEN,
      },
    });
    const sel = await prisma.selection.create({
      data: { marketId: market.id, providerSelectionId: role, name, status: SelectionStatus.ACTIVE, currentOdds: odds },
    });
    await prisma.oddsSnapshot.create({ data: { selectionId: sel.id, odds, source: "pinnacle" } });
    return sel.id;
  }

  const sel1x2 = await seedMarket("h2h", MarketType.ONE_X_TWO, null, "home", "Alpha FC", 2.0);
  const selDc = await seedMarket("double_chance", MarketType.DOUBLE_CHANCE, null, "home_or_draw", "Alpha FC or Draw", 1.5);
  const selOu25 = await seedMarket("totals:2.5", MarketType.OVER_UNDER, 2.5, "over", "Over 2.5", 1.9);
  const selOu3 = await seedMarket("totals:3", MarketType.OVER_UNDER, 3, "over", "Over 3", 1.95);
  const selBtts = await seedMarket("btts", MarketType.BTTS, null, "yes", "Yes", 1.8);

  await compiler.compileEventOdds(eventId);

  async function placeSingle(selectionId: string, tag: string): Promise<{ betSlipId: string; odds: number }> {
    const item = await oddsQuery.getSelectionOdds(selectionId);
    const acceptedOdds = item?.compiledOdds ?? "1.50";
    const slip = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: `grade_bet_${tag}_${rand}`,
    });
    return { betSlipId: slip.betSlipId, odds: Number(acceptedOdds) };
  }

  const b1x2 = await placeSingle(sel1x2, "1x2");
  const bDc = await placeSingle(selDc, "dc");
  const bOu25 = await placeSingle(selOu25, "ou25");
  const bOu3 = await placeSingle(selOu3, "ou3");
  const bBtts = await placeSingle(selBtts, "btts");

  const balanceBefore = Number((await walletService.getBalance(userId)).availableAmount);

  // Record the MatchResult (the single result source) and settle via grade().
  const summary = await settlement.recordResultAndSettle(eventId, { homeScore: 2, awayScore: 1 });
  assert.equal(summary.betsProcessed, 5, "all five single bets settled");

  // MatchResult persisted as the result source
  const mr = await prisma.matchResult.findUnique({
    where: { sportKey_externalId: { sportKey: sport.slug, externalId: event.externalId! } },
  });
  assert.ok(mr && mr.homeScore === 2 && mr.awayScore === 1, "MatchResult recorded with the final score");

  async function legStatus(betSlipId: string): Promise<string> {
    const leg = await prisma.betLeg.findFirst({ where: { betSlipId } });
    return leg!.status;
  }
  async function slip(betSlipId: string) {
    return prisma.betSlip.findUnique({ where: { id: betSlipId } });
  }
  async function winCredit(betSlipId: string): Promise<number> {
    const e = await prisma.ledgerEntry.findFirst({ where: { betSlipId, type: "BET_WIN_CREDIT" } });
    return e ? Number(e.amount) : 0;
  }
  async function refund(betSlipId: string): Promise<number> {
    const e = await prisma.ledgerEntry.findFirst({ where: { betSlipId, type: "BET_REFUND" } });
    return e ? Number(e.amount) : 0;
  }

  await t.test("SG-1: 1X2 home WON + win credit (folded into grade dispatch)", async () => {
    assert.equal(await legStatus(b1x2.betSlipId), "WON");
    const s = await slip(b1x2.betSlipId);
    assert.equal(s!.status, "WON");
    const expected = calculateKenyaTax(100, b1x2.odds).netPayout;
    assert.equal((await winCredit(b1x2.betSlipId)).toFixed(2), expected.toFixed(2));
  });

  await t.test("SG-2: Double Chance home_or_draw WON + win credit", async () => {
    assert.equal(await legStatus(bDc.betSlipId), "WON");
    const expected = calculateKenyaTax(100, bDc.odds).netPayout;
    assert.equal((await winCredit(bDc.betSlipId)).toFixed(2), expected.toFixed(2));
  });

  await t.test("SG-3: Over/Under 2.5 over WON (total 3) + win credit", async () => {
    assert.equal(await legStatus(bOu25.betSlipId), "WON");
    const expected = calculateKenyaTax(100, bOu25.odds).netPayout;
    assert.equal((await winCredit(bOu25.betSlipId)).toFixed(2), expected.toFixed(2));
  });

  await t.test("SG-4: Over/Under integer line 3 lands on total 3 → VOID + stake refund (push)", async () => {
    assert.equal(await legStatus(bOu3.betSlipId), "VOID");
    const s = await slip(bOu3.betSlipId);
    assert.equal(s!.status, "VOID");
    assert.equal((await refund(bOu3.betSlipId)).toFixed(2), "100.00", "stake refunded on push");
    assert.equal(await winCredit(bOu3.betSlipId), 0, "no win credit on a push");
  });

  await t.test("SG-5: BTTS yes WON (2–1) + win credit", async () => {
    assert.equal(await legStatus(bBtts.betSlipId), "WON");
    const expected = calculateKenyaTax(100, bBtts.odds).netPayout;
    assert.equal((await winCredit(bBtts.betSlipId)).toFixed(2), expected.toFixed(2));
  });

  await t.test("SG-6: wallet delta = winning payouts + push refund (exact)", async () => {
    const balanceAfter = Number((await walletService.getBalance(userId)).availableAmount);
    const wins = [b1x2, bDc, bOu25, bBtts].reduce((sum, b) => sum + calculateKenyaTax(100, b.odds).netPayout, 0);
    const expectedDelta = wins + 100; // + push refund
    assert.equal((balanceAfter - balanceBefore).toFixed(2), expectedDelta.toFixed(2));
  });
});
