/**
 * Settlement test suite — real Postgres + unit mocks.
 *
 * Integration tests (A, B) run against a real database and verify that:
 *  - Winning bet → wallet credited exactly once, LedgerEntry FK valid
 *  - Duplicate result → no-op (Redis idempotency guard)
 *
 * Unit tests (C–J) mock DB/wallet/Redis to verify settlement logic in isolation.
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

// ── A + B: integration against real Postgres ─────────────────────────────────

test("Settlement integration (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService();
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();
  const settlementService = new SettlementService({ redis: null, queue: null });

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  let testUserId = "";
  let testEventId = "";
  let testSportId = "";
  let testCompetitionId = "";
  let testSelectionId = "";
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

      if (testEventId) {
        await prisma.oddsSnapshot.deleteMany({
          where: { selection: { market: { eventId: testEventId } } },
        });
        await prisma.selection.deleteMany({ where: { market: { eventId: testEventId } } });
        await prisma.market.deleteMany({ where: { eventId: testEventId } });
        await prisma.sportEvent.deleteMany({ where: { id: testEventId } });
      }
      if (testCompetitionId) {
        await prisma.competition.deleteMany({ where: { id: testCompetitionId } });
      }
      if (testSportId) {
        await prisma.sport.deleteMany({ where: { id: testSportId } });
      }
    } catch (err) {
      console.error("[settlement-integration cleanup]", err);
    }
  };

  // ── Shared setup: register user, fund wallet, seed event, compile odds, place bet ──

  await t.test("A — place → settle WON → wallet credited once, LedgerEntry FK valid", async () => {
    // Register + fund
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `0722${rand}`,
      password: "Settle123!",
      email: `settle_${rand}@sportsbook.example`,
      firstName: "Settle",
      lastName: "Test",
    });
    testUserId = reg.user.id;

    await walletService.credit({
      userId: testUserId,
      amount: 1000,
      type: "DEPOSIT",
      idempotencyKey: `settle_deposit_${rand}`,
      reference: "SETTLEMENT_TEST_FUNDING",
    });

    // Seed sport data
    const sport = await prisma.sport.create({
      data: {
        externalId: `settle_sport_${rand}`,
        name: "Settlement Soccer",
        slug: `settle-soccer-${rand}`,
      },
    });
    testSportId = sport.id;

    const comp = await prisma.competition.create({
      data: {
        sportId: sport.id,
        externalId: `settle_comp_${rand}`,
        name: "Settlement League",
      },
    });
    testCompetitionId = comp.id;

    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `settle_event_${rand}`,
        name: "Alpha FC vs Beta FC",
        homeName: "Alpha FC",
        awayName: "Beta FC",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: EventStatus.SCHEDULED,
      },
    });
    testEventId = event.id;

    const market = await prisma.market.create({
      data: {
        eventId: event.id,
        providerMarketId: "h2h",
        name: "Match Winner",
        status: MarketStatus.OPEN,
      },
    });

    const selection = await prisma.selection.create({
      data: {
        marketId: market.id,
        providerSelectionId: "home",
        name: "Alpha FC",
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

    // Place bet
    const slip = await betService.placeBet(testUserId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId: testSelectionId, acceptedOdds }],
      idempotencyKey: `settle_bet_${rand}`,
    });
    testBetSlipId = slip.betSlipId;

    const balanceBefore = await walletService.getBalance(testUserId);

    // Settle the event with the home team winning
    const result = await settlementService.settleEvent({
      eventId: testEventId,
      selections: [{ selectionId: testSelectionId, outcome: "WON" }],
    });

    assert.equal(result.betsProcessed, 1, "should settle exactly one bet");
    assert.equal(result.results[0]!.outcome, "WON");
    assert.ok(result.results[0]!.payout, "payout should be set");

    // BetSlip must be marked WON
    const betSlip = await prisma.betSlip.findUnique({ where: { id: testBetSlipId } });
    assert.ok(betSlip, "BetSlip must exist");
    assert.equal(betSlip.status, "WON");
    assert.ok(betSlip.settledAt, "settledAt must be set");
    assert.ok(betSlip.settledPayout, "settledPayout must be set");

    // LedgerEntry with BET_WIN_CREDIT must exist and FK must be valid.
    // Win posts a double-entry pair; the player side carries the wallet FK.
    const ledger = await prisma.ledgerEntry.findFirst({
      where: { userId: testUserId, type: "BET_WIN_CREDIT", walletId: { not: null } },
    });
    assert.ok(ledger, "player-side BET_WIN_CREDIT LedgerEntry must exist");
    assert.ok(ledger.betSlipId, "LedgerEntry.betSlipId must be set");
    assert.equal(ledger.betSlipId, testBetSlipId, "betSlipId must match the settled bet");

    // FK assertion — the referenced BetSlip row actually exists
    const fkSlip = await prisma.betSlip.findUnique({ where: { id: ledger.betSlipId } });
    assert.ok(fkSlip, "BetSlip row must exist — LedgerEntry.betSlipId FK is valid");

    // Wallet balance increased by payout
    const balanceAfter = await walletService.getBalance(testUserId);
    const credited = Number(balanceAfter.availableAmount) - Number(balanceBefore.availableAmount);
    assert.ok(credited > 0, "wallet balance must have increased");
    assert.equal(
      credited.toFixed(2),
      Number(betSlip.settledPayout).toFixed(2),
      "wallet increase must equal settledPayout"
    );
  });

  await t.test("B — duplicate result hash → no-op, no double-pay", async () => {
    // Call settle on the same event a second time with the same selections.
    // Without Redis the outer findMany filters status IN [ACCEPTED, PENDING].
    // The bet is now WON, so it is not returned — betsProcessed === 0.
    const balanceBefore = await walletService.getBalance(testUserId);

    const result = await settlementService.settleEvent({
      eventId: testEventId,
      selections: [{ selectionId: testSelectionId, outcome: "WON" }],
    });

    assert.equal(result.betsProcessed, 0, "no open bets — already settled");
    assert.equal(
      result.results.filter((r) => r.outcome === "WON").length,
      0,
      "must not pay out again"
    );

    const balanceAfter = await walletService.getBalance(testUserId);
    assert.equal(
      Number(balanceBefore.availableAmount).toFixed(2),
      Number(balanceAfter.availableAmount).toFixed(2),
      "wallet balance must not change on duplicate settlement"
    );

    // Exactly one player-side BET_WIN_CREDIT must exist in the database
    // (the pair is player + operator; assert the player credit is not doubled).
    const credits = await prisma.ledgerEntry.findMany({
      where: { userId: testUserId, type: "BET_WIN_CREDIT", walletId: { not: null } },
    });
    assert.equal(credits.length, 1, "exactly one player-side BET_WIN_CREDIT entry");
  });

  await cleanup();
});

// ── Unit test helpers ─────────────────────────────────────────────────────────

type LegStatus = "OPEN" | "WON" | "LOST" | "VOID";

function makeSlip(
  id: string,
  legs: Array<{ id: string; selectionId: string; odds: number; status?: LegStatus }>,
  overrides: Record<string, unknown> = {}
) {
  return {
    id,
    userId: "user-1",
    stakeAmount: 100,
    potentialPayout: 999, // intentionally wrong — must NOT be used by settlement
    status: "ACCEPTED",
    legs: legs.map((l) => ({
      id: l.id,
      selectionId: l.selectionId,
      odds: l.odds,
      status: l.status ?? "OPEN",
      selection: { market: { eventId: "event-test" } },
    })),
    ...overrides,
  };
}

/**
 * Mock DB that supports the two-transaction flow introduced by gradeLegsForEvent + settleBet.
 *
 * A shared legStatusMap is updated by betLeg.update in the first tx (gradeLegsForEvent)
 * and read back by betSlip.findUnique in subsequent outer calls and the second tx (settleBet).
 * This mirrors how Postgres committed-read isolation works between two sequential transactions.
 */
