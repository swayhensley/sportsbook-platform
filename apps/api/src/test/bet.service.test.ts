/**
 * Unit tests for BetService.placeBet()
 *
 * Section 11.1 coverage — 9 required tests
 *
 * All Prisma / Redis / Queue dependencies are injected as mocks so these
 * tests run in < 100ms with no network or DB connections.
 *
 * "dotenv/config" must be the FIRST import so it populates process.env
 * (DATABASE_URL etc.) before config.ts executes in the module graph.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { BetService, calculateKenyaTax } from "../services/bet.service.js";
import {
  OddsChangedError,
  MarketSuspendedError,
  InsufficientFundsError,
  DuplicateBetError,
  ValidationError,
  NotFoundError,
  BetRejectedError,
} from "@repo/shared";

// ── Fixture builders ──────────────────────────────────────────────────────────

const NOW = new Date();
const THIRTY_ONE_DAYS_AGO = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);

function makeWallet(overrides: Record<string, unknown> = {}) {
  return {
    id: "wallet-1",
    userId: "user-1",
    availableAmount: 5000,
    status: "ACTIVE",
    currency: "KES",
    createdAt: THIRTY_ONE_DAYS_AGO,
    ...overrides,
  };
}

function makeSelection(overrides: Record<string, unknown> = {}) {
  return {
    id: "sel-1",
    name: "Team A Win",
    status: "ACTIVE",
    market: {
      id: "market-1",
      name: "Match Winner",
      status: "OPEN",
      eventId: "event-1",
      event: {
        id: "event-1",
        name: "Team A vs Team B",
        status: "SCHEDULED",
      },
    },
    ...overrides,
  };
}

function makeSlip(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    userId: "user-1",
    walletId: "wallet-1",
    type: "SINGLE",
    status: "ACCEPTED",
    stakeAmount: 100,
    potentialPayout: 140,
    totalOdds: 1.75,
    currency: "KES",
    acceptedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    idempotencyKey: "idem-1",
    metadata: {},
    legs: [{ id: "leg-1", selectionId: "sel-1", odds: 1.75, status: "OPEN" }],
    ...overrides,
  };
}

function makeOddsQueryService(compiledOdds: string) {
  return {
    getSelectionOdds: async () => ({
      selectionId: "sel-1",
      compiledOdds,
      trueProbability: "0.50000000",
      marginApplied: 1.08,
      sharpSource: "test",
      bestSourceOdds: compiledOdds,
      compiledAt: NOW.toISOString(),
      ttl: 60,
    }),
  };
}

function makeNullRedis() {
  return null;
}

function makeMockRedis(overrides: Record<string, unknown> = {}) {
  return {
    get: async (_key: string) => null,
    setex: async () => "OK",
    ...overrides,
  };
}

function makeNullQueue() {
  return null;
}

/** Build a minimal Prisma-compatible mock that returns the given fixtures */
function makeDb(
  wallet: ReturnType<typeof makeWallet> | null,
  selections: Record<string, ReturnType<typeof makeSelection>>,
  slipToCreate: ReturnType<typeof makeSlip>,
  opts: { throwOnCreate?: Error; existingSlip?: ReturnType<typeof makeSlip> | null } = {}
) {
  const mockTx = {
    betSlip: {
      findUnique: async () => opts.existingSlip ?? null,
      create: async () => {
        if (opts.throwOnCreate) throw opts.throwOnCreate;
        return slipToCreate;
      },
    },
  };

  return {
    wallet: {
      findUnique: async () => wallet,
    },
    selection: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        selections[where.id] ?? null,
    },
    betSlip: {
      findUnique: async () => opts.existingSlip ?? null,
    },
    $transaction: async (callback: (tx: typeof mockTx) => Promise<unknown>) =>
      callback(mockTx),
  };
}

function makeWalletService(opts: { throwOnDebit?: Error } = {}) {
  // `debitCalled` tracks the money path regardless of which primitive is used.
  // Placement now posts via postDoubleEntry (ADR-0003 Phase B stake); the legacy
  // debit primitive is kept for any caller still on single-entry.
  let debitCalled = false;
  const post = async (_params: unknown, _tx: unknown) => {
    debitCalled = true;
    if (opts.throwOnDebit) throw opts.throwOnDebit;
  };
  return {
    debitCalled: () => debitCalled,
    debit: post,
    postDoubleEntry: post,
    credit: async () => {},
  };
}

