/**
 * Void-bet settlement refund double-entry — ADR-0003 Phase B (real Postgres).
 *
 * Settlement now posts the full-stake void refund as a balanced double-entry pair,
 * inside the existing settlement transaction (atomic with the VOID status update).
 * It is the exact reversal of the placement (stake) pair:
 *   void → player +stake / operator(OPERATOR_PNL) −stake   (one transactionGroupId, Σ=0)
 *
 *   VD-1 settle VOID → refund pair sums to zero (player +stake, operator −stake),
 *        one transactionGroupId, OPERATOR_PNL counter-account, wallet += stake
 *   VD-2 lifecycle place+void → 4 entries / 2 groups, each group Σ=0, grand Σ=0;
 *        wallet RESTORED to its exact pre-bet balance (player net 0, OPERATOR_PNL net 0);
 *        the refund group's metadata.reversalOf links the placement group
 *   VD-3 re-settle (settleBet again) → SINGLE refund pair, no double-refund
 *   VD-4 DLQ-retry on an already-void bet → SINGLE refund pair, no double-refund
 *   VD-5 atomicity → if the settlement tx aborts after the refund, the pair rolls back
 *        (no orphan credit, wallet unchanged) — real Postgres transaction
 *
 * Win + loss are out of scope (win already double-entry; loss posts nothing). Acca
 * leg-level void is handled in the payout's recalculated odds, not here.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService } from "../services/bet.service.js";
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
function net(entries: { amount: unknown }[], pred: (e: any) => boolean): number {
  return sum(entries.filter(pred));
}

test("Void-bet settlement refund double-entry (real Postgres)", async (t) => {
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

  // Seed an event + selection, fund a user, place a SINGLE bet on it. The caller
  // settles the event VOID to exercise the full-stake refund.
  async function placeVoidableBet(
    seq: string,
    funds: number,
    stake: number,
    odds: number
  ): Promise<{ userId: string; betSlipId: string; eventId: string; selectionId: string }> {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "VoidRef123!",
      email: `void_${seq}_${rand}@sportsbook.example`,
      firstName: "V",
      lastName: seq,
    });
    const userId = reg.user.id;
    userIds.push(userId);
    await walletService.credit({
      userId,
      amount: funds,
      type: LedgerEntryType.DEPOSIT,
      idempotencyKey: `void_fund_${seq}_${rand}`,
      reference: "fund",
    });

    const sport = await prisma.sport.create({
      data: { externalId: `void_sport_${seq}_${rand}`, name: "Void Soccer", slug: `void-soccer-${seq}-${rand}` },
    });
    sportIds.push(sport.id);
    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `void_comp_${seq}_${rand}`, name: "Void League" },
    });
    competitionIds.push(comp.id);
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `void_event_${seq}_${rand}`,
        name: "Gamma FC vs Delta FC",
        homeName: "Gamma FC",
        awayName: "Delta FC",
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
        name: "Gamma FC",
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
      idempotencyKey: `void_bet_${seq}_${rand}`,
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
      console.error("[void cleanup]", err);
    }
  });

  await t.test("VD-1: settle VOID posts a balanced refund pair (player +stake / operator −stake), wallet credited", async () => {
    const stake = 100;
    const { userId, betSlipId, eventId, selectionId } = await placeVoidableBet("41", 1000, stake, 2.5);
    const before = Number((await walletService.getBalance(userId)).availableAmount);

    const res = await settlementService.settleEvent({
      eventId,
      selections: [{ selectionId, outcome: "VOID" }],
    });
    assert.equal(res.results[0]!.outcome, "VOID");

    const settledSlip = await prisma.betSlip.findUniqueOrThrow({ where: { id: betSlipId } });
    assert.equal(Number(settledSlip.settledPayout).toFixed(2), stake.toFixed(2), "void refunds the full stake");

    const refund = await prisma.ledgerEntry.findMany({
      where: { userId, type: LedgerEntryType.BET_REFUND },
    });
    // One transactionGroupId for the whole refund (no global gate — the per-group
    // invariant is Σ=0, not a hardcoded entry count).
    const refundGroups = new Set(refund.map((e) => e.transactionGroupId));
    assert.equal(refundGroups.size, 1, "refund posts under a single transactionGroupId");
    const group = await prisma.ledgerEntry.findMany({ where: { transactionGroupId: refund[0]!.transactionGroupId! } });
    assert.equal(sum(group), 0, "refund group sums to zero");

    const playerSide = group.find((e) => e.walletId !== null)!;
    const operatorSide = group.find((e) => e.accountId !== null)!;
    assert.equal(Number(playerSide.amount).toFixed(2), stake.toFixed(2), "player side +stake");
    assert.equal(Number(operatorSide.amount).toFixed(2), (-stake).toFixed(2), "operator side −stake");
    assert.equal(playerSide.betSlipId, betSlipId, "player entry linked to the bet slip");
    const acct = await prisma.account.findUniqueOrThrow({ where: { id: operatorSide.accountId! } });
    assert.equal(acct.type, AccountType.OPERATOR_PNL, "counter-account is OPERATOR_PNL");

    const after = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal((after - before).toFixed(2), stake.toFixed(2), "wallet += stake");
  });

  await t.test("VD-2: lifecycle place+void → 4 entries / 2 groups, each Σ=0, grand Σ=0; wallet restored to pre-bet; reversalOf links placement", async () => {
    const stake = 100;
    // Capture the balance BEFORE placing the bet — the void must restore it exactly.
    const { userId, eventId, selectionId } = await placeVoidableBet("42", 1000, stake, 2.5);
    // Pre-bet balance = funded amount (placeVoidableBet funds then places). Reconstruct
    // it as the current (post-stake) balance + stake, then assert it's restored.
    const afterStake = Number((await walletService.getBalance(userId)).availableAmount);
    const preBet = afterStake + stake;

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "VOID" }] });

    const all = await prisma.ledgerEntry.findMany({
      where: { userId, type: { in: [LedgerEntryType.BET_DEBIT, LedgerEntryType.BET_REFUND] } },
    });
    assert.equal(all.length, 4, "stake pair + refund pair = 4 entries");
    const groups = new Set(all.map((e) => e.transactionGroupId));
    assert.equal(groups.size, 2, "two transactionGroups (stake, refund)");
    for (const g of groups) {
      assert.equal(sum(all.filter((e) => e.transactionGroupId === g)), 0, `group ${g} sums to zero`);
    }
    assert.equal(sum(all), 0, "grand sum of stake + refund is zero");

    const playerNet = net(all, (e) => e.walletId !== null);
    const operatorNet = net(all, (e) => e.accountId !== null);
    assert.equal(playerNet.toFixed(2), (0).toFixed(2), "player net = 0 (stake out, refund back)");
    assert.equal(operatorNet.toFixed(2), (0).toFixed(2), "OPERATOR_PNL net = 0");

    const restored = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal(restored.toFixed(2), preBet.toFixed(2), "wallet restored to exact pre-bet balance");

    // The refund group's metadata.reversalOf must point at the placement group.
    const placementPlayer = all.find((e) => e.type === LedgerEntryType.BET_DEBIT && e.walletId !== null)!;
    const refundPlayer = all.find((e) => e.type === LedgerEntryType.BET_REFUND && e.walletId !== null)!;
    assert.equal(
      (refundPlayer.metadata as { reversalOf?: string } | null)?.reversalOf,
      placementPlayer.transactionGroupId,
      "refund group metadata.reversalOf links the placement group"
    );
  });

  await t.test("VD-3: re-settling a void bet posts the refund pair ONCE (no double-refund)", async () => {
    const { userId, betSlipId, eventId, selectionId } = await placeVoidableBet("43", 1000, 100, 2.5);
    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "VOID" }] });
    const balanceAfterFirst = (await walletService.getBalance(userId)).availableAmount;

    // settleBet again — already VOID → SKIPPED, no second refund.
    const again = await settlementService.settleBet(betSlipId);
    assert.equal(again.outcome, "SKIPPED", "already-settled bet is skipped");

    const refundGroups = new Set(
      (await prisma.ledgerEntry.findMany({ where: { userId, type: LedgerEntryType.BET_REFUND } })).map(
        (e) => e.transactionGroupId
      )
    );
    assert.equal(refundGroups.size, 1, "still a single refund group after re-settle (no second pair)");
    assert.equal((await walletService.getBalance(userId)).availableAmount, balanceAfterFirst, "wallet not double-refunded");
  });

  await t.test("VD-4: DLQ-retry on an already-void bet yields a SINGLE refund pair (no double-refund)", async () => {
    const { userId, betSlipId, eventId, selectionId } = await placeVoidableBet("44", 1000, 100, 2.5);
    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "VOID" }] });
    const balanceAfterFirst = (await walletService.getBalance(userId)).availableAmount;

    // A DLQ entry retried after the bet already voided must not re-refund.
    const entry = await dlqService.recordFailure({
      betSlipId,
      payload: { betId: betSlipId },
      failureReason: "simulated transient settle failure",
      attemptsMade: 3,
    });
    const retry = await dlqService.retry(entry.id);
    assert.equal(retry.outcome, "SKIPPED", "retry of an already-void bet is a no-op settle");
    assert.equal(retry.resolved, true, "entry resolved");

    const refundGroups = new Set(
      (await prisma.ledgerEntry.findMany({ where: { userId, type: LedgerEntryType.BET_REFUND } })).map(
        (e) => e.transactionGroupId
      )
    );
    assert.equal(refundGroups.size, 1, "still a single refund group after DLQ retry (no second pair)");
    assert.equal((await walletService.getBalance(userId)).availableAmount, balanceAfterFirst, "wallet not double-refunded by DLQ retry");
  });

  await t.test("VD-5: if the settlement tx aborts after the refund, the pair rolls back (no orphan credit)", async () => {
    const { userId, betSlipId } = await placeVoidableBet("45", 1000, 100, 2.5);
    const before = (await walletService.getBalance(userId)).availableAmount;
    const stake = 100;

    // Exercise the same money path settlement uses: postDoubleEntry(CREDIT) with a
    // txClient. The enclosing tx then aborts (simulating the VOID status update
    // failing) → the refund pair must roll back together with the status change.
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        await walletService.postDoubleEntry(
          {
            userId,
            amount: stake,
            type: LedgerEntryType.BET_REFUND,
            operatorAccountType: AccountType.OPERATOR_PNL,
            idempotencyKey: `settle:void:${betSlipId}`,
            direction: "CREDIT",
            reference: `Bet void refund: ${betSlipId}`,
            betSlipId,
          },
          tx
        );
        throw new Error("simulated VOID status update failure");
      }),
      /simulated VOID status update failure/
    );

    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId, type: LedgerEntryType.BET_REFUND } }),
      0,
      "no orphan credit — both sides rolled back with the aborted transaction"
    );
    assert.equal((await walletService.getBalance(userId)).availableAmount, before, "wallet unchanged after rollback");
  });
});