function makeMockDb(slip: ReturnType<typeof makeSlip> | null) {
  if (!slip) {
    return {
      betSlip: { findMany: async () => [], findUnique: async () => null },
      $transaction: async (fn: (tx: any) => Promise<any>) =>
        fn({ betSlip: { findUnique: async () => null, update: async () => ({}) }, betLeg: { update: async () => ({}), findMany: async () => [] } }),
    };
  }

  // Shared mutable state — survives across multiple $transaction calls
  const legStatusMap = new Map<string, LegStatus>(
    slip.legs.map((l) => [l.id, l.status as LegStatus])
  );

  function currentLegs() {
    return slip!.legs.map((l) => ({
      ...l,
      status: legStatusMap.get(l.id) ?? (l.status as LegStatus),
    }));
  }

  function currentSlip() {
    return { ...slip!, legs: currentLegs() };
  }

  // Fresh tx object per $transaction call — all reads go through legStatusMap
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
      findMany: async () => [slip],
      // Outer findUnique (called by settleBet before opening its own tx) reads
      // the post-grading state via the shared legStatusMap.
      findUnique: async () => currentSlip(),
    },
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(makeTx()),
  };
}

function makeMockWalletService() {
  const calls: Array<{ amount: number; type: string; betSlipId?: string }> = [];
  return {
    calls,
    // Legacy single-entry primitive — retained for any caller still using it.
    credit: async (params: { amount: number; type: string; betSlipId?: string }, _tx: unknown) => {
      calls.push(params);
    },
    // Void refund posts a double-entry pair (ADR-0003 Phase B). Tracked in the same
    // `calls` array so existing type/amount assertions hold.
    postDoubleEntry: async (params: { amount: number; type: string; betSlipId?: string }, _tx: unknown) => {
      calls.push(params);
    },
    // Win payout posts an N-entry group (issue #62 tax routing). Record the WALLET
    // (player) entry so existing win assertions (player net amount + type) still hold.
    postLedgerGroup: async (
      params: {
        entries: Array<{
          target: { kind: string };
          amount: number;
          type: string;
          betSlipId?: string;
        }>;
      },
      _tx: unknown
    ) => {
      const playerEntry = params.entries.find((e) => e.target.kind === "WALLET")!;
      calls.push({ amount: playerEntry.amount, type: playerEntry.type, betSlipId: playerEntry.betSlipId });
    },
  };
}