// ── Common payload builders ───────────────────────────────────────────────────

function singlePayload(acceptedOdds = "2.00", idempotencyKey = "idem-1") {
  return {
    type: "SINGLE" as const,
    stakeAmount: "100.00",
    selections: [{ selectionId: "sel-1", acceptedOdds }],
    idempotencyKey,
    oddsChangeAcceptance: "REJECT_CHANGED" as const,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test("1 — places single bet successfully", async () => {
  const compiledOdds = "2.00";

  // Use odds that match accepted within 0.01
  const oddsAccepted = "2.00";
  const slipWithCorrectOdds = makeSlip("slip-1", {
    totalOdds: 2.0,
    stakeAmount: 100,
    potentialPayout: calculateKenyaTax(100, 2.0).netPayout,
  });

  const walletSvc = makeWalletService();
  const service = new BetService({
    walletService: walletSvc as any,
    oddsQueryService: makeOddsQueryService(compiledOdds) as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": makeSelection() }, slipWithCorrectOdds),
  });

  const result = await service.placeBet("user-1", singlePayload(oddsAccepted));

  assert.equal(result.betSlipId, "slip-1");
  assert.equal(result.status, "ACCEPTED");
  assert.equal(result.stakeAmount, "100.00");
  assert.ok(walletSvc.debitCalled(), "wallet debit must be called");
});

test("2 — places acca bet successfully (totalOdds = product of legs)", async () => {
  const sel1 = makeSelection({ id: "sel-1", market: { id: "market-1", name: "H2H", status: "OPEN", eventId: "event-1", event: { id: "event-1", name: "A vs B", status: "SCHEDULED" } } });
  const sel2 = makeSelection({ id: "sel-2", name: "Team C Win", market: { id: "market-2", name: "H2H", status: "OPEN", eventId: "event-2", event: { id: "event-2", name: "C vs D", status: "SCHEDULED" } } });

  const odds1 = 2.0;
  const odds2 = 1.5;
  const expectedTotalOdds = odds1 * odds2; // 3.0

  const accaSlip = makeSlip("slip-acca", {
    type: "MULTI",
    totalOdds: expectedTotalOdds,
    stakeAmount: 100,
    potentialPayout: calculateKenyaTax(100, expectedTotalOdds).netPayout,
    legs: [
      { id: "leg-1", selectionId: "sel-1", odds: odds1, status: "OPEN" },
      { id: "leg-2", selectionId: "sel-2", odds: odds2, status: "OPEN" },
    ],
  });

  const oddsQuery = {
    getSelectionOdds: async (selectionId: string) => ({
      selectionId,
      compiledOdds: selectionId === "sel-1" ? "2.00" : "1.50",
      trueProbability: "0.50000000",
      marginApplied: 1.08,
      sharpSource: "test",
      bestSourceOdds: selectionId === "sel-1" ? "2.00" : "1.50",
      compiledAt: NOW.toISOString(),
      ttl: 60,
    }),
  };

  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: oddsQuery as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": sel1, "sel-2": sel2 }, accaSlip),
  });

  const result = await service.placeBet("user-1", {
    type: "MULTI",
    stakeAmount: "100.00",
    selections: [
      { selectionId: "sel-1", acceptedOdds: "2.00" },
      { selectionId: "sel-2", acceptedOdds: "1.50" },
    ],
    idempotencyKey: "idem-acca",
    oddsChangeAcceptance: "REJECT_CHANGED",
  });

  assert.equal(result.betSlipId, "slip-acca");
  assert.equal(result.status, "ACCEPTED");
  assert.equal(Number(result.totalOdds), expectedTotalOdds);
});

test("3 — rejects when odds changed > 0.01", async () => {
  // Live odds = 2.00, accepted = 1.95, diff = 0.05 > 0.01 → ODDS_CHANGED
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });

  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("1.95")),
    (err: Error) => {
      assert.ok(err instanceof OddsChangedError);
      assert.equal((err as any).code, "ODDS_CHANGED");
      return true;
    }
  );
});

test("4 — rejects when market suspended (Redis flag)", async () => {
  const mockRedis = makeMockRedis({
    get: async (key: string) => key === "suspended:market-1" ? "1" : null,
  });

  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: mockRedis as any,
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });

  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => {
      assert.ok(err instanceof MarketSuspendedError);
      assert.equal((err as any).code, "MARKET_SUSPENDED");
      return true;
    }
  );
});

