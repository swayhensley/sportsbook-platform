/**
 * Bet placement FK regression guard — real Postgres, zero mocks.
 *
 * Catches the class of bug where LedgerEntry.betSlipId is written before
 * the BetSlip row exists, causing an immediate FK constraint violation.
 * Unit tests that mock the DB cannot catch this — only a real DB can.
 *
 * Tests:
 *  A) register() creates user + wallet atomically
 *  B) placeBet() persists BetSlip + LedgerEntry with a valid betSlipId FK
 *  C) register() propagates wallet creation failure (rollback unit test)
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService } from "../services/bet.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { prisma, EventStatus, MarketStatus, SelectionStatus } from "@repo/db";

// ── A + B: integration against real Postgres ─────────────────────────────────

test("Bet placement FK regression guard (integration)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService();
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  let testUserId = "";
  let testSportId = "";
  let testCompetitionId = "";
  let testEventId = "";
  let testSelectionId = "";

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
      console.error("[bet-integration cleanup]", err);
    }
  };

  await t.test("A — register() creates user and wallet atomically", async () => {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `0766${rand}`,
      password: "Integration123!",
      email: `bet_fk_guard_${rand}@sportsbook.example`,
      firstName: "FK",
      lastName: "Guard",
    });
    testUserId = reg.user.id;

    const wallet = await prisma.wallet.findUnique({ where: { userId: testUserId } });
    assert.ok(wallet, "wallet must exist immediately after registration");
    assert.equal(wallet.currency, "KES");
    assert.equal(Number(wallet.availableAmount), 0);
  });

  await t.test("B — placeBet() LedgerEntry.betSlipId references actual BetSlip row", async () => {
    // Seed minimal sport data
    const sport = await prisma.sport.create({
      data: { externalId: `fk_sport_${rand}`, name: "FK Test Soccer", slug: `fk-soccer-${rand}` },
    });
    testSportId = sport.id;

    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `fk_comp_${rand}`, name: "FK Test League" },
    });
    testCompetitionId = comp.id;

    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `fk_event_${rand}`,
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
        currentOdds: 2.10,
      },
    });
    testSelectionId = selection.id;

    await prisma.oddsSnapshot.createMany({
      data: [{ selectionId: selection.id, odds: 2.00, source: "bet365" }],
    });

    // Compile odds (writes to Redis / CachedSelectionOdds)
    await compilerService.compileEventOdds(testEventId);

    // Fund wallet
    await walletService.credit({
      userId: testUserId,
      amount: 500,
      type: "DEPOSIT",
      idempotencyKey: `fk_deposit_${rand}`,
      reference: "FK_TEST_FUNDING",
    });

    // Resolve compiled odds
    const oddsItem = await oddsQueryService.getSelectionOdds(testSelectionId);
    const acceptedOdds = oddsItem?.compiledOdds ?? "1.57";

    // Place the bet — this is the path that previously crashed with FK violation
    const slip = await betService.placeBet(testUserId, {
      type: "SINGLE",
      stakeAmount: "50.00",
      selections: [{ selectionId: testSelectionId, acceptedOdds }],
      idempotencyKey: `fk_bet_${rand}`,
    });

    assert.equal(slip.status, "ACCEPTED");
    assert.ok(slip.betSlipId, "betSlipId must be present in response");

    // Core FK assertion: LedgerEntry.betSlipId must point to an existing BetSlip row.
    // Placement posts a double-entry pair; the player side carries the wallet FK.
    const ledger = await prisma.ledgerEntry.findFirst({
      where: { userId: testUserId, type: "BET_DEBIT", walletId: { not: null } },
    });
    assert.ok(ledger, "player-side BET_DEBIT LedgerEntry must exist");
    assert.ok(ledger.betSlipId, "LedgerEntry.betSlipId must be set (not null)");
    assert.equal(ledger.betSlipId, slip.betSlipId, "LedgerEntry.betSlipId must match the bet response");

    // Verify the referenced BetSlip row actually exists (proves FK is valid)
    const betSlip = await prisma.betSlip.findUnique({ where: { id: ledger.betSlipId } });
    assert.ok(betSlip, "BetSlip row must exist — LedgerEntry.betSlipId FK is valid");
    assert.equal(betSlip.id, slip.betSlipId);
  });

  await cleanup();
});

// ── C: unit test — register() propagates wallet creation failure ──────────────

test("register() propagates wallet creation error (rollback guard)", async () => {
  const mockUser = {
    id: "mock-user-id",
    publicId: "mock-pub-id",
    phone: "+254700000001",
    email: "mock@test.com",
    status: "ACTIVE",
    verificationStatus: "UNVERIFIED",
    passwordHash: "hashed",
    lastLoginAt: null,
    createdAt: new Date(),
    profile: { firstName: "Mock", lastName: "User", country: "KE" },
  };

  const mockUserRepo = {
    findUserByIdentifier: async () => null,
    createUser: async (_data: unknown, _tx: unknown) => mockUser,
    createUserSession: async () => ({
      id: "session-id",
      userId: mockUser.id,
      refreshToken: "rt",
      expiresAt: new Date(Date.now() + 3_600_000),
    }),
  };

  const walletError = new Error("Wallet creation failed: DB constraint");
  const mockWalletRepo = {
    createWallet: async (_userId: string, _tx: unknown) => {
      throw walletError;
    },
  };

  // Fake $transaction that just runs the callback — throws propagate like a real rollback
  const mockDb = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({}),
  };

  const authService = new AuthService({
    userRepository: mockUserRepo as any,
    walletRepository: mockWalletRepo as any,
    db: mockDb,
  });

  await assert.rejects(
    () =>
      authService.register({ dateOfBirth: "1990-01-01",
        phone: "0700000001",
        password: "Password123!",
        email: "mock@test.com",
        firstName: "Mock",
        lastName: "User",
      }),
    (err: Error) => {
      assert.equal(err.message, walletError.message);
      return true;
    },
    "register() must throw when wallet creation fails"
  );
});