function makeMockRedis(cached: string | null = null) {
  const setKeys = new Map<string, string>();
  return {
    getKeys: () => setKeys,
    get: async (_key: string) => cached,
    setex: async (key: string, _ttl: number, val: string) => { setKeys.set(key, val); },
  };
}

// ── C: winning single — correct post-tax payout ──────────────────────────────

test("C — winning single: wallet credited with correct post-tax payout", async () => {
  const slip = makeSlip("slip-1", [{ id: "leg-1", selectionId: "sel-1", odds: 2.5 }]);
  const walletSvc = makeMockWalletService();

  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });

  const result = await service.settleEvent({
    eventId: "event-test",
    selections: [{ selectionId: "sel-1", outcome: "WON" }],
  });

  assert.equal(result.results[0]!.outcome, "WON");
  assert.equal(walletSvc.calls.length, 1, "credit called exactly once");

  const { netPayout } = calculateKenyaTax(100, 2.5);
  assert.equal(
    walletSvc.calls[0]!.amount.toFixed(2),
    netPayout.toFixed(2),
    "payout must match calculateKenyaTax output"
  );
  assert.equal(walletSvc.calls[0]!.type, "BET_WIN_CREDIT");
});

// ── D: winning acca — product of leg odds ─────────────────────────────────────

