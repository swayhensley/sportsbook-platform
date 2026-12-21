/**
 * Winning-bet settlement payout double-entry — ADR-0003 Phase B (real Postgres).
 *
 * Settlement posts the win payout as a balanced ledger group, inside the existing
 * settlement transaction (atomic with the WON status update). Since issue #62 the
 * withheld tax is split out to OPERATOR_TAX, making it a 3-entry group:
 *   win → player +net / OPERATOR_PNL −gross / OPERATOR_TAX +wht   (one transactionGroupId, Σ=0)
 *
 *   WN-1 settle WON → 3-entry group sums to zero, player credited net (unchanged),
 *        one transactionGroupId, wallet += net
 *   WN-2 lifecycle place+settle → 5 entries / 2 groups, each group Σ=0, grand Σ=0;
 *        player net = +(net−stake), operator (PNL+TAX) net = −(net−stake)
 *   WN-3 re-settle (settleBet again) → SINGLE win group, no double-credit
 *   WN-4 DLQ-retry on an already-won bet → SINGLE win group, no double-credit
 *   WN-5 atomicity → if the settlement tx aborts after the payout, the group rolls back
 *        (no orphan credit, wallet unchanged) — real Postgres transaction
 *
 * Void refund + loss are out of scope (void stays single-entry; loss posts nothing).
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService, calculateKenyaTax } from "../services/bet.service.js";
import { SettlementService } from "../services/settlement.service.js";
import { SettlementDlqService } from "../services/settlement-dlq.service.js";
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

function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}
// Cent-level balance: ledger amounts are stored full-precision, so a 3-entry group
// (net, −gross, +wht) sums to zero only within float epsilon — assert to the cent,
// matching the production write-time Σ=0 guard's tolerance.
function centSum(entries: { amount: unknown }[]): number {
  return Number(sum(entries).toFixed(2));
}
function net(entries: { amount: unknown }[], pred: (e: any) => boolean): number {
  return sum(entries.filter(pred));
}

test("Winning-bet settlement payout double-entry (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService({ redis: null, queue: null });
  const settlementService = new SettlementService({ redis: null, queue: null });
  const dlqService = new SettlementDlqService({ settlementService });
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];
  const betSlipIds: string[] = [];
  const eventIds: string[] = [];
  const sportIds: string[] = [];
  const competitionIds: string[] = [];

  // Seed an event + winning selection, fund a user, place a SINGLE bet on it.
  async function placeWinningBet(
    seq: string,
    funds: number,
    stake: number,
    odds: number
  ): Promise<{ userId: string; betSlipId: string; eventId: string; selectionId: string }> {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "WinPay123!",
      email: `win_${seq}_${rand}@sportsbook.example`,
      firstName: "W",
      lastName: seq,
    });
    const userId = reg.user.id;
    userIds.push(userId);
    await walletService.credit({
      userId,
      amount: funds,
      type: LedgerEntryType.DEPOSIT,
      idempotencyKey: `win_fund_${seq}_${rand}`,
      reference: "fund",
    });

    const sport = await prisma.sport.create({
      data: { externalId: `win_sport_${seq}_${rand}`, name: "Win Soccer", slug: `win-soccer-${seq}-${rand}` },
    });
    sportIds.push(sport.id);
    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `win_comp_${seq}_${rand}`, name: "Win League" },
    });
    competitionIds.push(comp.id);
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `win_event_${seq}_${rand}`,
        name: "Alpha FC vs Beta FC",
        homeName: "Alpha FC",
        awayName: "Beta FC",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: EventStatus.SCHEDULED,
      },
    });
    eventIds.push(event.id);
    const market = await prisma.market.create({
      data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", status: MarketStatus.OPEN },
    });
    const selection = await prisma.selection.create({
      data: {
        marketId: market.id,
        providerSelectionId: "home",
        name: "Alpha FC",
        status: SelectionStatus.ACTIVE,
        currentOdds: odds,
      },
    });
    await prisma.oddsSnapshot.createMany({ data: [{ selectionId: selection.id, odds, source: "pinnacle" }] });
    await compilerService.compileEventOdds(event.id);
    const acceptedOdds = (await oddsQueryService.getSelectionOdds(selection.id))?.compiledOdds ?? String(odds);

    const slip = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: stake.toFixed(2),
      selections: [{ selectionId: selection.id, acceptedOdds }],
      idempotencyKey: `win_bet_${seq}_${rand}`,
    });
    betSlipIds.push(slip.betSlipId);
    return { userId, betSlipId: slip.betSlipId, eventId: event.id, selectionId: selection.id };
  }

  t.after(async () => {
    try {
      await prisma.settlementDlqEntry.deleteMany({ where: { betSlipId: { in: betSlipIds } } });
      await prisma.betLeg.deleteMany({ where: { betSlip: { userId: { in: userIds } } } });
      await prisma.betSlip.deleteMany({ where: { userId: { in: userIds } } });
      for (const uid of userIds) {
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
      for (const eid of eventIds) {
        await prisma.oddsSnapshot.deleteMany({ where: { selection: { market: { eventId: eid } } } });
        await prisma.selection.deleteMany({ where: { market: { eventId: eid } } });
        await prisma.market.deleteMany({ where: { eventId: eid } });
        await prisma.sportEvent.deleteMany({ where: { id: eid } });
      }
      await prisma.competition.deleteMany({ where: { id: { in: competitionIds } } });
      await prisma.sport.deleteMany({ where: { id: { in: sportIds } } });
    } catch (err) {
      console.error("[win cleanup]", err);
    }
  });

  await t.test("WN-1: settle WON posts a balanced 3-entry group (player +net / OPERATOR_PNL −gross / OPERATOR_TAX +wht), wallet credited net", async () => {
    const { userId, betSlipId, eventId, selectionId } = await placeWinningBet("31", 1000, 100, 2.5);
    const before = Number((await walletService.getBalance(userId)).availableAmount);

    const res = await settlementService.settleEvent({
      eventId,
      selections: [{ selectionId, outcome: "WON" }],
    });
    assert.equal(res.results[0]!.outcome, "WON");

    // Payout is computed by settlement from the stored (compiled) leg odds —
    // assert against the bet's settledPayout, not a re-derivation from raw odds.
    const settledSlip = await prisma.betSlip.findUniqueOrThrow({ where: { id: betSlipId } });
    const netPayout = Number(settledSlip.settledPayout);
    assert.ok(netPayout > 0, "settledPayout must be set");

    const win = await prisma.ledgerEntry.findMany({
      where: { userId, type: LedgerEntryType.BET_WIN_CREDIT },
    });
    // Issue #62: the win payout is now a 3-entry group (player +net / OPERATOR_PNL
    // −gross / OPERATOR_TAX +wht) that still sums to zero. Player credit unchanged.
    const group = await prisma.ledgerEntry.findMany({ where: { transactionGroupId: win[0]!.transactionGroupId! } });
    assert.equal(group.length, 3, "win posts a 3-entry group (player + PNL + TAX)");
    assert.equal(centSum(group), 0, "win group sums to zero");

    const playerSide = group.find((e) => e.walletId !== null)!;
    assert.equal(Number(playerSide.amount).toFixed(2), netPayout.toFixed(2), "player side +net payout");
    assert.equal(playerSide.betSlipId, betSlipId, "player entry linked to the bet slip");

    const accountEntries = group.filter((e) => e.accountId !== null);
    const accountsByType = new Map(
      await Promise.all(
        accountEntries.map(async (e) => {
          const acct = await prisma.account.findUniqueOrThrow({ where: { id: e.accountId! } });
          return [acct.type, e] as const;
        })
      )
    );
    const pnlEntry = accountsByType.get(AccountType.OPERATOR_PNL)!;
    const taxEntry = accountsByType.get(AccountType.OPERATOR_TAX)!;
    assert.ok(pnlEntry && taxEntry, "group has OPERATOR_PNL and OPERATOR_TAX entries");
    // Player net + tax must reconstruct the gross the operator P&L gives up.
    const tax = Number(taxEntry.amount);
    assert.ok(tax > 0, "withheld tax is positive");
    assert.equal(Number(pnlEntry.amount).toFixed(2), (-(netPayout + tax)).toFixed(2), "OPERATOR_PNL −gross");

    const after = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal((after - before).toFixed(2), netPayout.toFixed(2), "wallet += payout");
  });

  await t.test("WN-2: lifecycle place+settle → 4 entries / 2 groups, each Σ=0, grand Σ=0; nets mirror", async () => {
    const stake = 100;
    const { userId, betSlipId, eventId, selectionId } = await placeWinningBet("32", 1000, stake, 2.5);

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });
    const netPayout = Number((await prisma.betSlip.findUniqueOrThrow({ where: { id: betSlipId } })).settledPayout);

    const all = await prisma.ledgerEntry.findMany({
      where: { userId, type: { in: [LedgerEntryType.BET_DEBIT, LedgerEntryType.BET_WIN_CREDIT] } },
    });
    assert.equal(all.length, 5, "stake pair (2) + win group (3) = 5 entries");
    const groups = new Set(all.map((e) => e.transactionGroupId));
    assert.equal(groups.size, 2, "two transactionGroups (stake, win)");
    for (const g of groups) {
      assert.equal(centSum(all.filter((e) => e.transactionGroupId === g)), 0, `group ${g} sums to zero`);
    }
    assert.equal(centSum(all), 0, "grand sum of stake + win is zero");

    const playerNet = net(all, (e) => e.walletId !== null);
    const operatorNet = net(all, (e) => e.accountId !== null);
    assert.equal(playerNet.toFixed(2), (netPayout - stake).toFixed(2), "player net = +(payout − stake)");
    assert.equal(operatorNet.toFixed(2), (-(netPayout - stake)).toFixed(2), "OPERATOR_PNL net = −(payout − stake)");
  });

  await t.test("WN-3: re-settling a won bet posts the payout pair ONCE (no double-credit)", async () => {
    const { userId, betSlipId, eventId, selectionId } = await placeWinningBet("33", 1000, 100, 2.5);
    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });
    const balanceAfterFirst = (await walletService.getBalance(userId)).availableAmount;

    // settleBet again — already WON → SKIPPED, no second posting.
    const again = await settlementService.settleBet(betSlipId);
    assert.equal(again.outcome, "SKIPPED", "already-settled bet is skipped");

    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_WIN_CREDIT } }),
      3,
      "still exactly one 3-entry payout group after re-settle"
    );
    assert.equal((await walletService.getBalance(userId)).availableAmount, balanceAfterFirst, "wallet not double-credited");
  });

  await t.test("WN-4: DLQ-retry on an already-won bet yields a SINGLE payout pair (no double-credit)", async () => {
    const { userId, betSlipId, eventId, selectionId } = await placeWinningBet("34", 1000, 100, 2.5);
    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });
    const balanceAfterFirst = (await walletService.getBalance(userId)).availableAmount;

    // A DLQ entry that gets retried after the bet already settled must not re-pay.
    const entry = await dlqService.recordFailure({
      betSlipId,
      payload: { betId: betSlipId },
      failureReason: "simulated transient settle failure",
      attemptsMade: 3,
    });
    const retry = await dlqService.retry(entry.id);
    assert.equal(retry.outcome, "SKIPPED", "retry of an already-won bet is a no-op settle");
    assert.equal(retry.resolved, true, "entry resolved");

    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_WIN_CREDIT } }),
      3,
      "still exactly one 3-entry payout group after DLQ retry"
    );
    assert.equal((await walletService.getBalance(userId)).availableAmount, balanceAfterFirst, "wallet not double-credited by DLQ retry");
  });

  await t.test("WN-5: if the settlement tx aborts after the payout, the group rolls back (no orphan credit)", async () => {
    const { userId, betSlipId } = await placeWinningBet("35", 1000, 100, 2.5);
    const before = (await walletService.getBalance(userId)).availableAmount;
    const { grossPayout, wht, netPayout } = calculateKenyaTax(100, 2.5);

    // Exercise the same money path settlement uses: the 3-entry win group via
    // postLedgerGroup with a txClient. The enclosing tx then aborts (simulating the
    // WON status update failing) → all three entries must roll back together.
    const winKey = `settle:win:${betSlipId}`;
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        await walletService.postLedgerGroup(
          {
            userId,
            entries: [
              { target: { kind: "WALLET" }, amount: netPayout, type: LedgerEntryType.BET_WIN_CREDIT, idempotencyKey: winKey, reference: `Bet won: ${betSlipId}`, betSlipId },
              { target: { kind: "ACCOUNT", accountType: AccountType.OPERATOR_PNL }, amount: -grossPayout, type: LedgerEntryType.BET_WIN_CREDIT, idempotencyKey: `${winKey}:pnl`, betSlipId },
              { target: { kind: "ACCOUNT", accountType: AccountType.OPERATOR_TAX }, amount: wht, type: LedgerEntryType.BET_WIN_CREDIT, idempotencyKey: `${winKey}:tax`, betSlipId },
            ],
          },
          tx
        );
        throw new Error("simulated WON status update failure");
      }),
      /simulated WON status update failure/
    );

    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_WIN_CREDIT } }),
      0,
      "no orphan credit — both sides rolled back with the aborted transaction"
    );
    assert.equal((await walletService.getBalance(userId)).availableAmount, before, "wallet unchanged after rollback");
  });
});
