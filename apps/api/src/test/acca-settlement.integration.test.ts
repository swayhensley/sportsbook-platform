/**
 * Accumulator settlement tests.
 *
 * Integration tests (A–D) run against real Postgres and verify that multi-event
 * accas only settle when the LAST event resolves, and that losing/voided legs
 * are handled correctly across events.
 *
 * Unit tests (E–G) use mocks to verify per-bet evaluation logic in isolation.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { SettlementService } from "../services/settlement.service.js";
import { calculateKenyaTax } from "../services/bet.service.js";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService } from "../services/bet.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import {
  prisma,
  EventStatus,
  MarketStatus,
  SelectionStatus,
} from "@repo/db";

// ── Shared seed helper ────────────────────────────────────────────────────────

async function seedEvent(
  sportId: string,
  competitionId: string,
  rand: string,
  suffix: string
) {
  const event = await prisma.sportEvent.create({
    data: {
      sportId,
      competitionId,
      externalId: `acca_event_${rand}_${suffix}`,
      name: `Alpha FC vs Beta FC (${suffix})`,
      homeName: "Alpha FC",
      awayName: "Beta FC",
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      status: EventStatus.SCHEDULED,
    },
  });

  const market = await prisma.market.create({
    data: {
      eventId: event.id,
      providerMarketId: `h2h_${suffix}`,
      name: "Match Winner",
      status: MarketStatus.OPEN,
    },
  });

  const selection = await prisma.selection.create({
    data: {
      marketId: market.id,
      providerSelectionId: `home_${suffix}`,
      name: "Alpha FC",
      status: SelectionStatus.ACTIVE,
      currentOdds: 2.0,
    },
  });

  await prisma.oddsSnapshot.createMany({
    data: [{ selectionId: selection.id, odds: 2.0, source: "pinnacle" }],
  });

  return { event, market, selection };
}

// ── A–D: integration against real Postgres ────────────────────────────────────

test("Acca settlement integration (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService();
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();
  // No queue — settleBet() runs synchronously after each gradeLegsForEvent()
  const settlementService = new SettlementService({ redis: null, queue: null });

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  let testUserId = "";
  let testSportId = "";
  let testCompetitionId = "";
  const testEventIds: string[] = [];
  let testBetSlipId = "";

  const cleanup = async () => {
    if (!testUserId) return;
    try {
      await prisma.betLeg.deleteMany({ where: { betSlip: { userId: testUserId } } });
      await prisma.betSlip.deleteMany({ where: { userId: testUserId } });
      await prisma.ledgerEntry.deleteMany({ where: { userId: testUserId } });
      await prisma.userSession.deleteMany({ where: { userId: testUserId } });
      await prisma.userProfile.deleteMany({ where: { userId: testUserId } });
      await prisma.wallet.deleteMany({ where: { userId: testUserId } });
      await prisma.user.deleteMany({ where: { id: testUserId } });

      for (const eventId of testEventIds) {
        await prisma.oddsSnapshot.deleteMany({
          where: { selection: { market: { eventId } } },
        });
        await prisma.selection.deleteMany({ where: { market: { eventId } } });
        await prisma.market.deleteMany({ where: { eventId } });
        await prisma.sportEvent.deleteMany({ where: { id: eventId } });
      }
      if (testCompetitionId) {
        await prisma.competition.deleteMany({ where: { id: testCompetitionId } });
      }
      if (testSportId) {
        await prisma.sport.deleteMany({ where: { id: testSportId } });
      }
    } catch (err) {
      console.error("[acca-integration cleanup]", err);
    }
  };

  t.after(cleanup);

  // ── Shared setup: register user, fund wallet, seed 3 events, place acca ──

  await t.test("A — 3-event acca stays ACCEPTED after event 1 settles", async () => {
    // Register + fund
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `0733${rand}`,
      password: "Acca123!",
      email: `acca_${rand}@sportsbook.example`,
      firstName: "Acca",
      lastName: "Test",
    });
    testUserId = reg.user.id;

    await walletService.credit({
      userId: testUserId,
      amount: 500,
      type: "DEPOSIT",
      idempotencyKey: `acca_deposit_${rand}`,
      reference: "ACCA_TEST_FUNDING",
    });

    // Seed sport
    const sport = await prisma.sport.create({
      data: {
        externalId: `acca_sport_${rand}`,
        name: "Acca Soccer",
        slug: `acca-soccer-${rand}`,
      },
    });
    testSportId = sport.id;

    const comp = await prisma.competition.create({
      data: {
        sportId: sport.id,
        externalId: `acca_comp_${rand}`,
        name: "Acca League",
      },
    });
    testCompetitionId = comp.id;

    // Seed 3 events
    const [e1, e2, e3] = await Promise.all([
      seedEvent(sport.id, comp.id, rand, "e1"),
      seedEvent(sport.id, comp.id, rand, "e2"),
      seedEvent(sport.id, comp.id, rand, "e3"),
    ]);
    testEventIds.push(e1.event.id, e2.event.id, e3.event.id);

    // Compile odds for all events
    await Promise.all([
      compilerService.compileEventOdds(e1.event.id),
      compilerService.compileEventOdds(e2.event.id),
      compilerService.compileEventOdds(e3.event.id),
    ]);

    // Fetch compiled odds for each selection
    const [o1, o2, o3] = await Promise.all([
      oddsQueryService.getSelectionOdds(e1.selection.id),
      oddsQueryService.getSelectionOdds(e2.selection.id),
      oddsQueryService.getSelectionOdds(e3.selection.id),
    ]);

    // Place 3-leg MULTI bet
    const slip = await betService.placeBet(testUserId, {
      type: "MULTI",
      stakeAmount: "100.00",
      selections: [
        { selectionId: e1.selection.id, acceptedOdds: o1?.compiledOdds ?? "2.0" },
        { selectionId: e2.selection.id, acceptedOdds: o2?.compiledOdds ?? "2.0" },
        { selectionId: e3.selection.id, acceptedOdds: o3?.compiledOdds ?? "2.0" },
      ],
      idempotencyKey: `acca_bet_${rand}`,
    });
    testBetSlipId = slip.betSlipId;

    const balanceBefore = await walletService.getBalance(testUserId);

    // Settle event 1 only — bet should remain ACCEPTED, wallet unchanged
    const result1 = await settlementService.settleEvent({
      eventId: e1.event.id,
      selections: [{ selectionId: e1.selection.id, outcome: "WON" }],
    });

    assert.equal(result1.betsProcessed, 1, "1 bet affected by event 1");
    assert.equal(result1.results[0]!.outcome, "PARTIAL", "bet not yet settled");

    const betAfter1 = await prisma.betSlip.findUnique({ where: { id: testBetSlipId } });
    assert.equal(betAfter1?.status, "ACCEPTED", "bet stays ACCEPTED after event 1");

    const balanceAfter1 = await walletService.getBalance(testUserId);
    assert.equal(
      Number(balanceBefore.availableAmount).toFixed(2),
      Number(balanceAfter1.availableAmount).toFixed(2),
      "no wallet movement after event 1"
    );

    const creditsAfter1 = await prisma.ledgerEntry.findMany({
      where: { userId: testUserId, type: "BET_WIN_CREDIT" },
    });
    assert.equal(creditsAfter1.length, 0, "no BET_WIN_CREDIT after event 1");
  });

  await t.test("B — bet still ACCEPTED after event 2 settles", async () => {
    const e2Id = testEventIds[1]!;
    // Resolve the selection for event 2: need to find it
    const e2Market = await prisma.market.findFirst({ where: { eventId: e2Id } });
    const e2Sel = await prisma.selection.findFirst({ where: { marketId: e2Market!.id } });

    const balanceBefore = await walletService.getBalance(testUserId);

    const result2 = await settlementService.settleEvent({
      eventId: e2Id,
      selections: [{ selectionId: e2Sel!.id, outcome: "WON" }],
    });

    assert.equal(result2.betsProcessed, 1, "1 bet affected by event 2");
    assert.equal(result2.results[0]!.outcome, "PARTIAL", "still not settled");

    const betAfter2 = await prisma.betSlip.findUnique({ where: { id: testBetSlipId } });
    assert.equal(betAfter2?.status, "ACCEPTED", "bet stays ACCEPTED after event 2");

    const balanceAfter2 = await walletService.getBalance(testUserId);
    assert.equal(
      Number(balanceBefore.availableAmount).toFixed(2),
      Number(balanceAfter2.availableAmount).toFixed(2),
      "no wallet movement after event 2"
    );

    const creditsAfter2 = await prisma.ledgerEntry.findMany({
      where: { userId: testUserId, type: "BET_WIN_CREDIT" },
    });
    assert.equal(creditsAfter2.length, 0, "no BET_WIN_CREDIT after event 2");
  });

  await t.test("C — bet WON and wallet credited once after event 3 settles", async () => {
    const e3Id = testEventIds[2]!;
    const e3Market = await prisma.market.findFirst({ where: { eventId: e3Id } });
    const e3Sel = await prisma.selection.findFirst({ where: { marketId: e3Market!.id } });

    const balanceBefore = await walletService.getBalance(testUserId);

    const result3 = await settlementService.settleEvent({
      eventId: e3Id,
      selections: [{ selectionId: e3Sel!.id, outcome: "WON" }],
    });

    assert.equal(result3.betsProcessed, 1, "1 bet affected by event 3");
    assert.equal(result3.results[0]!.outcome, "WON", "bet WON after final event");
    assert.ok(result3.results[0]!.payout, "payout must be set");

    const betFinal = await prisma.betSlip.findUnique({ where: { id: testBetSlipId } });
    assert.equal(betFinal?.status, "WON", "BetSlip status is WON");
    assert.ok(betFinal?.settledAt, "settledAt set");
    assert.ok(betFinal?.settledPayout, "settledPayout set");

    // Exactly one player-side BET_WIN_CREDIT (win posts a player+operator pair).
    const credits = await prisma.ledgerEntry.findMany({
      where: { userId: testUserId, type: "BET_WIN_CREDIT", walletId: { not: null } },
    });
    assert.equal(credits.length, 1, "exactly one player-side BET_WIN_CREDIT");
    assert.equal(credits[0]!.betSlipId, testBetSlipId, "betSlipId FK correct");

    // Wallet increase matches settledPayout
    const balanceAfter = await walletService.getBalance(testUserId);
    const credited = Number(balanceAfter.availableAmount) - Number(balanceBefore.availableAmount);
    assert.ok(credited > 0, "wallet credited");
    assert.equal(
      credited.toFixed(2),
      Number(betFinal!.settledPayout).toFixed(2),
      "wallet increase equals settledPayout"
    );

    // Payout must equal calculateKenyaTax(stake, product-of-leg-odds).
    // Use the actual betLeg.odds values from the DB — the odds compiler may
    // adjust raw currentOdds (e.g. single-selection markets get odds ≈ 1.01),
    // so we cannot hardcode 2.0 × 2.0 × 2.0 here.
    const legs = await prisma.betLeg.findMany({ where: { betSlipId: testBetSlipId } });
    const actualAccaOdds = legs.reduce((prod: number, l: any) => prod * Number(l.odds), 1.0);
    const { netPayout } = calculateKenyaTax(100, actualAccaOdds);
    assert.equal(credited.toFixed(2), netPayout.toFixed(2), "payout matches calculateKenyaTax(stake, product-of-leg-odds)");
  });

  await t.test("D — 3-event acca with one losing leg → bet LOST, no credit", async () => {
    // Re-use the same user but place a fresh bet with a new idempotency key.
    // We need a NEW set of events (re-using the same events would find the bet
    // from test A-C which is already WON). Create 3 fresh events.
    const rand2 = `${rand}d`;

    const [f1, f2, f3] = await Promise.all([
      seedEvent(testSportId, testCompetitionId, rand2, "f1"),
      seedEvent(testSportId, testCompetitionId, rand2, "f2"),
      seedEvent(testSportId, testCompetitionId, rand2, "f3"),
    ]);
    testEventIds.push(f1.event.id, f2.event.id, f3.event.id);

    await Promise.all([
      compilerService.compileEventOdds(f1.event.id),
      compilerService.compileEventOdds(f2.event.id),
      compilerService.compileEventOdds(f3.event.id),
    ]);
    const [oo1, oo2, oo3] = await Promise.all([
      oddsQueryService.getSelectionOdds(f1.selection.id),
      oddsQueryService.getSelectionOdds(f2.selection.id),
      oddsQueryService.getSelectionOdds(f3.selection.id),
    ]);

    const lostSlip = await betService.placeBet(testUserId, {
      type: "MULTI",
      stakeAmount: "50.00",
      selections: [
        { selectionId: f1.selection.id, acceptedOdds: oo1?.compiledOdds ?? "2.0" },
        { selectionId: f2.selection.id, acceptedOdds: oo2?.compiledOdds ?? "2.0" },
        { selectionId: f3.selection.id, acceptedOdds: oo3?.compiledOdds ?? "2.0" },
      ],
      idempotencyKey: `acca_lost_bet_${rand}`,
    });

    const balanceBefore = await walletService.getBalance(testUserId);

    // Event 1: leg LOST — bet should be marked LOST immediately
    const rLost = await settlementService.settleEvent({
      eventId: f1.event.id,
      selections: [{ selectionId: f1.selection.id, outcome: "LOST" }],
    });

    assert.equal(rLost.results[0]!.outcome, "LOST", "bet LOST as soon as one leg fails");

    const lostBet = await prisma.betSlip.findUnique({ where: { id: lostSlip.betSlipId } });
    assert.equal(lostBet?.status, "LOST", "BetSlip status is LOST");

    // No credit issued
    const lostCredits = await prisma.ledgerEntry.findMany({
      where: { userId: testUserId, betSlipId: lostSlip.betSlipId, type: "BET_WIN_CREDIT" },
    });
    assert.equal(lostCredits.length, 0, "no BET_WIN_CREDIT for lost acca");

    // Wallet unchanged
    const balanceAfter = await walletService.getBalance(testUserId);
    assert.equal(
      Number(balanceBefore.availableAmount).toFixed(2),
      Number(balanceAfter.availableAmount).toFixed(2),
      "wallet unchanged after losing acca"
    );
  });
});

// ── Unit test helpers ─────────────────────────────────────────────────────────

type LegStatus = "OPEN" | "WON" | "LOST" | "VOID";

function makeMultiLegSlip(
  id: string,
  legs: Array<{
    id: string;
    selectionId: string;
    odds: number;
    eventId: string;
    status?: LegStatus;
  }>
) {
  return {
    id,
    userId: "user-acca",
    stakeAmount: 100,
    potentialPayout: 999,
    status: "ACCEPTED",
    legs: legs.map((l) => ({
      id: l.id,
      selectionId: l.selectionId,
      odds: l.odds,
      status: l.status ?? "OPEN",
      selection: { market: { eventId: l.eventId } },
    })),
  };
}

/**
 * Shared-legStatusMap mock (same pattern as in settlement.integration.test.ts).
 * Supports multiple $transaction calls — state persists across calls.
 */