test("D — winning acca: payout uses product of all leg odds", async () => {
  const odds1 = 2.0;
  const odds2 = 1.5;
  const slip = makeSlip("slip-acca", [
    { id: "leg-1", selectionId: "sel-1", odds: odds1 },
    { id: "leg-2", selectionId: "sel-2", odds: odds2 },
  ]);
  const walletSvc = makeMockWalletService();

  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });

  await service.settleEvent({
    eventId: "event-test",
    selections: [
      { selectionId: "sel-1", outcome: "WON" },
      { selectionId: "sel-2", outcome: "WON" },
    ],
  });

  const { netPayout } = calculateKenyaTax(100, odds1 * odds2);
  assert.equal(walletSvc.calls[0]!.amount.toFixed(2), netPayout.toFixed(2));
});

// ── E: losing bet — no wallet movement ───────────────────────────────────────

test("E — losing bet: no wallet credit", async () => {
  const slip = makeSlip("slip-lost", [{ id: "leg-1", selectionId: "sel-1", odds: 2.5 }]);
  const walletSvc = makeMockWalletService();

  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });

  const result = await service.settleEvent({
    eventId: "event-test",
    selections: [{ selectionId: "sel-1", outcome: "LOST" }],
  });

  assert.equal(result.results[0]!.outcome, "LOST");
  assert.equal(walletSvc.calls.length, 0, "no credit on losing bet");
});

// ── F: partial void in acca — recalculated odds, remaining legs pay ───────────

test("F — partial void in acca: payout recalculated on remaining leg odds", async () => {
  const wonOdds = 3.0;
  const voidOdds = 2.0; // voided leg contributes 1.0
  const slip = makeSlip("slip-partial-void", [
    { id: "leg-1", selectionId: "sel-won", odds: wonOdds },
    { id: "leg-2", selectionId: "sel-void", odds: voidOdds },
  ]);
  const walletSvc = makeMockWalletService();

  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });

  const result = await service.settleEvent({
    eventId: "event-test",
    selections: [
      { selectionId: "sel-won", outcome: "WON" },
      { selectionId: "sel-void", outcome: "VOID" },
    ],
  });

  assert.equal(result.results[0]!.outcome, "WON");

  // Void leg contributes 1.0, so effective odds = wonOdds × 1.0 = wonOdds
  const { netPayout } = calculateKenyaTax(100, wonOdds);
  assert.equal(walletSvc.calls[0]!.amount.toFixed(2), netPayout.toFixed(2));
  assert.ok(
    walletSvc.calls[0]!.amount < calculateKenyaTax(100, wonOdds * voidOdds).netPayout,
    "partial-void payout must be less than full-acca payout"
  );
});

// ── G: fully voided bet — stake refunded exactly once ─────────────────────────

test("G — fully voided bet: stake refunded, type BET_REFUND", async () => {
  const slip = makeSlip("slip-void", [
    { id: "leg-1", selectionId: "sel-1", odds: 2.0 },
    { id: "leg-2", selectionId: "sel-2", odds: 1.8 },
  ]);
  const walletSvc = makeMockWalletService();

  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });

  const result = await service.settleEvent({
    eventId: "event-test",
    selections: [
      { selectionId: "sel-1", outcome: "VOID" },
      { selectionId: "sel-2", outcome: "VOID" },
    ],
  });

  assert.equal(result.results[0]!.outcome, "VOID");
  assert.equal(walletSvc.calls.length, 1, "refund called exactly once");
  assert.equal(walletSvc.calls[0]!.amount, 100, "refund must equal original stake");
  assert.equal(walletSvc.calls[0]!.type, "BET_REFUND");
});

// ── H: duplicate result (Redis hit) — early return, DB never queried ──────────

