/**
 * BONUS-FIRST placement draw — ADR-0006 Phase B-impl-4 (real Postgres, zero mocks).
 *
 * B-impl-1 added the segregated Wallet.bonusAmount bucket + BetSlip.bonusGrantId /
 * bonusFundedStake + LedgerEntry.balanceKind. B-impl-3 credits an ACTIVE grant into
 * bonusAmount. This wires PLACEMENT: when a user holds a bonus balance the stake is
 * drawn from the BONUS bucket first (bonus-funded), else from CASH — never mixed
 * (D2). The stake still posts a balanced Σ=0 pair; only the player-side bucket (and
 * the balanceKind/grant tag) differ by funding source. NO wagering accrual, NO
 * clearing, NO settlement change here (that is B-impl-5/6).
 *
 *   BF-1 bonus-funded → stake ≤ bonusAmount with an ACTIVE grant: −stake debits
 *        Wallet.bonusAmount (balanceKind BONUS, Σ=0 pair, operator OPERATOR_PNL
 *        unchanged), cash availableAmount UNCHANGED, BetSlip tagged (bonusGrantId +
 *        bonusFundedStake = stake).
 *   BF-2 over-bonus → D2 NO MIXING: stake > bonusAmount with an active bonus is
 *        REFUSED (typed BetRejectedError); no debit from either bucket, no BetSlip,
 *        wallet unchanged.
 *   BF-3 cash-as-today → no bonus balance: CASH-funded exactly as before
 *        (availableAmount debited, balanceKind CASH, bonusGrantId null,
 *        bonusFundedStake 0) — no regression to existing placement.
 *   BF-4 atomicity → a failure AFTER the in-tx bonus debit rolls the debit back:
 *        bonusAmount is intact, no BetSlip, no ledger entry — the ST-4 no-orphan
 *        property, proven against real Postgres.
 *   BF-5 insufficient cash → a cash bet over the cash balance is refused
 *        (InsufficientFundsError) with no partial debit and no BetSlip.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BonusService } from "../services/bonus.service.js";
import { BetService } from "../services/bet.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { config } from "../config.js";
import {
  prisma,
  AccountType,
  BalanceKind,
  BonusStatus,
  EventStatus,
  MarketStatus,
  SelectionStatus,
  LedgerEntryType,
  type Prisma,
} from "@repo/db";
import { BetRejectedError, InsufficientFundsError } from "@repo/shared";

function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

test("Bonus-first placement draw (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const bonusService = new BonusService();
  const betService = new BetService();
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const bonusAmount = config.registrationBonusAmount; // 300 by default

  const userIds: string[] = [];
  let sportId = "";
  let competitionId = "";
  let eventId = "";
  let selectionId = "";
  let acceptedOdds = "1.57";

  async function register(seq: string): Promise<string> {
    const reg = await authService.register({
      dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Bonus123!",
      email: `draw_${seq}_${rand}@sportsbook.example`,
      firstName: "D",
      lastName: seq,
    });
    userIds.push(reg.user.id);
    return reg.user.id;
  }

  // Register + activate the registration grant so Wallet.bonusAmount is funded.
  async function makeActiveBonusUser(seq: string): Promise<{ userId: string; grantId: string }> {
    const userId = await register(seq);
    await bonusService.createRegistrationGrant({ userId });
    const res = await bonusService.activateRegistrationGrant({ userId });
    assert.equal(res.activated, true, "precondition: grant activated → bonusAmount funded");
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount, "precondition: bonus bucket = grant amount");
    return { userId, grantId: res.grantId! };
  }

  async function seedCash(userId: string, amount: number): Promise<void> {
    await walletService.credit({
      userId,
      amount,
      type: "DEPOSIT",
      idempotencyKey: `draw_cash_${userId}`,
      reference: "SEED_CASH",
    });
  }

  function placePayload(idemSuffix: string, stake: string) {
    return {
      type: "SINGLE" as const,
      stakeAmount: stake,
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: `draw_bet_${idemSuffix}_${rand}`,
    };
  }

  t.before(async () => {
    const promo = await prisma.account.findUnique({ where: { type: AccountType.OPERATOR_PROMO } });
    assert.ok(promo, "OPERATOR_PROMO account must be seeded by migration");
    const pnl = await prisma.account.findUnique({ where: { type: AccountType.OPERATOR_PNL } });
    assert.ok(pnl, "OPERATOR_PNL account must be seeded by migration");

    // Seed a minimal catalog + compiled odds, shared by every placement below.
    const sport = await prisma.sport.create({
      data: { externalId: `draw_sport_${rand}`, name: "Draw Test Soccer", slug: `draw-soccer-${rand}` },
    });
    sportId = sport.id;
    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `draw_comp_${rand}`, name: "Draw Test League" },
    });
    competitionId = comp.id;
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `draw_event_${rand}`,
        name: "Gamma FC vs Delta FC",
        homeName: "Gamma FC",
        awayName: "Delta FC",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: EventStatus.SCHEDULED,
      },
    });
    eventId = event.id;
    const market = await prisma.market.create({
      data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", status: MarketStatus.OPEN },
    });
    const selection = await prisma.selection.create({
      data: {
        marketId: market.id,
        providerSelectionId: "home",
        name: "Gamma FC",
        status: SelectionStatus.ACTIVE,
        currentOdds: 2.10,
      },
    });
    selectionId = selection.id;
    // Two-way market so the compiler normalises to realistic odds (a single-selection
    // market collapses to ~certainty ≈1.01, which would trip the B-impl-5 bonus
    // min-odds floor). Even 2.0/2.0 → compiled home ≈ 1.85, above the 1.50 floor.
    const away = await prisma.selection.create({
      data: {
        marketId: market.id,
        providerSelectionId: "away",
        name: "Delta FC",
        status: SelectionStatus.ACTIVE,
        currentOdds: 2.10,
      },
    });
    await prisma.oddsSnapshot.createMany({
      data: [
        { selectionId: selection.id, odds: 2.0, source: "bet365" },
        { selectionId: away.id, odds: 2.0, source: "bet365" },
      ],
    });
    await compilerService.compileEventOdds(eventId);
    const oddsItem = await oddsQueryService.getSelectionOdds(selectionId);
    acceptedOdds = oddsItem?.compiledOdds ?? acceptedOdds;
  });

  t.after(async () => {
    try {
      for (const uid of userIds) {
        await prisma.betLeg.deleteMany({ where: { betSlip: { userId: uid } } });
        await prisma.betSlip.deleteMany({ where: { userId: uid } });
        await prisma.bonusGrant.deleteMany({ where: { userId: uid } });
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.paymentTransaction.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
      if (eventId) {
        await prisma.oddsSnapshot.deleteMany({ where: { selection: { market: { eventId } } } });
        await prisma.selection.deleteMany({ where: { market: { eventId } } });
        await prisma.market.deleteMany({ where: { eventId } });
        await prisma.sportEvent.deleteMany({ where: { id: eventId } });
      }
      if (competitionId) await prisma.competition.deleteMany({ where: { id: competitionId } });
      if (sportId) await prisma.sport.deleteMany({ where: { id: sportId } });
    } catch (err) {
      console.error("[bonus-placement-draw cleanup]", err);
    }
  });

  await t.test("BF-1: bonus-funded — stake ≤ bonus draws BONUS bucket (Σ=0), cash unchanged, bet tagged", async () => {
    const { userId, grantId } = await makeActiveBonusUser("11");
    await seedCash(userId, 500); // cash present so "availableAmount UNCHANGED" is meaningful

    const stake = 100;
    const slip = await betService.placeBet(userId, placePayload("11", "100.00"));
    assert.equal(slip.status, "ACCEPTED", "bonus-funded bet accepted");

    // BetSlip tagged to the grant, whole stake bonus-funded (D2 no mixing).
    const betSlip = await prisma.betSlip.findUniqueOrThrow({ where: { id: slip.betSlipId } });
    assert.equal(betSlip.bonusGrantId, grantId, "BetSlip.bonusGrantId = the active grant");
    assert.equal(Number(betSlip.bonusFundedStake), stake, "BetSlip.bonusFundedStake = whole stake");

    // Balanced BONUS-kind stake pair, Σ=0, tagged to the grant; OPERATOR_PNL counter.
    const pair = await prisma.ledgerEntry.findMany({
      where: { userId, type: LedgerEntryType.BET_DEBIT, betSlipId: slip.betSlipId },
    });
    assert.equal(pair.length, 2, "stake posts exactly two entries");
    assert.equal(sum(pair), 0, "the stake pair sums to zero");
    const playerSide = pair.find((e) => e.walletId !== null)!;
    const operatorSide = pair.find((e) => e.accountId !== null)!;
    assert.equal(Number(playerSide.amount), -stake, "player side −stake");
    assert.equal(Number(operatorSide.amount), stake, "operator side +stake");
    assert.equal(playerSide.balanceKind, BalanceKind.BONUS, "player entry is BONUS-kind");
    assert.equal(playerSide.bonusGrantId, grantId, "player entry tagged to the grant");
    const opAccount = await prisma.account.findUniqueOrThrow({ where: { id: operatorSide.accountId! } });
    assert.equal(opAccount.type, AccountType.OPERATOR_PNL, "counter-account is OPERATOR_PNL (unchanged)");

    // Money moved out of the BONUS bucket ONLY; cash bucket untouched.
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount - stake, "bonusAmount debited by the stake");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "500.00", "cash (availableAmount) UNCHANGED");
  });

  await t.test("BF-2: over-bonus — stake > bonus is REFUSED (D2 no-mix); no debit, no BetSlip", async () => {
    const { userId } = await makeActiveBonusUser("12");
    await seedCash(userId, 500); // enough cash to cover — must still NOT be drawn (no mixing/fallback)

    const overStake = "400.00"; // > bonus (300), < new-user max stake (5000)
    await assert.rejects(
      () => betService.placeBet(userId, placePayload("12", overStake)),
      (err: unknown) => {
        // Distinct code + authoritative at-rejection details (the FE copy reads
        // these, never the human message): BONUS_STAKE_EXCEEDS { stake, bonusBalance }.
        if (!(err instanceof BetRejectedError)) return false;
        assert.equal(err.code, "BONUS_STAKE_EXCEEDS", "distinct code, not the generic BET_REJECTED");
        assert.deepEqual(
          err.details,
          { stake: "400.00", bonusBalance: bonusAmount.toFixed(2) },
          "details carry the actual stake + bonus balance at rejection"
        );
        return true;
      },
      "over-bonus stake refused with a typed BetRejectedError"
    );

    // Neither bucket moved; no bet persisted (D2: never silently drawn from cash).
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount, "bonus bucket unchanged");
    assert.equal(Number(wallet.availableAmount), 500, "cash bucket unchanged (no auto-fallback)");
    assert.equal(await prisma.betSlip.count({ where: { userId } }), 0, "no BetSlip created");
    assert.equal(await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_DEBIT } }), 0, "no stake debit");
  });

  await t.test("BF-3: cash-as-today — no bonus balance draws CASH exactly as before", async () => {
    const userId = await register("13"); // no grant → bonusAmount 0
    await seedCash(userId, 500);

    const stake = 100;
    const slip = await betService.placeBet(userId, placePayload("13", "100.00"));
    assert.equal(slip.status, "ACCEPTED", "cash bet accepted");

    const betSlip = await prisma.betSlip.findUniqueOrThrow({ where: { id: slip.betSlipId } });
    assert.equal(betSlip.bonusGrantId, null, "cash bet: BetSlip.bonusGrantId null");
    assert.equal(Number(betSlip.bonusFundedStake), 0, "cash bet: bonusFundedStake 0");

    const playerSide = await prisma.ledgerEntry.findFirstOrThrow({
      where: { userId, type: LedgerEntryType.BET_DEBIT, walletId: { not: null } },
    });
    assert.equal(playerSide.balanceKind, BalanceKind.CASH, "player entry is CASH-kind");
    assert.equal(playerSide.bonusGrantId, null, "player entry not tagged to any grant");

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.availableAmount), 500 - stake, "cash debited by the stake");
    assert.equal(Number(wallet.bonusAmount), 0, "bonus bucket stays 0");
  });

  await t.test("BF-4: atomicity — failure after the in-tx bonus debit rolls it back (no orphan)", async () => {
    const { userId } = await makeActiveBonusUser("14");

    // Inject a walletService that performs the REAL in-tx debit, then throws — the
    // whole placement $transaction must roll back (bonus debit + BetSlip + legs).
    const realWallet = new WalletService();
    const spyWallet = {
      postDoubleEntry: async (
        params: Parameters<WalletService["postDoubleEntry"]>[0],
        tx?: Prisma.TransactionClient
      ): Promise<never> => {
        // Perform the REAL in-tx debit first so there is genuine state to roll back,
        // then fail — proving the money movement is undone with the bet rows.
        await realWallet.postDoubleEntry(params, tx);
        throw new Error("injected failure after debit");
      },
    };
    const spyBetService = new BetService({ walletService: spyWallet as unknown as WalletService, redis: null, queue: null });

    await assert.rejects(
      () => spyBetService.placeBet(userId, placePayload("14", "100.00")),
      (err: unknown) => err instanceof Error && err.message === "injected failure after debit",
      "the injected post-debit failure propagates"
    );

    // Everything rolled back: bonus intact, no bet, no ledger entry.
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), bonusAmount, "bonusAmount restored — the in-tx debit rolled back");
    assert.equal(await prisma.betSlip.count({ where: { userId } }), 0, "no orphan BetSlip");
    assert.equal(await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_DEBIT } }), 0, "no orphan stake ledger entry");
  });

  await t.test("BF-5: insufficient cash — a cash bet over the cash balance is refused, no partial debit", async () => {
    const userId = await register("15"); // no bonus
    await seedCash(userId, 50); // less than the stake

    await assert.rejects(
      () => betService.placeBet(userId, placePayload("15", "100.00")),
      (err: unknown) => err instanceof InsufficientFundsError,
      "over-cash stake refused with InsufficientFundsError"
    );

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.availableAmount), 50, "cash unchanged after the refused bet");
    assert.equal(await prisma.betSlip.count({ where: { userId } }), 0, "no BetSlip created");
  });

  // Guard: v1 grants exactly one registration bonus per user, so at most one funds.
  await t.test("BF-6: getFundingGrant returns the ACTIVE grant, null for cash-only users", async () => {
    const cashUser = await register("16");
    assert.equal(await bonusService.getFundingGrant(cashUser), null, "no grant → null (cash-only)");

    const { userId, grantId } = await makeActiveBonusUser("17");
    const active = await bonusService.getFundingGrant(userId);
    assert.equal(active?.id, grantId, "returns the funding grant");
    assert.equal(active?.status, BonusStatus.ACTIVE, "grant is ACTIVE");
  });
});