test("5 — rejects when wallet balance insufficient", async () => {
  const walletSvc = makeWalletService({
    throwOnDebit: new InsufficientFundsError("100", "0"),
  });

  const service = new BetService({
    walletService: walletSvc as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet({ availableAmount: 0 }), { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });

  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => {
      assert.ok(err instanceof InsufficientFundsError);
      assert.equal((err as any).code, "INSUFFICIENT_FUNDS");
      return true;
    }
  );
});

test("6 — is idempotent on duplicate idempotencyKey (Redis cached)", async () => {
  const cachedResponse = {
    betSlipId: "slip-already-placed",
    status: "ACCEPTED",
    stakeAmount: "100.00",
    totalOdds: "2.0000",
    potentialPayout: "140.00",
    acceptedAt: NOW.toISOString(),
  };

  const mockRedis = makeMockRedis({
    get: async (key: string) =>
      key === "bet:idem:idem-1" ? JSON.stringify(cachedResponse) : null,
  });

  const walletSvc = makeWalletService();
  const service = new BetService({
    walletService: walletSvc as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: mockRedis as any,
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });

  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => {
      assert.ok(err instanceof DuplicateBetError);
      assert.equal((err as any).code, "DUPLICATE_BET");
      assert.equal((err as any).details?.betSlipId, "slip-already-placed");
      return true;
    }
  );

  // The wallet MUST NOT have been debited on duplicate
  assert.equal(walletSvc.debitCalled(), false, "debit must not be called on duplicate");
});

test("7 — calculates excise tax correctly (12.5% of stake)", () => {
  const stake = 200;
  const odds = 3.0;
  const { exciseTax, effectiveStake } = calculateKenyaTax(stake, odds);

  assert.equal(exciseTax, stake * 0.125, "exciseTax = stake × 0.125");
  assert.equal(effectiveStake, stake - exciseTax, "effectiveStake = stake - exciseTax");
  // Concrete values:
  assert.equal(exciseTax, 25, "200 × 0.125 = 25");
  assert.equal(effectiveStake, 175, "200 - 25 = 175");
});

test("8 — calculates WHT correctly (20% of net winnings)", () => {
  const stake = 200;
  const odds = 3.0;
  const { effectiveStake, grossPayout, netWinnings, wht, netPayout } =
    calculateKenyaTax(stake, odds);

  // effectiveStake = 175, grossPayout = 175 × 3 = 525
  assert.equal(grossPayout, effectiveStake * odds, "grossPayout = effectiveStake × odds");
  assert.equal(netWinnings, grossPayout - effectiveStake, "netWinnings = grossPayout - effectiveStake");
  assert.equal(wht, netWinnings * 0.20, "WHT = netWinnings × 0.20");
  assert.equal(netPayout, grossPayout - wht, "netPayout = grossPayout - WHT");
  // Concrete values for stake=200, odds=3.0:
  assert.equal(grossPayout, 525, "175 × 3 = 525");
  assert.equal(netWinnings, 350, "525 - 175 = 350");
  assert.equal(wht, 70, "350 × 0.20 = 70");
  assert.equal(netPayout, 455, "525 - 70 = 455");
});

test("9 — does not debit wallet if BetSlip creation fails", async () => {
  const creationError = new Error("DB error: constraint violation");
  const walletSvc = makeWalletService();

  const service = new BetService({
    walletService: walletSvc as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(
      makeWallet(),
      { "sel-1": makeSelection() },
      makeSlip("slip-1"),
      { throwOnCreate: creationError }
    ),
  });

  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00", "idem-rollback")),
    (err: Error) => {
      assert.equal(err.message, creationError.message);
      return true;
    }
  );

  // BetSlip creation now happens BEFORE the debit. If creation throws,
  // the debit is never reached — and the real DB transaction rolls back
  // the BetSlip insert too. The net result is no money moved, no slip persisted.
  assert.equal(
    walletSvc.debitCalled(),
    false,
    "debit must not be called when BetSlip creation fails"
  );
});

test("10 — placeBet throws NotFoundError if wallet is not found", async () => {
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(null, { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });
  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => err instanceof NotFoundError
  );
});

test("11 — placeBet throws NotFoundError if selection is not found", async () => {
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), {}, makeSlip("slip-1")),
  });
  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => err instanceof NotFoundError
  );
});

