/**
 * Bet-placement stake double-entry — ADR-0003 Phase B (real Postgres).
 *
 * Placement now posts the stake debit as a balanced double-entry pair, inside
 * the existing placement transaction:
 *   stake → player −stake / operator(OPERATOR_PNL) +stake   (one transactionGroupId, Σ=0)
 *
 *   ST-1 placement → paired posting sums to zero (player −stake, operator +stake),
 *        one transactionGroupId, wallet debited by stake
 *   ST-2 insufficient funds → over-balance bet refused, NO ledger entry, NO wallet change
 *   ST-3 idempotency → retried placement on the same key does not double-debit
 *   ST-4 atomicity → if the placement tx aborts after the debit, the pair rolls back
 *        (no orphan debit, wallet restored) — real Postgres transaction
 *
 * Settlement (win payout, void refund) stays single-entry — out of scope here.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService } from "../services/bet.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import {
  prisma,
  AccountType,
  LedgerEntryType,
  EventStatus,
  MarketStatus,
  SelectionStatus,
} from "@repo/db";
import { InsufficientFundsError } from "@repo/shared";

function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

test("Bet-placement stake double-entry (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  // redis/queue disabled → deterministic DB-level idempotency, no queue noise.
  const betService = new BetService({ redis: null, queue: null });
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];
  let sportId = "";
  let competitionId = "";
  let eventId = "";
  let selectionId = "";
  let acceptedOdds = "1.57";

  async function makeUser(seq: string, funds: number): Promise<string> {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Stake123!",
      email: `stake_${seq}_${rand}@sportsbook.example`,
      firstName: "S",
      lastName: seq,
    });
    await walletService.credit({
      userId: reg.user.id,
      amount: funds,
      type: LedgerEntryType.DEPOSIT,
      idempotencyKey: `stake_fund_${seq}_${rand}`,
      reference: "fund",
    });
    userIds.push(reg.user.id);
    return reg.user.id;
  }

  t.before(async () => {
    const sport = await prisma.sport.create({
      data: { externalId: `stk_sport_${rand}`, name: "Stake Soccer", slug: `stk-soccer-${rand}` },
    });
    sportId = sport.id;
    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `stk_comp_${rand}`, name: "Stake League" },
    });
    competitionId = comp.id;
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `stk_event_${rand}`,
        name: "Alpha FC vs Beta FC",
        homeName: "Alpha FC",
        awayName: "Beta FC",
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
        name: "Alpha FC",
        status: SelectionStatus.ACTIVE,
        currentOdds: 2.1,
      },
    });
    selectionId = selection.id;
    await prisma.oddsSnapshot.createMany({ data: [{ selectionId: selection.id, odds: 2.0, source: "bet365" }] });
    await compilerService.compileEventOdds(eventId);
    acceptedOdds = (await oddsQueryService.getSelectionOdds(selectionId))?.compiledOdds ?? "1.57";
  });

  t.after(async () => {
    try {
      await prisma.betLeg.deleteMany({ where: { betSlip: { userId: { in: userIds } } } });
      await prisma.betSlip.deleteMany({ where: { userId: { in: userIds } } });
      for (const uid of userIds) {
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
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
      console.error("[stake cleanup]", err);
    }
  });

  await t.test("ST-1: placement posts a balanced stake pair (player −stake / operator +stake), wallet debited", async () => {
    const userId = await makeUser("21", 1000);
    const slip = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: `stk_bet_${rand}_1`,
    });
    assert.equal(slip.status, "ACCEPTED");

    const player = await prisma.ledgerEntry.findFirstOrThrow({
      where: { userId, type: LedgerEntryType.BET_DEBIT, walletId: { not: null } },
    });
    const group = await prisma.ledgerEntry.findMany({ where: { transactionGroupId: player.transactionGroupId! } });
    assert.equal(group.length, 2, "stake posts exactly two entries");
    assert.equal(sum(group), 0, "stake pair sums to zero");

    const playerSide = group.find((e) => e.walletId !== null)!;
    const operatorSide = group.find((e) => e.accountId !== null)!;
    assert.equal(Number(playerSide.amount), -100, "player side −stake");
    assert.equal(Number(operatorSide.amount), 100, "operator side +stake");
    assert.equal(playerSide.betSlipId, slip.betSlipId, "player entry linked to the bet slip");
    const acct = await prisma.account.findUniqueOrThrow({ where: { id: operatorSide.accountId! } });
    assert.equal(acct.type, AccountType.OPERATOR_PNL, "counter-account is OPERATOR_PNL");

    assert.equal((await walletService.getBalance(userId)).availableAmount, "900.00", "wallet debited by stake");
  });

  await t.test("ST-2: an over-balance bet is refused with NO ledger entry and NO wallet change", async () => {
    const userId = await makeUser("22", 50); // funded below the stake
    await assert.rejects(
      betService.placeBet(userId, {
        type: "SINGLE",
        stakeAmount: "100.00",
        selections: [{ selectionId, acceptedOdds }],
        idempotencyKey: `stk_bet_${rand}_2`,
      }),
      (err: unknown) => err instanceof InsufficientFundsError,
      "over-balance bet must be rejected with InsufficientFundsError"
    );
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_DEBIT } }),
      0,
      "no BET_DEBIT entry (player or operator) on a refused bet"
    );
    assert.equal((await walletService.getBalance(userId)).availableAmount, "50.00", "wallet unchanged on refusal");
  });

  await t.test("ST-3: a retried placement on the same idempotency key does not double-debit", async () => {
    const userId = await makeUser("23", 1000);
    const key = `stk_bet_${rand}_3`;
    const first = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: key,
    });
    assert.equal((await walletService.getBalance(userId)).availableAmount, "900.00", "debited once");

    const second = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: key,
    });
    assert.equal(second.betSlipId, first.betSlipId, "retry returns the same bet slip");
    assert.equal((await walletService.getBalance(userId)).availableAmount, "900.00", "not double-debited");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_DEBIT, walletId: { not: null } } }),
      1,
      "exactly one player-side stake debit after the retry"
    );
  });

  await t.test("ST-4: if the placement tx aborts after the debit, the pair rolls back (no orphan debit)", async () => {
    const userId = await makeUser("24", 1000);
    const key = `stk_bet_${rand}_4`;
    // Exercise the same money path placement uses: postDoubleEntry with a txClient.
    // The enclosing transaction then aborts → the paired posting must roll back.
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        await walletService.postDoubleEntry(
          {
            userId,
            amount: 100,
            type: LedgerEntryType.BET_DEBIT,
            operatorAccountType: AccountType.OPERATOR_PNL,
            idempotencyKey: `debit:${key}`,
            direction: "DEBIT",
            reference: "Bet placement: SINGLE",
          },
          tx
        );
        // Simulate a downstream failure in the same placement transaction.
        throw new Error("simulated bet/leg creation failure");
      }),
      /simulated bet\/leg creation failure/
    );

    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_DEBIT } }),
      0,
      "no orphan debit — both sides rolled back with the aborted transaction"
    );
    assert.equal((await walletService.getBalance(userId)).availableAmount, "1000.00", "wallet restored after rollback");
  });
});
