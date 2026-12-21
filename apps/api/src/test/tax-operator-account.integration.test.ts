/**
 * Kenya tax → OPERATOR_TAX routing — issue #62 (real Postgres).
 *
 * The withholding tax already computed by calculateKenyaTax at win-settlement is
 * re-classified out of OPERATOR_PNL into a dedicated OPERATOR_TAX account, via a
 * balanced N-entry ledger group:
 *   win → player +net (wallet) / OPERATOR_PNL −gross / OPERATOR_TAX +wht   (Σ=0)
 *
 * This is re-classification only: the tax rate/basis and the player's net credit
 * are unchanged — only WHERE the tax is ledgered changes.
 *
 *   TX-1 postLedgerGroup posts a balanced group AND rejects an unbalanced one at
 *        write time (no rows reach the DB) — the in-code Σ=0 guard
 *   TX-2 settle WON → 3-entry group Σ=0; OPERATOR_TAX balance += wht; player credited
 *        EXACTLY net (== calculateKenyaTax net) — no economic change
 *   TX-3 lifecycle place+win → 5 entries / 2 groups, grand Σ=0; OPERATOR_TAX holds the
 *        tax, OPERATOR_PNL holds the true margin (stake − gross)
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService, calculateKenyaTax } from "../services/bet.service.js";
import { SettlementService } from "../services/settlement.service.js";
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

// Operator-account balance = signed sum of its ledger entries (no stored total).
async function accountBalance(type: AccountType): Promise<number> {
  const acct = await prisma.account.findUniqueOrThrow({ where: { type } });
  const entries = await prisma.ledgerEntry.findMany({ where: { accountId: acct.id } });
  return sum(entries);
}

test("Kenya tax → OPERATOR_TAX routing (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService({ redis: null, queue: null });
  const settlementService = new SettlementService({ redis: null, queue: null });
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];
  const betSlipIds: string[] = [];
  const eventIds: string[] = [];
  const sportIds: string[] = [];
  const competitionIds: string[] = [];

  async function placeWinningBet(
    seq: string,
    funds: number,
    stake: number,
    odds: number
  ): Promise<{ userId: string; betSlipId: string; eventId: string; selectionId: string }> {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "TaxRoute123!",
      email: `tax_${seq}_${rand}@sportsbook.example`,
      firstName: "T",
      lastName: seq,
    });
    const userId = reg.user.id;
    userIds.push(userId);
    await walletService.credit({
      userId,
      amount: funds,
      type: LedgerEntryType.DEPOSIT,
      idempotencyKey: `tax_fund_${seq}_${rand}`,
      reference: "fund",
    });

    const sport = await prisma.sport.create({
      data: { externalId: `tax_sport_${seq}_${rand}`, name: "Tax Soccer", slug: `tax-soccer-${seq}-${rand}` },
    });
    sportIds.push(sport.id);
    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `tax_comp_${seq}_${rand}`, name: "Tax League" },
    });
    competitionIds.push(comp.id);
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `tax_event_${seq}_${rand}`,
        name: "Epsilon FC vs Zeta FC",
        homeName: "Epsilon FC",
        awayName: "Zeta FC",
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
        name: "Epsilon FC",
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
      idempotencyKey: `tax_bet_${seq}_${rand}`,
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
      console.error("[tax cleanup]", err);
    }
  });

  await t.test("TX-1: postLedgerGroup posts a balanced group and REJECTS an unbalanced one at write time", async () => {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `0799${rand}`.slice(0, 13),
      password: "TaxGuard123!",
      email: `taxguard_${rand}@sportsbook.example`,
      firstName: "G",
      lastName: "uard",
    });
    const userId = reg.user.id;
    userIds.push(userId);
    await walletService.credit({
      userId,
      amount: 500,
      type: LedgerEntryType.DEPOSIT,
      idempotencyKey: `taxguard_fund_${rand}`,
      reference: "fund",
    });

    // Balanced group → posts fine (player +50 / OPERATOR_PNL −50).
    const okKey = `taxguard:ok:${rand}`;
    const okRes = await walletService.postLedgerGroup({
      userId,
      entries: [
        { target: { kind: "WALLET" }, amount: 50, type: LedgerEntryType.ADJUSTMENT_CREDIT, idempotencyKey: okKey },
        { target: { kind: "ACCOUNT", accountType: AccountType.OPERATOR_PNL }, amount: -50, type: LedgerEntryType.ADJUSTMENT_CREDIT, idempotencyKey: `${okKey}:op` },
      ],
    });
    const okGroup = await prisma.ledgerEntry.findMany({ where: { transactionGroupId: okRes.transactionGroupId } });
    assert.equal(okGroup.length, 2, "balanced group posted both entries");
    assert.equal(centSum(okGroup), 0, "balanced group sums to zero");

    // Unbalanced group → rejected by the write-time guard, NOTHING written.
    const badKey = `taxguard:bad:${rand}`;
    await assert.rejects(
      walletService.postLedgerGroup({
        userId,
        entries: [
          { target: { kind: "WALLET" }, amount: 50, type: LedgerEntryType.ADJUSTMENT_CREDIT, idempotencyKey: badKey },
          { target: { kind: "ACCOUNT", accountType: AccountType.OPERATOR_PNL }, amount: -40, type: LedgerEntryType.ADJUSTMENT_CREDIT, idempotencyKey: `${badKey}:op` },
        ],
      }),
      /Unbalanced ledger group/
    );
    assert.equal(
      await prisma.ledgerEntry.count({ where: { idempotencyKey: { in: [badKey, `${badKey}:op`] } } }),
      0,
      "unbalanced group wrote no rows (guard fired before any insert)"
    );
  });

  await t.test("TX-2: settle WON → 3-entry group Σ=0; OPERATOR_TAX += wht; player credited net (unchanged)", async () => {
    const stake = 100;
    const { userId, betSlipId, eventId, selectionId } = await placeWinningBet("51", 1000, stake, 2.5);
    const before = Number((await walletService.getBalance(userId)).availableAmount);
    const taxBefore = await accountBalance(AccountType.OPERATOR_TAX);

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });

    // Settlement computes payout from the compiled leg odds — derive expected tax
    // from the same function against the bet's recorded odds.
    const settledSlip = await prisma.betSlip.findUniqueOrThrow({ where: { id: betSlipId } });
    const recalcOdds = Number(settledSlip.totalOdds);
    const { grossPayout, wht, netPayout } = calculateKenyaTax(stake, recalcOdds);
    assert.equal(Number(settledSlip.settledPayout).toFixed(2), netPayout.toFixed(2), "settledPayout is net (unchanged)");

    const win = await prisma.ledgerEntry.findMany({ where: { userId, type: LedgerEntryType.BET_WIN_CREDIT } });
    const group = await prisma.ledgerEntry.findMany({ where: { transactionGroupId: win[0]!.transactionGroupId! } });
    assert.equal(group.length, 3, "win is a 3-entry group");
    assert.equal(centSum(group), 0, "win group sums to zero");

    const playerSide = group.find((e) => e.walletId !== null)!;
    assert.equal(Number(playerSide.amount).toFixed(2), netPayout.toFixed(2), "player credited EXACTLY net (no economic change)");

    const taxAcct = await prisma.account.findUniqueOrThrow({ where: { type: AccountType.OPERATOR_TAX } });
    const pnlAcct = await prisma.account.findUniqueOrThrow({ where: { type: AccountType.OPERATOR_PNL } });
    const taxEntry = group.find((e) => e.accountId === taxAcct.id)!;
    const pnlEntry = group.find((e) => e.accountId === pnlAcct.id)!;
    assert.equal(Number(taxEntry.amount).toFixed(2), wht.toFixed(2), "OPERATOR_TAX entry = +wht");
    assert.equal(Number(pnlEntry.amount).toFixed(2), (-grossPayout).toFixed(2), "OPERATOR_PNL entry = −gross");

    const taxAfter = await accountBalance(AccountType.OPERATOR_TAX);
    assert.equal((taxAfter - taxBefore).toFixed(2), wht.toFixed(2), "OPERATOR_TAX balance += withheld tax");

    const after = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal((after - before).toFixed(2), netPayout.toFixed(2), "wallet += net payout (unchanged from prior behaviour)");
  });

  await t.test("TX-3: lifecycle place+win → 5 entries / 2 groups, grand Σ=0; PNL holds margin, TAX holds tax", async () => {
    const stake = 200;
    const pnlBefore = await accountBalance(AccountType.OPERATOR_PNL);
    const taxBefore = await accountBalance(AccountType.OPERATOR_TAX);
    const { userId, betSlipId, eventId, selectionId } = await placeWinningBet("52", 2000, stake, 3.0);

    await settlementService.settleEvent({ eventId, selections: [{ selectionId, outcome: "WON" }] });

    const settledSlip = await prisma.betSlip.findUniqueOrThrow({ where: { id: betSlipId } });
    const { grossPayout, wht } = calculateKenyaTax(stake, Number(settledSlip.totalOdds));

    const all = await prisma.ledgerEntry.findMany({
      where: { userId, type: { in: [LedgerEntryType.BET_DEBIT, LedgerEntryType.BET_WIN_CREDIT] } },
    });
    assert.equal(all.length, 5, "stake pair (2) + win group (3) = 5 entries");
    const groups = new Set(all.map((e) => e.transactionGroupId));
    assert.equal(groups.size, 2, "two transactionGroups (stake, win)");
    for (const g of groups) {
      assert.equal(centSum(all.filter((e) => e.transactionGroupId === g)), 0, `group ${g} sums to zero`);
    }
    assert.equal(centSum(all), 0, "grand sum across stake + win is zero");

    // OPERATOR_TAX accrued exactly the tax; OPERATOR_PNL accrued the true margin = stake − gross.
    const taxDelta = (await accountBalance(AccountType.OPERATOR_TAX)) - taxBefore;
    const pnlDelta = (await accountBalance(AccountType.OPERATOR_PNL)) - pnlBefore;
    assert.equal(taxDelta.toFixed(2), wht.toFixed(2), "OPERATOR_TAX holds the withheld tax");
    assert.equal(pnlDelta.toFixed(2), (stake - grossPayout).toFixed(2), "OPERATOR_PNL holds the true margin (stake − gross)");
  });
});
