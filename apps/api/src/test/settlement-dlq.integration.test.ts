/**
 * Settlement DLQ test suite — B-10 regression guard (real Postgres).
 *
 * Proves a settlement that exhausts retries is never silently lost:
 *  SD-1 — final-failure handler writes a SettlementDlqEntry only after retries
 *         are exhausted (attemptsMade >= max), with the right betSlipId.
 *  SD-2 — an earlier attempt (retries remain) writes NO entry.
 *  SD-3 — the retry path re-processes the DLQ'd bet: it leaves ACCEPTED and
 *         settles (WON), wallet credited, and the entry is marked resolved.
 *
 * The SETTLE_BET worker's failure path is exercised directly via the exported
 * recordSettleBetFinalFailure() — platformQueue is null under NODE_ENV=test
 * (the T-03 guard), so we test the DLQ-write/retry logic against real Postgres
 * rather than through the global queue.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import {
  prisma,
  EventStatus,
  MarketStatus,
  SelectionStatus,
  BetLegStatus,
} from "@repo/db";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService } from "../services/bet.service.js";
import { SettlementDlqService } from "../services/settlement-dlq.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { recordSettleBetFinalFailure } from "../workers/settle-bet.worker.js";

test("Settlement DLQ integration (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService();
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();
  const dlqService = new SettlementDlqService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  let testUserId = "";
  let testEventId = "";
  let testSportId = "";
  let testCompetitionId = "";
  let testSelectionId = "";
  let testBetSlipId = "";

  t.after(async () => {
    if (!testUserId) return;
    try {
      await prisma.settlementDlqEntry.deleteMany({ where: { betSlipId: testBetSlipId } });
      await prisma.betLeg.deleteMany({ where: { betSlip: { userId: testUserId } } });
      await prisma.betSlip.deleteMany({ where: { userId: testUserId } });
      await prisma.ledgerEntry.deleteMany({ where: { userId: testUserId } });
      await prisma.userSession.deleteMany({ where: { userId: testUserId } });
      await prisma.userProfile.deleteMany({ where: { userId: testUserId } });
      await prisma.wallet.deleteMany({ where: { userId: testUserId } });
      await prisma.user.deleteMany({ where: { id: testUserId } });
      if (testEventId) {
        await prisma.oddsSnapshot.deleteMany({
          where: { selection: { market: { eventId: testEventId } } },
        });
        await prisma.selection.deleteMany({ where: { market: { eventId: testEventId } } });
        await prisma.market.deleteMany({ where: { eventId: testEventId } });
        await prisma.sportEvent.deleteMany({ where: { id: testEventId } });
      }
      if (testCompetitionId) await prisma.competition.deleteMany({ where: { id: testCompetitionId } });
      if (testSportId) await prisma.sport.deleteMany({ where: { id: testSportId } });
    } catch (err) {
      console.error("[settlement-dlq cleanup]", err);
    }
  });

  // ── Setup: user + funded wallet + event + ACCEPTED bet, leg graded WON ────────
  // Simulates the real-world stuck state: gradeLegsForEvent() committed the leg
  // grade, but settleBet() then failed every retry, leaving the slip ACCEPTED.

  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone: `0799${rand}`,
    password: "Dlq123!@#",
    email: `dlq_${rand}@sportsbook.example`,
    firstName: "Dlq",
    lastName: "Test",
  });
  testUserId = reg.user.id;

  await walletService.credit({
    userId: testUserId,
    amount: 1000,
    type: "DEPOSIT",
    idempotencyKey: `dlq_deposit_${rand}`,
    reference: "DLQ_TEST_FUNDING",
  });

  const sport = await prisma.sport.create({
    data: { externalId: `dlq_sport_${rand}`, name: "DLQ Soccer", slug: `dlq-soccer-${rand}` },
  });
  testSportId = sport.id;

  const comp = await prisma.competition.create({
    data: { sportId: sport.id, externalId: `dlq_comp_${rand}`, name: "DLQ League" },
  });
  testCompetitionId = comp.id;

  const event = await prisma.sportEvent.create({
    data: {
      sportId: sport.id,
      competitionId: comp.id,
      externalId: `dlq_event_${rand}`,
      name: "DLQ FC vs Retry FC",
      homeName: "DLQ FC",
      awayName: "Retry FC",
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      status: EventStatus.SCHEDULED,
    },
  });
  testEventId = event.id;

  const market = await prisma.market.create({
    data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", status: MarketStatus.OPEN },
  });

  const selection = await prisma.selection.create({
    data: {
      marketId: market.id,
      providerSelectionId: "home",
      name: "DLQ FC",
      status: SelectionStatus.ACTIVE,
      currentOdds: 2.5,
    },
  });
  testSelectionId = selection.id;

  await prisma.oddsSnapshot.createMany({
    data: [{ selectionId: selection.id, odds: 2.5, source: "pinnacle" }],
  });
  await compilerService.compileEventOdds(testEventId);

  const oddsItem = await oddsQueryService.getSelectionOdds(testSelectionId);
  const acceptedOdds = oddsItem?.compiledOdds ?? "2.5";

  const slip = await betService.placeBet(testUserId, {
    type: "SINGLE",
    stakeAmount: "100.00",
    selections: [{ selectionId: testSelectionId, acceptedOdds }],
    idempotencyKey: `dlq_bet_${rand}`,
  });
  testBetSlipId = slip.betSlipId;

  // Grade the leg WON but leave the slip ACCEPTED (settleBet "failed").
  await prisma.betLeg.updateMany({
    where: { betSlipId: testBetSlipId },
    data: { status: BetLegStatus.WON, settledAt: new Date() },
  });

  const job = {
    id: `settle-bet-${testBetSlipId}-${testEventId}`,
    name: "SETTLE_BET",
    data: { betId: testBetSlipId },
    attemptsMade: 3,
    opts: { attempts: 3 },
  };

  // ── SD-2: retries remain → no DLQ entry ──────────────────────────────────────
  await t.test("SD-2 — earlier attempt (retries remain) writes no DLQ entry", async () => {
    const wrote = await recordSettleBetFinalFailure(
      { ...job, attemptsMade: 1 },
      new Error("transient settle failure"),
      dlqService
    );
    assert.equal(wrote, false, "must not write a DLQ entry before retries are exhausted");
    const rows = await prisma.settlementDlqEntry.findMany({ where: { betSlipId: testBetSlipId } });
    assert.equal(rows.length, 0, "no DLQ row should exist yet");
  });

  // ── SD-1: final failure → DLQ entry written with right betSlipId ─────────────
  await t.test("SD-1 — final failure writes a SettlementDlqEntry with the right betSlipId", async () => {
    const wrote = await recordSettleBetFinalFailure(
      job,
      new Error("settle failed after all attempts"),
      dlqService
    );
    assert.equal(wrote, true, "final failure must write a DLQ entry");

    const entry = await prisma.settlementDlqEntry.findFirst({
      where: { betSlipId: testBetSlipId },
    });
    assert.ok(entry, "SettlementDlqEntry row must exist in Postgres");
    assert.equal(entry.betSlipId, testBetSlipId, "betSlipId must match the stuck bet");
    assert.equal(entry.attemptsMade, 3);
    assert.equal(entry.failureReason, "settle failed after all attempts");
    assert.equal(entry.resolvedAt, null, "new entry must be unresolved");

    // The bet is still stuck in ACCEPTED at this point — the silent-loss state.
    const stuck = await prisma.betSlip.findUnique({ where: { id: testBetSlipId } });
    assert.equal(stuck!.status, "ACCEPTED", "bet is still ACCEPTED before retry");
  });

  // ── SD-3: retry re-processes the bet → leaves ACCEPTED, settles, entry resolved ─
  await t.test("SD-3 — retry settles the bet (leaves ACCEPTED) and resolves the entry", async () => {
    const entry = await prisma.settlementDlqEntry.findFirst({
      where: { betSlipId: testBetSlipId, resolvedAt: null },
    });
    assert.ok(entry, "an unresolved entry must exist to retry");

    const balanceBefore = await walletService.getBalance(testUserId);

    const result = await dlqService.retry(entry.id);
    assert.equal(result.outcome, "WON", "retry must settle the bet as WON");
    assert.equal(result.resolved, true);

    // Bet has left ACCEPTED and is settled WON
    const settled = await prisma.betSlip.findUnique({ where: { id: testBetSlipId } });
    assert.equal(settled!.status, "WON", "bet must no longer be ACCEPTED");
    assert.ok(settled!.settledPayout, "settledPayout must be set");

    // Wallet credited the winnings
    const balanceAfter = await walletService.getBalance(testUserId);
    const credited = Number(balanceAfter.availableAmount) - Number(balanceBefore.availableAmount);
    assert.ok(credited > 0, "wallet must be credited on retry settlement");

    // DLQ entry is now resolved
    const resolved = await prisma.settlementDlqEntry.findUnique({ where: { id: entry.id } });
    assert.ok(resolved!.resolvedAt, "entry must be marked resolved after a successful retry");
  });
});