test("12 — placeBet throws BetRejectedError if selection is not active", async () => {
  const inactiveSel = makeSelection({ status: "INACTIVE" });
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": inactiveSel }, makeSlip("slip-1")),
  });
  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => err instanceof BetRejectedError
  );
});

test("13 — placeBet throws MarketSuspendedError if selection market status is not OPEN", async () => {
  const suspendedMarketSel = makeSelection({
    market: { id: "m-1", name: "H2H", status: "SUSPENDED", eventId: "e-1", event: { id: "e-1", name: "A vs B", status: "SCHEDULED" } }
  });
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": suspendedMarketSel }, makeSlip("slip-1")),
  });
  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => err instanceof MarketSuspendedError
  );
});

test("14 — placeBet throws MarketSuspendedError if event is suspended", async () => {
  const suspendedEventSel = makeSelection({
    market: { id: "m-1", name: "H2H", status: "OPEN", eventId: "e-1", event: { id: "e-1", name: "A vs B", status: "SUSPENDED" } }
  });
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": suspendedEventSel }, makeSlip("slip-1")),
  });
  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => err instanceof MarketSuspendedError
  );
});

test("15 — placeBet throws BetRejectedError if event has already ended", async () => {
  const endedEventSel = makeSelection({
    market: { id: "m-1", name: "H2H", status: "OPEN", eventId: "e-1", event: { id: "e-1", name: "A vs B", status: "SETTLED" } }
  });
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": endedEventSel }, makeSlip("slip-1")),
  });
  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => err instanceof BetRejectedError
  );
});

test("16 — placeBet throws OddsChangedError if live odds not found", async () => {
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: { getSelectionOdds: async () => null } as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });
  await assert.rejects(
    () => service.placeBet("user-1", singlePayload("2.00")),
    (err: Error) => err instanceof OddsChangedError
  );
});

test("17 — placeBet supports ACCEPT_HIGHER odds change acceptance", async () => {
  const walletSvc = makeWalletService();
  const service = new BetService({
    walletService: walletSvc as any,
    oddsQueryService: makeOddsQueryService("2.10") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });
  const payload = {
    ...singlePayload("2.00"),
    oddsChangeAcceptance: "ACCEPT_HIGHER" as const
  };
  await service.placeBet("user-1", payload);
  assert.ok(walletSvc.debitCalled());
});

test("18 — placeBet throws OddsChangedError if ACCEPT_HIGHER but odds decreased", async () => {
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("1.90") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });
  const payload = {
    ...singlePayload("2.00"),
    oddsChangeAcceptance: "ACCEPT_HIGHER" as const
  };
  await assert.rejects(
    () => service.placeBet("user-1", payload),
    (err: Error) => err instanceof OddsChangedError
  );
});

test("19 — placeBet throws ValidationError if single type bet has multiple selections", async () => {
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), {
      "sel-1": makeSelection({ id: "sel-1" }),
      "sel-2": makeSelection({ id: "sel-2" }),
    }, makeSlip("slip-1")),
  });
  const payload = {
    ...singlePayload("2.00"),
    selections: [
      { selectionId: "sel-1", acceptedOdds: "2.00" },
      { selectionId: "sel-2", acceptedOdds: "2.00" }
    ]
  };
  await assert.rejects(
    () => service.placeBet("user-1", payload),
    (err: Error) => err.message.includes("exactly 1 selection")
  );
});

test("20 — placeBet throws ValidationError if MULTI has less than 2 selections", async () => {
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });
  const payload = {
    ...singlePayload("2.00"),
    type: "MULTI" as const
  };
  await assert.rejects(
    () => service.placeBet("user-1", payload),
    (err: Error) => err.message.includes("at least 2 selections")
  );
});

test("21 — placeBet throws ValidationError if MULTI contains selections from same match", async () => {
  const sel1 = makeSelection({ id: "sel-1", market: { id: "m-1", name: "1", status: "OPEN", eventId: "e-1", event: { id: "e-1", name: "A vs B", status: "SCHEDULED" } } });
  const sel2 = makeSelection({ id: "sel-2", market: { id: "m-2", name: "2", status: "OPEN", eventId: "e-1", event: { id: "e-1", name: "A vs B", status: "SCHEDULED" } } });
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": sel1, "sel-2": sel2 }, makeSlip("slip-1")),
  });
  const payload = {
    type: "MULTI" as const,
    stakeAmount: "100.00",
    idempotencyKey: "idem-same-match",
    selections: [
      { selectionId: "sel-1", acceptedOdds: "2.00" },
      { selectionId: "sel-2", acceptedOdds: "2.00" }
    ]
  };
  await assert.rejects(
    () => service.placeBet("user-1", payload),
    (err: Error) => err.message.includes("Cannot combine selections from the same match")
  );
});