function makeAccaMockDb(slip: ReturnType<typeof makeMultiLegSlip>) {
  const legStatusMap = new Map<string, LegStatus>(
    slip.legs.map((l) => [l.id, l.status as LegStatus])
  );

  function currentLegs() {
    return slip.legs.map((l) => ({
      ...l,
      status: legStatusMap.get(l.id) ?? (l.status as LegStatus),
    }));
  }

  function currentSlip() {
    return { ...slip, legs: currentLegs() };
  }

  function makeTx() {
    return {
      betSlip: {
        findUnique: async () => currentSlip(),
        update: async ({ data }: any) => data,
      },
      betLeg: {
        update: async ({ where, data }: any) => {
          legStatusMap.set(where.id, data.status);
          return { id: where.id, ...data };
        },
        findMany: async () => currentLegs(),
      },
      // Void refund looks up the placement group for metadata.reversalOf — no
      // placement entry in this mock, so the link is null.
      ledgerEntry: { findFirst: async () => null },
    };
  }

  return {
    betSlip: {
      findMany: async (query: any) => {
        // Respect status filter (simulates Prisma WHERE status IN [...])
        const allowed = query?.where?.status?.in ?? ["ACCEPTED", "PENDING"];
        if (!allowed.includes(currentSlip().status)) return [];
        // Respect eventId filter (simulates WHERE legs.some(market.eventId = X))
        const filterEventId = query?.where?.legs?.some?.selection?.market?.eventId;
        if (filterEventId) {
          const hasLeg = currentLegs().some(
            (l) => l.selection.market.eventId === filterEventId
          );
          if (!hasLeg) return [];
        }
        return [slip];
      },
      findUnique: async () => currentSlip(),
    },
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(makeTx()),
  };
}