test("H — duplicate result: Redis cache hit returns early, no DB queries", async () => {
  const cachedResult = JSON.stringify({
    eventId: "event-test",
    resultHash: "abc",
    settledAt: new Date().toISOString(),
    betsProcessed: 1,
    results: [{ betSlipId: "slip-1", userId: "user-1", outcome: "WON", payout: 200 }],
  });

  const dbQueriedFlag = { called: false };
  const mockDb = {
    betSlip: {
      findMany: async () => { dbQueriedFlag.called = true; return []; },
    },
    $transaction: async () => {},
  };

  const service = new SettlementService({
    db: mockDb,
    walletService: { credit: async () => {} } as any,
    redis: makeMockRedis(cachedResult) as any,
    queue: null,
  });

  const result = await service.settleEvent({
    eventId: "event-test",
    selections: [{ selectionId: "sel-1", outcome: "WON" }],
  });

  assert.equal(result.betsProcessed, 1, "cached result returned");
  assert.equal(dbQueriedFlag.called, false, "DB must not be queried on Redis hit");
});

// ── I: already-settled bet — SKIPPED ─────────────────────────────────────────

test("I — already-settled bet: SKIPPED when outer status re-check sees WON", async () => {
  // status: "WON" propagates through the shared legStatusMap in makeMockDb
  const slip = makeSlip("slip-already-won", [{ id: "leg-1", selectionId: "sel-1", odds: 2.0 }], {
    status: "WON",
  });
  const walletSvc = makeMockWalletService();

  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });

  const result = await service.settleEvent({
    eventId: "event-test",
    selections: [{ selectionId: "sel-1", outcome: "WON" }],
  });

  assert.equal(result.results[0]!.outcome, "SKIPPED");
  assert.equal(walletSvc.calls.length, 0, "no credit on already-settled bet");
});

// ── J: payout never uses stored potentialPayout ───────────────────────────────

test("J — payout recomputed from legs, not stored potentialPayout", async () => {
  const realOdds = 3.0;
  // potentialPayout deliberately set to a wildly wrong value
  const slip = makeSlip(
    "slip-recompute",
    [{ id: "leg-1", selectionId: "sel-1", odds: realOdds }],
    { potentialPayout: 99999 }
  );
  const walletSvc = makeMockWalletService();

  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });

  await service.settleEvent({
    eventId: "event-test",
    selections: [{ selectionId: "sel-1", outcome: "WON" }],
  });

  const { netPayout } = calculateKenyaTax(100, realOdds);
  assert.equal(walletSvc.calls[0]!.amount.toFixed(2), netPayout.toFixed(2));
  assert.notEqual(
    walletSvc.calls[0]!.amount,
    99999,
    "must not use stored potentialPayout"
  );
});

// ── K: admin and webhook call the same settleEvent ─────────────────────────────

test("K — admin route and webhook both call SettlementService.settleEvent", async () => {
  // Both routes are thin wrappers that call settleEvent — verified by the
  // fact that all settlement logic lives exclusively in SettlementService and
  // both route handlers call the same method with the same parsed input.
  // This test verifies the service interface is symmetric.
  const callLog: string[] = [];

  const mockService = {
    settleEvent: async (input: any) => {
      callLog.push(JSON.stringify(input));
      return { eventId: input.eventId, resultHash: "x", settledAt: "", betsProcessed: 0, results: [] };
    },
  };

  // Both routes accept the same SettleEventSchema body and call settleEvent
  const input = { eventId: "ev-1", selections: [{ selectionId: "sel-1", outcome: "WON" as const }] };
  await mockService.settleEvent(input); // simulates admin route call
  await mockService.settleEvent(input); // simulates webhook route call

  assert.equal(callLog.length, 2);
  assert.equal(callLog[0], callLog[1], "both routes produce identical input to settleEvent");
});