test("22 — placeBet limits stake amount for new users vs default", async () => {
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet({ createdAt: new Date() }), { "sel-1": makeSelection() }, makeSlip("slip-1")),
  });
  const payload = {
    ...singlePayload("2.00"),
    stakeAmount: "50001.00"
  };
  await assert.rejects(
    () => service.placeBet("user-1", payload),
    (err: Error) => err.message.includes("exceeds your maximum allowable limit")
  );
});

test("23 — placeBet returns innerExisting if bet already exists in transaction", async () => {
  const existingSlip = makeSlip("slip-exists");
  const service = new BetService({
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1"), { existingSlip }),
  });
  const result = await service.placeBet("user-1", singlePayload("2.00"));
  assert.equal(result.betSlipId, "slip-exists");
});

test("24 — placeBet logs warnings on Redis / Queue failures", async () => {
  let logWarningCount = 0;
  const originalWarn = console.warn;
  console.warn = () => { logWarningCount++; };

  try {
    const mockRedis = makeMockRedis({
      setex: async () => { throw new Error("Redis down"); }
    });
    const mockQueue = {
      add: async () => { throw new Error("Queue down"); }
    };
    const service = new BetService({
      walletService: makeWalletService() as any,
      oddsQueryService: makeOddsQueryService("2.00") as any,
      redis: mockRedis as any,
      queue: mockQueue as any,
      db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
    });

    await service.placeBet("user-1", singlePayload("2.00"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(logWarningCount >= 2, "should log Redis setex warning and Queue add warning");
  } finally {
    console.warn = originalWarn;
  }
});

test("25 — getPlayerBets formatting and statuses", async () => {
  const mockBets = [
    {
      id: "slip-1",
      userId: "user-1",
      type: "SINGLE",
      status: "ACCEPTED",
      stakeAmount: 100,
      totalOdds: 2.0,
      potentialPayout: 175,
      settledPayout: null,
      currency: "KES",
      acceptedAt: new Date(),
      createdAt: new Date(),
      metadata: {},
      legs: [
        {
          id: "leg-1",
          status: "OPEN",
          odds: 2.0,
          result: null,
          selection: null
        }
      ]
    }
  ];

  const service = new BetService({
    betRepository: {
      getPlayerBetHistory: async () => mockBets
    } as any
  });

  const result = await service.getPlayerBets("user-1");
  assert.equal(result.length, 1);
  assert.equal(result[0]!.legs[0]!.selectionName, "Unknown Selection");
});

test("26 — getBetById error cases", async () => {
  const service = new BetService({
    betRepository: {
      findBetSlipById: async () => null
    } as any
  });
  await assert.rejects(
    () => service.getBetById("user-1", "slip-1"),
    (err: Error) => err instanceof NotFoundError
  );

  const service2 = new BetService({
    betRepository: {
      findBetSlipById: async () => ({ userId: "other-user" })
    } as any
  });
  await assert.rejects(
    () => service2.getBetById("user-1", "slip-1"),
    (err: Error) => err.message.includes("Unauthorized")
  );
});

test("27 — cashoutBet error cases and success", async () => {
  const service = new BetService({
    betRepository: { findBetSlipById: async () => null } as any
  });
  await assert.rejects(
    () => service.cashoutBet("user-1", "slip-1"),
    (err: Error) => err instanceof NotFoundError
  );

  const service2 = new BetService({
    betRepository: { findBetSlipById: async () => ({ userId: "other" }) } as any
  });
  await assert.rejects(
    () => service2.cashoutBet("user-1", "slip-1"),
    (err: Error) => err.message.includes("Unauthorized")
  );

  const service3 = new BetService({
    betRepository: { findBetSlipById: async () => ({ userId: "user-1", status: "LOST" }) } as any
  });
  await assert.rejects(
    () => service3.cashoutBet("user-1", "slip-1"),
    (err: Error) => err.message.includes("cannot be cashed out: status is")
  );

  const service4 = new BetService({
    betRepository: {
      findBetSlipById: async () => ({
        userId: "user-1",
        status: "ACCEPTED",
        legs: [{ status: "LOST" }]
      })
    } as any
  });
  await assert.rejects(
    () => service4.cashoutBet("user-1", "slip-1"),
    (err: Error) => err.message.includes("contains a lost leg")
  );

  const testSlip = {
    id: "slip-cashout-ok",
    userId: "user-1",
    status: "ACCEPTED",
    stakeAmount: 100,
    legs: [{ status: "OPEN" }]
  };
  const walletSvc = makeWalletService();
  const db = {
    $transaction: async (fn: any) => fn(null)
  };
  const service5 = new BetService({
    betRepository: {
      findBetSlipById: async () => testSlip,
      updateBetSlipStatus: async () => {}
    } as any,
    walletService: walletSvc as any,
    db: db as any
  });

  const res = await service5.cashoutBet("user-1", "slip-cashout-ok");
  assert.equal(res.success, true);
  assert.equal(res.status, "CASHED_OUT");
});

test("28 — placeBet logs warning on Redis get idempotency failure", async () => {
  let logWarningCount = 0;
  const originalWarn = console.warn;
  console.warn = () => { logWarningCount++; };

  try {
    const mockRedis = makeMockRedis({
      get: async (key: string) => {
        if (key.startsWith("bet:idem:")) {
          throw new Error("Redis idempotency get failed");
        }
        return null;
      }
    });
    const service = new BetService({
      walletService: makeWalletService() as any,
      oddsQueryService: makeOddsQueryService("2.00") as any,
      redis: mockRedis as any,
      queue: makeNullQueue(),
      db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
    });

    await service.placeBet("user-1", singlePayload("2.00"));
    assert.ok(logWarningCount >= 1, "should log Redis idempotency check failed");
  } finally {
    console.warn = originalWarn;
  }
});

test("29 — placeBet logs warning on Redis get suspension failure", async () => {
  let logWarningCount = 0;
  const originalWarn = console.warn;
  console.warn = () => { logWarningCount++; };

  try {
    const mockRedis = makeMockRedis({
      get: async (key: string) => {
        if (key.startsWith("suspended:")) {
          throw new Error("Redis suspension get failed");
        }
        return null;
      }
    });
    const service = new BetService({
      walletService: makeWalletService() as any,
      oddsQueryService: makeOddsQueryService("2.00") as any,
      redis: mockRedis as any,
      queue: makeNullQueue(),
      db: makeDb(makeWallet(), { "sel-1": makeSelection() }, makeSlip("slip-1")),
    });

    await service.placeBet("user-1", singlePayload("2.00"));
    assert.ok(logWarningCount >= 1, "should log Redis suspension check failed");
  } finally {
    console.warn = originalWarn;
  }
});

test("30 — getBetById returns formatted slip on success", async () => {
  const fullSlip = {
    id: "slip-ok",
    userId: "user-1",
    type: "SINGLE",
    status: "ACCEPTED",
    stakeAmount: 100,
    totalOdds: 2.0,
    potentialPayout: 175,
    settledPayout: 175,
    currency: "KES",
    acceptedAt: new Date("2026-06-16T12:00:00Z"),
    settledAt: new Date("2026-06-16T13:00:00Z"),
    createdAt: new Date("2026-06-16T11:00:00Z"),
    metadata: { test: true },
    legs: [
      {
        id: "leg-1",
        odds: 2.0,
        status: "WON",
        result: "WON",
        selection: {
          name: "Home Win",
          market: {
            name: "Match Winner",
            event: {
              name: "Arsenal vs Chelsea"
            }
          }
        }
      }
    ]
  };

  const service = new BetService({
    betRepository: {
      findBetSlipById: async (id: string) => {
        if (id === "slip-ok") return fullSlip;
        return null;
      }
    } as any
  });

  const res = await service.getBetById("user-1", "slip-ok");
  assert.equal(res.id, "slip-ok");
  assert.equal(res.stakeAmount, "100.00");
  assert.equal(res.totalOdds, "2.0000");
  assert.equal(res.potentialPayout, "175.00");
  assert.equal(res.settledPayout, "175.00");
  assert.equal(res.legs[0]!.selectionName, "Home Win");
  assert.equal(res.legs[0]!.marketName, "Match Winner");
  assert.equal(res.legs[0]!.eventName, "Arsenal vs Chelsea");
  assert.equal(res.legs[0]!.odds, "2.00");
});

test("31 — getBetById and getPlayerBets with null and missing properties", async () => {
  const sparseSlip = {
    id: "slip-sparse",
    userId: "user-1",
    type: "SINGLE",
    status: "ACCEPTED",
    stakeAmount: 100,
    totalOdds: 2.0,
    potentialPayout: 175,
    settledPayout: null,
    currency: "KES",
    acceptedAt: null,
    settledAt: null,
    createdAt: new Date("2026-06-16T11:00:00Z"),
    metadata: {},
    legs: [
      {
        id: "leg-1",
        odds: 2.0,
        status: "OPEN",
        result: null,
        selection: {
          name: "Home Win",
          market: null
        }
      },
      {
        id: "leg-2",
        odds: 2.0,
        status: "OPEN",
        result: null,
        selection: {
          name: "Away Win",
          market: {
            name: "Match Winner",
            event: null
          }
        }
      }
    ]
  };

  const service = new BetService({
    betRepository: {
      findBetSlipById: async () => sparseSlip,
      getPlayerBetHistory: async () => [
        {
          ...sparseSlip,
          settledPayout: 100,
          settledAt: new Date("2026-06-16T13:00:00Z")
        }
      ]
    } as any
  });

  const res = await service.getBetById("user-1", "slip-sparse");
  assert.equal(res.settledPayout, null);
  assert.equal(res.acceptedAt, null);
  assert.equal(res.settledAt, null);
  assert.equal(res.legs[0]!.marketName, "Unknown Market");
  assert.equal(res.legs[0]!.eventName, "Unknown Event");
  assert.equal(res.legs[1]!.eventName, "Unknown Event");


  const history = await service.getPlayerBets("user-1");
  assert.equal(history[0]!.settledPayout, "100.00");
  assert.equal(history[0]!.settledAt, new Date("2026-06-16T13:00:00Z").toISOString());
  assert.equal(history[0]!.acceptedAt, null);
});

test("32 — placeBet with null acceptedAt falls back to createdAt", async () => {
  const createdDate = new Date("2026-06-16T10:00:00Z");
  const slipWithNullAccepted = makeSlip("slip-null-accepted", {
    acceptedAt: null,
    createdAt: createdDate,
  });

  const service = new BetService({
    db: makeDb(
      makeWallet(),
      { "sel-1": makeSelection() },
      slipWithNullAccepted
    ),
    redis: makeNullRedis(),
    queue: makeNullQueue(),
    walletService: makeWalletService() as any,
    oddsQueryService: makeOddsQueryService("2.00") as any,
  });

  const result = await service.placeBet("user-1", singlePayload());
  assert.equal(result.acceptedAt, createdDate.toISOString());
});

test("33 — getPlayerBets and getBetById with sel.name present but missing event", async () => {
  const slipWithSelName = {
    id: "slip-sel-name",
    userId: "user-1",
    type: "SINGLE",
    status: "ACCEPTED",
    stakeAmount: 100,
    totalOdds: 2.0,
    potentialPayout: 175,
    settledPayout: null,
    currency: "KES",
    acceptedAt: new Date(),
    settledAt: null,
    createdAt: new Date(),
    metadata: {},
    legs: [
      {
        id: "leg-1",
        odds: 2.0,
        status: "OPEN",
        result: null,
        selection: {
          name: "Team A",
          market: {
            name: "Match Winner",
            event: { name: "Team A vs Team B" }
          }
        }
      },
      {
        id: "leg-2",
        odds: 1.5,
        status: "OPEN",
        result: null,
        selection: null
      }
    ]
  };

  const service = new BetService({
    betRepository: {
      findBetSlipById: async () => slipWithSelName,
      getPlayerBetHistory: async () => [slipWithSelName]
    } as any
  });

  // getBetById covers lines 390 (selectionName fallback) and 392 (eventName present)
  const result = await service.getBetById("user-1", "slip-sel-name");
  assert.equal(result.legs[0]!.selectionName, "Team A");
  assert.equal(result.legs[0]!.eventName, "Team A vs Team B");
  assert.equal(result.legs[1]!.selectionName, "Unknown Selection");
  assert.equal(result.legs[1]!.marketName, "Unknown Market");
  assert.equal(result.legs[1]!.eventName, "Unknown Event");

  // getPlayerBets covers line 357 (eventName present path)
  const bets = await service.getPlayerBets("user-1");
  assert.equal(bets[0]!.legs[0]!.eventName, "Team A vs Team B");
  assert.equal(bets[0]!.legs[1]!.selectionName, "Unknown Selection");
});