function makeAccaMockWallet() {
  const calls: Array<{ amount: number; type: string }> = [];
  return {
    calls,
    // Void refund posts a double-entry pair (ADR-0003 Phase B); win payout posts an
    // N-entry group (issue #62 tax routing). Legacy single-entry credit retained for
    // any other caller; all tracked in the same `calls` array.
    credit: async (params: { amount: number; type: string }, _tx: unknown) => {
      calls.push(params);
    },
    postDoubleEntry: async (params: { amount: number; type: string }, _tx: unknown) => {
      calls.push(params);
    },
    postLedgerGroup: async (
      params: { entries: Array<{ target: { kind: string }; amount: number; type: string }> },
      _tx: unknown
    ) => {
      const playerEntry = params.entries.find((e) => e.target.kind === "WALLET")!;
      calls.push({ amount: playerEntry.amount, type: playerEntry.type });
    },
  };
}

// ── E: multi-event acca — partial (one open leg) returns PARTIAL ──────────────

test("E — settleEvent for event 1 of 3 returns PARTIAL, no credit", async () => {
  const slip = makeMultiLegSlip("acca-slip-1", [
    { id: "leg-1", selectionId: "sel-1", odds: 2.0, eventId: "event-1" },
    { id: "leg-2", selectionId: "sel-2", odds: 2.0, eventId: "event-2" },
    { id: "leg-3", selectionId: "sel-3", odds: 2.0, eventId: "event-3" },
  ]);
  const wallet = makeAccaMockWallet();

  const service = new SettlementService({
    db: makeAccaMockDb(slip),
    walletService: wallet as any,
    redis: null,
    queue: null,
  });

  const result = await service.settleEvent({
    eventId: "event-1",
    selections: [{ selectionId: "sel-1", outcome: "WON" }],
  });

  assert.equal(result.results[0]!.outcome, "PARTIAL", "not ready — 2 legs still OPEN");
  assert.equal(wallet.calls.length, 0, "no credit while legs are pending");
});