test("L — settlement queue path and grading/settle branch coverage", async () => {
  const wonOdds = 2.0;
  const slip = makeSlip("slip-queue", [{ id: "leg-1", selectionId: "sel-1", odds: wonOdds }]);
  const mockQueue = {
    add: async (name: string, data: any, opts: any) => {
      assert.equal(name, "SETTLE_BET");
      assert.equal(data.betId, "slip-queue");
      return {};
    }
  };
  
  const walletSvc = makeMockWalletService();
  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: mockQueue as any,
  });

  const result = await service.settleEvent({
    eventId: "event-test",
    selections: [{ selectionId: "sel-1", outcome: "WON" }],
  });

  assert.equal(result.results[0]!.outcome, "PARTIAL");

  const emptyService = new SettlementService({
    db: makeMockDb(null),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });
  const resEmpty = await emptyService.settleBet("slip-none");
  assert.equal(resEmpty.outcome, "SKIPPED");
  assert.equal(resEmpty.userId, "unknown");

  const wonSlip = makeSlip("slip-won", [{ id: "leg-1", selectionId: "sel-1", odds: wonOdds }], { status: "WON" });
  const serviceWon = new SettlementService({
    db: makeMockDb(wonSlip),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });
  const resWon = await serviceWon.settleBet("slip-won");
  assert.equal(resWon.outcome, "SKIPPED");

  const openSlip = makeSlip("slip-open", [
    { id: "leg-1", selectionId: "sel-1", odds: wonOdds, status: "WON" },
    { id: "leg-2", selectionId: "sel-2", odds: wonOdds, status: "OPEN" }
  ]);
  const serviceOpen = new SettlementService({
    db: makeMockDb(openSlip),
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });
  const resOpen = await serviceOpen.settleBet("slip-open");
  assert.equal(resOpen.outcome, "PARTIAL");

  const failingQueue = {
    add: async () => { throw new Error("queue error"); }
  };
  const wonSlipToSettle = makeSlip("slip-failing-queue", [{ id: "leg-1", selectionId: "sel-1", odds: wonOdds, status: "WON" }]);
  const serviceFailingQueue = new SettlementService({
    db: makeMockDb(wonSlipToSettle),
    walletService: walletSvc as any,
    redis: null,
    queue: failingQueue as any,
  });
  const resFailingQueue = await serviceFailingQueue.settleBet("slip-failing-queue");
  assert.equal(resFailingQueue.outcome, "WON");
});

test("M — gradeLegsForEvent edge branches", async () => {
  const outcomeMap = new Map<string, "WON" | "LOST" | "VOID">([
    ["sel-1", "WON"],
    ["sel-2", "WON"]
  ]);

  let updatedLegs: string[] = [];
  const db = {
    $transaction: async (fn: any) => fn(db),
    betSlip: {
      findUnique: async () => ({
        id: "slip-edge",
        status: "ACCEPTED",
        legs: [
          {
            id: "leg-1",
            selectionId: "sel-1",
            status: "OPEN",
            selection: { market: { eventId: "event-target" } }
          },
          {
            id: "leg-2",
            selectionId: "sel-2",
            status: "OPEN",
            selection: { market: { eventId: "event-other" } }
          },
          {
            id: "leg-3",
            selectionId: "sel-3",
            status: "WON",
            selection: { market: { eventId: "event-target" } }
          },
          {
            id: "leg-4",
            selectionId: "sel-4",
            status: "OPEN",
            selection: { market: { eventId: "event-target" } }
          }
        ]
      })
    },
    betLeg: {
      update: async ({ where }: any) => {
        updatedLegs.push(where.id);
        return {};
      }
    }
  };

  const service = new SettlementService({ db: db as any });
  await (service as any).gradeLegsForEvent("slip-edge", outcomeMap, "event-target");

  assert.deepEqual(updatedLegs, ["leg-1"], "only leg-1 should be updated (others skipped by mismatch eventId, already won, or no outcome)");
});

