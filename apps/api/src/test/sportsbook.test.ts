import "dotenv/config";
import assert from "node:assert";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { OddsIngestService } from "../services/odds/odds-ingest.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { BetService } from "../services/bet.service.js";
import { prisma, EventStatus, MarketStatus, SelectionStatus, BetStatus } from "@repo/db";

test("Sportsbook Wagering & Odds Integration Tests", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService();
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1000000).toString().padStart(6, "0");
  const testPhone = `0744${rand}`;
  const testEmail = `sports_player_${rand}@sportsbook.example`;
  const rawPassword = "SecurePassword123!";

  let testUserId: string;
  let testSportId: string;
  let testCompetitionId: string;
  let testEventId: string;
  let testMarketH2HId: string;
  let testSelectionHomeId: string;
  let testSelectionAwayId: string;

  let testMarketTotalId: string;
  let testSelectionOverId: string;
  let testSelectionUnderId: string;

  // Cleanup helper to satisfy foreign keys
  const cleanup = async () => {
    if (!testUserId) return;
    try {
      console.log(`[test-cleanup] Cleaning up sportsbook records for test user ID: ${testUserId}`);

      // Delete bet slips and legs
      await prisma.betLeg.deleteMany({
        where: {
          betSlip: { userId: testUserId }
        }
      });
      await prisma.betSlip.deleteMany({ where: { userId: testUserId } });
      await prisma.ledgerEntry.deleteMany({ where: { userId: testUserId } });
      await prisma.userSession.deleteMany({ where: { userId: testUserId } });
      await prisma.userProfile.deleteMany({ where: { userId: testUserId } });
      await prisma.wallet.deleteMany({ where: { userId: testUserId } });
      await prisma.user.deleteMany({ where: { id: testUserId } });

      // Clean up test seed event data
      if (testEventId) {
        await prisma.oddsSnapshot.deleteMany({
          where: {
            selection: {
              market: { eventId: testEventId }
            }
          }
        });
        await prisma.selection.deleteMany({
          where: {
            market: { eventId: testEventId }
          }
        });
        await prisma.market.deleteMany({ where: { eventId: testEventId } });
        await prisma.sportEvent.deleteMany({ where: { id: testEventId } });
      }

      if (testCompetitionId) {
        await prisma.competition.deleteMany({ where: { id: testCompetitionId } });
      }

      if (testSportId) {
        await prisma.sport.deleteMany({ where: { id: testSportId } });
      }

      console.log("[test-cleanup] Cleanup complete.");
    } catch (err) {
      console.error("[test-cleanup] Error during test cleanup:", err);
    }
  };

  await t.test("0. Setup User and Wallet", async () => {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: testPhone,
      password: rawPassword,
      email: testEmail,
      firstName: "Sports",
      lastName: "Tester",
    });
    testUserId = reg.user.id;

    // Credit player wallet with 2000 KES
    await walletService.credit({
      userId: testUserId,
      amount: 2000.00,
      type: "DEPOSIT",
      idempotencyKey: `sports_deposit_${rand}`,
      reference: "TEST_SPORTS_FUNDING",
    });

    const balance = await walletService.getBalance(testUserId);
    assert.strictEqual(balance.availableAmount, "2000.00", "Wallet must start with 2000 KES");
  });

  await t.test("1. Seed SportEvent, H2H, and Totals markets", async () => {
    // Create Sport
    const sport = await prisma.sport.create({
      data: {
        externalId: `test_sport_${rand}`,
        name: "Test Soccer",
        slug: `test-soccer-${rand}`,
      }
    });
    testSportId = sport.id;

    // Create Competition
    const comp = await prisma.competition.create({
      data: {
        sportId: sport.id,
        externalId: `test_comp_${rand}`,
        name: "Test Champions League",
      }
    });
    testCompetitionId = comp.id;

    // Create Event
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `test_event_${rand}`,
        name: "United FC vs City FC",
        homeName: "United FC",
        awayName: "City FC",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // tomorrow
        status: EventStatus.SCHEDULED,
      }
    });
    testEventId = event.id;

    // Create H2H Market & Selections
    const h2hMarket = await prisma.market.create({
      data: {
        eventId: event.id,
        providerMarketId: "h2h",
        name: "Match Winner (H2H)",
        status: MarketStatus.OPEN,
      }
    });
    testMarketH2HId = h2hMarket.id;

    const selHome = await prisma.selection.create({
      data: {
        marketId: h2hMarket.id,
        providerSelectionId: "home",
        name: "United FC",
        status: SelectionStatus.ACTIVE,
        currentOdds: 2.10,
      }
    });
    testSelectionHomeId = selHome.id;

    const selAway = await prisma.selection.create({
      data: {
        marketId: h2hMarket.id,
        providerSelectionId: "away",
        name: "City FC",
        status: SelectionStatus.ACTIVE,
        currentOdds: 3.20,
      }
    });
    testSelectionAwayId = selAway.id;

    // Create Totals (Over/Under 2.5) Market & Selections
    const totalsMarket = await prisma.market.create({
      data: {
        eventId: event.id,
        providerMarketId: "totals_2.5",
        name: "Over/Under 2.5",
        line: 2.5,
        status: MarketStatus.OPEN,
      }
    });
    testMarketTotalId = totalsMarket.id;

    const selOver = await prisma.selection.create({
      data: {
        marketId: totalsMarket.id,
        providerSelectionId: "over",
        name: "Over 2.5",
        status: SelectionStatus.ACTIVE,
        currentOdds: 1.85,
      }
    });
    testSelectionOverId = selOver.id;

    const selUnder = await prisma.selection.create({
      data: {
        marketId: totalsMarket.id,
        providerSelectionId: "under",
        name: "Under 2.5",
        status: SelectionStatus.ACTIVE,
        currentOdds: 1.95,
      }
    });
    testSelectionUnderId = selUnder.id;

    // Create raw bookmaker snapshots so compiler can run
    await prisma.oddsSnapshot.createMany({
      data: [
        { selectionId: selHome.id, odds: 2.00, source: "bet365" },
        { selectionId: selAway.id, odds: 3.00, source: "bet365" },
        { selectionId: selOver.id, odds: 1.80, source: "bet365" },
        { selectionId: selUnder.id, odds: 1.90, source: "bet365" },
      ]
    });

    assert.ok(testEventId, "Test event seeded successfully");
  });

  await t.test("2. Compile Event Odds and check margins", async () => {
    const compiled = await compilerService.compileEventOdds(testEventId);
    assert.strictEqual(compiled.eventId, testEventId, "Compiled event ID must match");

    // Check if both markets were compiled
    assert.strictEqual(compiled.markets.length, 2, "Both H2H and Totals markets should compile");

    const h2h = compiled.markets.find(m => m.marketId === testMarketH2HId);
    const totals = compiled.markets.find(m => m.marketId === testMarketTotalId);

    assert.ok(h2h, "H2H market compiled output missing");
    assert.ok(totals, "Totals market compiled output missing");
  });

  await t.test("3. Single Bet Placement & Ledger Entries", async () => {
    // Resolve current compiled odds for home win selection to place bet
    const homeOddsItem = await oddsQueryService.getSelectionOdds(testSelectionHomeId);
    const currentHomeOdds = homeOddsItem?.compiledOdds ?? "1.57";

    const slip = await betService.placeBet(testUserId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [
        { selectionId: testSelectionHomeId, acceptedOdds: currentHomeOdds },
      ],
      idempotencyKey: `sports_slip_single_${rand}`,
    });

    assert.strictEqual(slip.status, "ACCEPTED", "Bet status must be ACCEPTED");
    assert.strictEqual(slip.stakeAmount, "100.00", "Stake must be 100.00 KES");

    // Verify wallet debit
    const balance = await walletService.getBalance(testUserId);
    assert.strictEqual(balance.availableAmount, "1900.00", "Wallet must be debited by 100.00 KES");

    // Verify DB ledger entries. Placement now posts a double-entry pair
    // (player −stake / operator +stake); assert the player side via walletId.
    const ledger = await prisma.ledgerEntry.findFirst({
      where: { userId: testUserId, betSlipId: slip.betSlipId, type: "BET_DEBIT", walletId: { not: null } }
    });
    assert.ok(ledger, "player-side BET_DEBIT LedgerEntry should exist in DB");
    assert.strictEqual(Number(ledger.amount), -100.00, "Player ledger amount must be -100.00 KES");
  });

  await t.test("4. Multi (Acca) Bet Placement & Accumulating Odds", async () => {
    // We cannot combine selections from the same match on a standard multi bet,
    // so we will fail if we try.
    const homeOddsItem = await oddsQueryService.getSelectionOdds(testSelectionHomeId);
    const currentHomeOdds = homeOddsItem?.compiledOdds ?? "1.57";
    const overOddsItem = await oddsQueryService.getSelectionOdds(testSelectionOverId);
    const currentOverOdds = overOddsItem?.compiledOdds ?? "1.90";

    await assert.rejects(async () => {
      await betService.placeBet(testUserId, {
        type: "MULTI",
        stakeAmount: "200.00",
        selections: [
          { selectionId: testSelectionHomeId, acceptedOdds: currentHomeOdds },
          { selectionId: testSelectionOverId, acceptedOdds: currentOverOdds },
        ],
        idempotencyKey: `sports_slip_multi_err_${rand}`,
      });
    }, /cannot combine selections/i, "Should reject combinations from the same match");
  });

  await t.test("5. Stale Odds and Deviation rejection checks", async () => {
    // Request bet with mock submitted odds = 1.05 while database currentOdds = 2.00+
    await assert.rejects(async () => {
      await betService.placeBet(testUserId, {
        type: "SINGLE",
        stakeAmount: "50.00",
        selections: [
          { selectionId: testSelectionHomeId, acceptedOdds: "1.05" }, // massive stale deviation
        ],
        idempotencyKey: `sports_slip_stale_${rand}`,
        oddsChangeAcceptance: "REJECT_CHANGED",
      });
    }, /Odds changed/i, "Bet placement must reject stale odds variations");
  });

  await t.test("6. Wallet Insufficient Funds rejection check", async () => {
    // Request bet with stake 5000 KES while available balance is 1900 KES
    const homeOddsItem = await oddsQueryService.getSelectionOdds(testSelectionHomeId);
    const currentHomeOdds = homeOddsItem?.compiledOdds ?? "1.57";

    await assert.rejects(async () => {
      await betService.placeBet(testUserId, {
        type: "SINGLE",
        stakeAmount: "5000.00",
        selections: [
          { selectionId: testSelectionHomeId, acceptedOdds: currentHomeOdds },
        ],
        idempotencyKey: `sports_slip_insufficient_${rand}`,
      });
    }, /Insufficient funds/i, "Wager must reject bets exceeding wallet balance");
  });

  await t.test("7. Limit checks check (New user max stake)", async () => {
    // New user max stake limit is KES 5,000. Try placing bet with 6000 KES.
    const homeOddsItem = await oddsQueryService.getSelectionOdds(testSelectionHomeId);
    const currentHomeOdds = homeOddsItem?.compiledOdds ?? "1.57";

    await assert.rejects(async () => {
      await betService.placeBet(testUserId, {
        type: "SINGLE",
        stakeAmount: "6000.00",
        selections: [
          { selectionId: testSelectionHomeId, acceptedOdds: currentHomeOdds },
        ],
        idempotencyKey: `sports_slip_limit_${rand}`,
      });
    }, /exceeds your maximum allowable limit/i, "Wager must enforce stake limit rules");
  });

  await t.test("8. Bet History Queries", async () => {
    const history = await betService.getPlayerBets(testUserId, 1, 10);
    assert.strictEqual(history.length, 1, "Should return 1 accepted bet in history");
    const firstBet = history[0];
    assert.ok(firstBet, "Should have 1 bet");
    assert.strictEqual(firstBet.legs.length, 1, "Bet must have 1 leg");
    const firstLeg = firstBet.legs[0];
    assert.ok(firstLeg, "Should have 1 leg");
    assert.strictEqual(firstLeg.selectionName, "United FC", "Selection name should match United FC");
  });

  await t.test("9. Bet Cashout Flow", async () => {
    const history = await betService.getPlayerBets(testUserId, 1, 10);
    const firstBet = history[0];
    assert.ok(firstBet, "Should have 1 bet");
    const slipId = firstBet.id;

    const cashout = await betService.cashoutBet(testUserId, slipId);
    assert.strictEqual(cashout.success, true, "Cashout must report success");
    assert.strictEqual(cashout.status, "CASHED_OUT", "Bet status should transition to CASHED_OUT");

    // Verify wallet credit (70% of 100.00 KES = 70.00 KES)
    const balance = await walletService.getBalance(testUserId);
    assert.strictEqual(balance.availableAmount, "1970.00", "Wallet must be credited with cashout payout");
  });

  // Perform cleanup
  await cleanup();
});