// ── F: multi-event acca — all 3 events settle WON → payout = product of odds ──

test("F — 3-event acca settles WON with correct accumulated payout", async () => {
  const odds1 = 2.0, odds2 = 1.5, odds3 = 3.0;
  const slip = makeMultiLegSlip("acca-slip-2", [
    { id: "leg-1", selectionId: "sel-1", odds: odds1, eventId: "event-1" },
    { id: "leg-2", selectionId: "sel-2", odds: odds2, eventId: "event-2" },
    { id: "leg-3", selectionId: "sel-3", odds: odds3, eventId: "event-3" },
  ]);
  const wallet = makeAccaMockWallet();
  const db = makeAccaMockDb(slip);

  const service = new SettlementService({
    db,
    walletService: wallet as any,
    redis: null,
    queue: null,
  });

  // Settle all three events in sequence
  const r1 = await service.settleEvent({
    eventId: "event-1",
    selections: [{ selectionId: "sel-1", outcome: "WON" }],
  });
  assert.equal(r1.results[0]!.outcome, "PARTIAL");
  assert.equal(wallet.calls.length, 0);

  const r2 = await service.settleEvent({
    eventId: "event-2",
    selections: [{ selectionId: "sel-2", outcome: "WON" }],
  });
  assert.equal(r2.results[0]!.outcome, "PARTIAL");
  assert.equal(wallet.calls.length, 0);

  const r3 = await service.settleEvent({
    eventId: "event-3",
    selections: [{ selectionId: "sel-3", outcome: "WON" }],
  });
  assert.equal(r3.results[0]!.outcome, "WON", "settled on final event");
  assert.equal(wallet.calls.length, 1, "exactly one credit");
  assert.equal(wallet.calls[0]!.type, "BET_WIN_CREDIT");

  const { netPayout } = calculateKenyaTax(100, odds1 * odds2 * odds3);
  assert.equal(
    wallet.calls[0]!.amount.toFixed(2),
    netPayout.toFixed(2),
    "payout = product of all leg odds via calculateKenyaTax"
  );
});

// ── G: duplicate settleBet call on already-WON bet → SKIPPED ─────────────────

test("G — duplicate settleBet on an already-WON bet is a no-op", async () => {
  const slip = makeMultiLegSlip("acca-slip-dup", [
    { id: "leg-1", selectionId: "sel-1", odds: 2.0, eventId: "event-1", status: "WON" },
  ]);
  // Force the slip status to WON
  (slip as any).status = "WON";

  const wallet = makeAccaMockWallet();

  const service = new SettlementService({
    db: makeAccaMockDb(slip),
    walletService: wallet as any,
    redis: null,
    queue: null,
  });

  const result = await service.settleBet("acca-slip-dup");
  assert.equal(result.outcome, "SKIPPED", "already-won bet is SKIPPED");
  assert.equal(wallet.calls.length, 0, "no credit on duplicate call");
});