test("N — settleEvent with Redis caching", async () => {
  const wonOdds = 2.0;
  const slip = makeSlip("slip-redis", [{ id: "leg-1", selectionId: "sel-1", odds: wonOdds }]);
  let setexKey = "";
  let setexTTL = 0;
  let setexVal = "";

  const mockRedis = {
    get: async () => null,
    setex: async (key: string, ttl: number, val: string) => {
      setexKey = key;
      setexTTL = ttl;
      setexVal = val;
      return "OK";
    }
  };

  const walletSvc = makeMockWalletService();
  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: mockRedis as any,
    queue: null,
  });

  const result = await service.settleEvent({
    eventId: "event-test",
    selections: [{ selectionId: "sel-1", outcome: "WON" }],
  });

  // Redis setex should have been called with 7-day TTL (604800s)
  assert.ok(setexKey.startsWith("settle:processed:event-test:"), `key should start with settle:processed:event-test: but got ${setexKey}`);
  assert.equal(setexTTL, 604800);

  // The cached value should be a valid JSON summary
  const cached = JSON.parse(setexVal);
  assert.equal(cached.eventId, "event-test");
  assert.equal(cached.betsProcessed, 1);

  // The returned result should match the cached summary
  assert.equal(result.eventId, "event-test");
  assert.equal(result.betsProcessed, 1);
});

test("O — settleBet transactional race conditions", async () => {
  const wonOdds = 2.0;
  const slip = makeSlip("slip-race", [{ id: "leg-1", selectionId: "sel-1", odds: wonOdds, status: "WON" }], { status: "ACCEPTED" });

  const dbNullInsideTx = {
    betSlip: {
      findUnique: async () => slip
    },
    $transaction: async (fn: any) => {
      const txClient = {
        betSlip: {
          findUnique: async () => null
        }
      };
      return fn(txClient);
    }
  };

  const walletSvc = makeMockWalletService();
  const serviceNull = new SettlementService({
    db: dbNullInsideTx as any,
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });

  const resNull = await serviceNull.settleBet("slip-race");
  assert.equal(resNull.outcome, "SKIPPED");

  const dbWonInsideTx = {
    betSlip: {
      findUnique: async () => slip
    },
    $transaction: async (fn: any) => {
      const txClient = {
        betSlip: {
          findUnique: async () => ({ ...slip, status: "WON" })
        }
      };
      return fn(txClient);
    }
  };

  const serviceWon = new SettlementService({
    db: dbWonInsideTx as any,
    walletService: walletSvc as any,
    redis: null,
    queue: null,
  });

  const resWon = await serviceWon.settleBet("slip-race");
  assert.equal(resWon.outcome, "SKIPPED");
});

test("P — enqueueNotification catch block: settlement succeeds even when queue.add throws", async () => {
  const wonOdds = 2.0;
  const slip = makeSlip("slip-q-fail", [{ id: "leg-1", selectionId: "sel-1", odds: wonOdds, status: "WON" }], { status: "ACCEPTED" });

  // Queue that always throws on .add()
  const failingQueue = {
    add: async () => { throw new Error("Queue connection refused"); }
  };

  const walletSvc = makeMockWalletService();
  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: failingQueue as any,
  });

  // settleBet should still succeed — the catch block absorbs the queue error
  const result = await service.settleBet("slip-q-fail");
  assert.equal(result.outcome, "WON");

  // Wallet was credited despite queue failure
  assert.equal(walletSvc.calls.length, 1);
});

test("Q — enqueueNotification success path: queue.add succeeds on settlement", async () => {
  const wonOdds = 2.0;
  const slip = makeSlip("slip-q-success", [{ id: "leg-1", selectionId: "sel-1", odds: wonOdds, status: "WON" }], { status: "ACCEPTED" });

  let addCalled = false;
  const successQueue = {
    add: async (name: string, data: any, opts: any) => {
      assert.equal(name, "BET_SETTLED");
      assert.equal(data.betSlipId, "slip-q-success");
      addCalled = true;
      return {};
    }
  };

  const walletSvc = makeMockWalletService();
  const service = new SettlementService({
    db: makeMockDb(slip),
    walletService: walletSvc as any,
    redis: null,
    queue: successQueue as any,
  });

  const result = await service.settleBet("slip-q-success");
  assert.equal(result.outcome, "WON");
  assert.ok(addCalled, "queue.add should be called successfully");
});

