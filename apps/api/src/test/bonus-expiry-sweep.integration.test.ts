/**
 * EXPIRY SWEEP — ADR-0006 Phase B-impl-7 (real Postgres, zero mocks). The final
 * state-machine transition: grants past `expiresAt` still ACTIVE/WAGERING are swept to
 * EXPIRED and their remaining bonus bucket is forfeited to OPERATOR_PROMO (the mirror
 * of activation's credit, D10). Plus the lag-window hardening + the reader audit that
 * proves the EXISTING terminal rules already generalise to EXPIRED with zero new code.
 *
 * The sweep is exercised via BonusService.sweepExpiredGrants(now) — `now` is injectable
 * so the logic is proven without waiting on the real BullMQ timer.
 *
 *   EX-1 overdue ACTIVE grant swept → EXPIRED (expiredAt set), remaining bonus forfeited
 *        (Σ=0 pair to OPERATOR_PROMO), bucket 0.
 *   EX-2 overdue WAGERING grant → same; partial progress survives, remainder forfeits.
 *   EX-3 lag window — past expiresAt but NOT yet swept → getFundingGrant null, placement
 *        is CASH-funded, the bonus bucket is untouched until the sweep.
 *   EX-4 in-flight bonus bet settles AFTER expiry — WON → winnings to CASH; VOID → refund
 *        to CASH; accrual no-ops on the EXPIRED grant. (Zero new routing code.)
 *   EX-5 race — clearing vs expiry contend; whichever CAS lands first wins, the loser
 *        no-ops, money moves exactly once (converted OR forfeited, never both).
 *   EX-6 idempotent — re-running the sweep expires nothing twice; empty bucket → no
 *        vacuous forfeit posting (the CL-7 pattern).
 *   EX-7 non-overdue grants are untouched by the sweep.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BonusService } from "../services/bonus.service.js";
import { BetService } from "../services/bet.service.js";
import { SettlementService } from "../services/settlement.service.js";
import { calculateKenyaTax } from "../services/bet.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { config } from "../config.js";
import {
  prisma,
  AccountType,
  BalanceKind,
  BonusStatus,
  LedgerEntryType,
  EventStatus,
  MarketStatus,
  SelectionStatus,
} from "@repo/db";

function sum(entries: { amount: unknown }[]): number {
  return entries.reduce((s, e) => s + Number(e.amount), 0);
}

/**
 * A PrismaClient view whose bonusGrant.findMany is forced to return chosen rows —
 * every other query, including the $transaction and the per-grant CAS updateMany
 * inside it, still hits the REAL database. Simulates the sweep scan picking up a
 * grant as overdue that a concurrent clearing settlement then drove terminal, so
 * the per-grant CAS matches zero rows (the loser path in expireGrant).
 */
function withSweepSelectionOverride(
  realDb: typeof prisma,
  rows: { id: string; userId: string }[]
): typeof prisma {
  const bonusGrant = new Proxy(realDb.bonusGrant, {
    get(target, prop, receiver) {
      if (prop === "findMany") return async () => rows;
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return new Proxy(realDb, {
    get(target, prop, receiver) {
      if (prop === "bonusGrant") return bonusGrant;
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

test("Bonus expiry sweep — forfeit + lag guard + terminal-rule generalisation (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const bonusService = new BonusService();
  const betService = new BetService({ redis: null, queue: null });
  const settlementService = new SettlementService({ redis: null, queue: null });
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const bonusAmount = config.registrationBonusAmount; // 300

  const userIds: string[] = [];
  const eventIds: string[] = [];
  const sportIds: string[] = [];
  const competitionIds: string[] = [];

  async function seedSelection(
    seq: string,
    homeOdds: number,
    awayOdds: number
  ): Promise<{ eventId: string; selectionId: string; acceptedOdds: string }> {
    const sport = await prisma.sport.create({
      data: { externalId: `ex_sport_${seq}_${rand}`, name: "EX Soccer", slug: `ex-soccer-${seq}-${rand}` },
    });
    sportIds.push(sport.id);
    const comp = await prisma.competition.create({
      data: { sportId: sport.id, externalId: `ex_comp_${seq}_${rand}`, name: "EX League" },
    });
    competitionIds.push(comp.id);
    const event = await prisma.sportEvent.create({
      data: {
        sportId: sport.id,
        competitionId: comp.id,
        externalId: `ex_event_${seq}_${rand}`,
        name: "Home FC vs Away FC",
        homeName: "Home FC",
        awayName: "Away FC",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: EventStatus.SCHEDULED,
      },
    });
    eventIds.push(event.id);
    const market = await prisma.market.create({
      data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", status: MarketStatus.OPEN },
    });
    const home = await prisma.selection.create({
      data: { marketId: market.id, providerSelectionId: "home", name: "Home FC", status: SelectionStatus.ACTIVE, currentOdds: homeOdds },
    });
    const away = await prisma.selection.create({
      data: { marketId: market.id, providerSelectionId: "away", name: "Away FC", status: SelectionStatus.ACTIVE, currentOdds: awayOdds },
    });
    await prisma.oddsSnapshot.createMany({
      data: [
        { selectionId: home.id, odds: homeOdds, source: "pinnacle" },
        { selectionId: away.id, odds: awayOdds, source: "pinnacle" },
      ],
    });
    await compilerService.compileEventOdds(event.id);
    const acceptedOdds = (await oddsQueryService.getSelectionOdds(home.id))?.compiledOdds ?? String(homeOdds);
    return { eventId: event.id, selectionId: home.id, acceptedOdds };
  }

  async function makeActiveBonusUser(seq: string, cash = 0): Promise<{ userId: string; grantId: string }> {
    const reg = await authService.register({
      dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Expire123!",
      email: `expire_${seq}_${rand}@sportsbook.example`,
      firstName: "E",
      lastName: seq,
    });
    userIds.push(reg.user.id);
    await bonusService.createRegistrationGrant({ userId: reg.user.id });
    const act = await bonusService.activateRegistrationGrant({ userId: reg.user.id });
    assert.equal(act.activated, true, "precondition: grant ACTIVE, bonusAmount funded");
    if (cash > 0) {
      await walletService.credit({ userId: reg.user.id, amount: cash, type: "DEPOSIT", idempotencyKey: `ex_cash_${seq}_${rand}`, reference: "fund" });
    }
    const grant = await prisma.bonusGrant.findFirstOrThrow({ where: { userId: reg.user.id } });
    return { userId: reg.user.id, grantId: grant.id };
  }

  // Backdate expiresAt so the grant is overdue for the sweep (simulates the 30-day
  // window having elapsed, without waiting).
  async function makeOverdue(grantId: string): Promise<void> {
    await prisma.bonusGrant.update({ where: { id: grantId }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  }

  async function setRequirement(grantId: string, required: number): Promise<void> {
    await prisma.bonusGrant.update({ where: { id: grantId }, data: { wageringRequired: required } });
  }

  // Place a qualifying bonus-funded bet on a fresh 2-way market (grant must still be
  // live — placement's getFundingGrant requires expiresAt > now).
  async function placeBonusBet(
    userId: string,
    seq: string,
    stake: number,
    homeOdds = 2.5,
    awayOdds = 2.5
  ): Promise<{ betSlipId: string; eventId: string; selectionId: string; compiledOdds: number }> {
    const { eventId, selectionId, acceptedOdds } = await seedSelection(seq, homeOdds, awayOdds);
    const slip = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: stake.toFixed(2),
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: `ex_bet_${seq}_${rand}`,
    });
    return { betSlipId: slip.betSlipId, eventId, selectionId, compiledOdds: Number(acceptedOdds) };
  }

  async function expirePosting(grantId: string) {
    return prisma.ledgerEntry.findMany({ where: { idempotencyKey: { startsWith: `bonusgrant:expire:${grantId}` } } });
  }

  t.after(async () => {
    try {
      await prisma.bonusWageringContribution.deleteMany({ where: { bonusGrant: { userId: { in: userIds } } } });
      await prisma.betLeg.deleteMany({ where: { betSlip: { userId: { in: userIds } } } });
      await prisma.betSlip.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.bonusGrant.deleteMany({ where: { userId: { in: userIds } } });
      for (const uid of userIds) {
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.paymentTransaction.deleteMany({ where: { userId: uid } });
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
      console.error("[bonus-expiry-sweep cleanup]", err);
    }
  });

  await t.test("EX-1: overdue ACTIVE grant swept → EXPIRED, remaining bonus forfeited to OPERATOR_PROMO (Σ=0), bucket 0", async () => {
    const { userId, grantId } = await makeActiveBonusUser("71");
    await makeOverdue(grantId);

    const res = await bonusService.sweepExpiredGrants(new Date());
    assert.equal(res.swept, 1, "one grant swept");

    const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(grant.status, BonusStatus.EXPIRED, "grant → EXPIRED");
    assert.notEqual(grant.expiredAt, null, "expiredAt set");

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), 0, "bonus bucket forfeited to 0");
    assert.equal(Number(wallet.availableAmount), 0, "no leak to cash");

    // Forfeit is a balanced pair: player −bonus (BONUS) / OPERATOR_PROMO +bonus, Σ=0.
    const pair = await expirePosting(grantId);
    assert.equal(pair.length, 2, "forfeit is a balanced pair");
    assert.equal(Number(sum(pair).toFixed(2)), 0, "forfeit pair sums to zero");
    const playerLeg = pair.find((e) => e.walletId !== null)!;
    const operatorLeg = pair.find((e) => e.accountId !== null)!;
    assert.equal(playerLeg.balanceKind, BalanceKind.BONUS, "player leg debits the BONUS bucket");
    assert.equal(Number(playerLeg.amount), -bonusAmount, "player leg = −remaining bonus");
    assert.equal(playerLeg.bonusGrantId, grantId, "player leg tagged to the grant");
    const promo = await prisma.account.findUniqueOrThrow({ where: { type: AccountType.OPERATOR_PROMO } });
    assert.equal(operatorLeg.accountId, promo.id, "operator leg credits OPERATOR_PROMO (mirror of activation)");
    assert.equal(Number(operatorLeg.amount), bonusAmount, "operator leg = +remaining bonus");
  });

  await t.test("EX-2: overdue WAGERING grant → EXPIRED; partial progress survives, remainder forfeits", async () => {
    const { userId, grantId } = await makeActiveBonusUser("72");
    const bet = await placeBonusBet(userId, "72", 100); // bucket 300 → 200
    await settlementService.settleEvent({ eventId: bet.eventId, selections: [{ selectionId: bet.selectionId, outcome: "LOST" }] });
    const wagering = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(wagering.status, BonusStatus.WAGERING, "precondition: WAGERING with partial progress");
    assert.equal(Number(wagering.wageringProgress), 100, "progress = 100");

    await makeOverdue(grantId);
    const res = await bonusService.sweepExpiredGrants(new Date());
    assert.equal(res.swept, 1, "swept");

    const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(grant.status, BonusStatus.EXPIRED, "WAGERING → EXPIRED");
    assert.equal(Number(grant.wageringProgress), 100, "partial progress NOT wiped (audit)");
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.bonusAmount), 0, "remaining 200 forfeited");
    const pair = await expirePosting(grantId);
    assert.equal(Number(pair.find((e) => e.walletId !== null)!.amount), -(bonusAmount - 100), "forfeit = the 200 remainder");
  });

  await t.test("EX-3: lag window — overdue but unswept grant does NOT fund a bet (getFundingGrant null), placement is CASH-funded", async () => {
    const { userId, grantId } = await makeActiveBonusUser("73", /* cash */ 200);
    await makeOverdue(grantId); // past expiresAt, sweep NOT run

    // The real-time guard: an overdue grant is not a funding grant.
    assert.equal(await bonusService.getFundingGrant(userId), null, "getFundingGrant excludes an overdue grant");

    // Bonus bucket is still 300 (unswept), but the bet must draw CASH, not bonus.
    const { eventId, selectionId, acceptedOdds } = await seedSelection("73", 2.5, 2.5);
    const slip = await betService.placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: `ex_lag_${rand}`,
    });
    const betSlip = await prisma.betSlip.findUniqueOrThrow({ where: { id: slip.betSlipId } });
    assert.equal(betSlip.bonusGrantId, null, "bet is CASH-funded, not tied to the overdue grant");
    const debit = await prisma.ledgerEntry.findFirstOrThrow({ where: { betSlipId: slip.betSlipId, type: LedgerEntryType.BET_DEBIT, walletId: { not: null } } });
    assert.equal(debit.balanceKind, BalanceKind.CASH, "stake debits CASH");
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wallet.availableAmount), 100, "cash debited (200 − 100)");
    assert.equal(Number(wallet.bonusAmount), bonusAmount, "bonus bucket untouched until the sweep");
  });

  await t.test("EX-4: in-flight bonus bets settling AFTER expiry — WON→CASH, VOID→CASH, accrual no-ops (zero new routing code)", async () => {
    const { userId, grantId } = await makeActiveBonusUser("74");
    const won = await placeBonusBet(userId, "74a", 100); // bucket 300 → 200
    const voided = await placeBonusBet(userId, "74b", 100); // bucket 200 → 100

    await makeOverdue(grantId);
    await bonusService.sweepExpiredGrants(new Date()); // grant EXPIRED, remaining 100 forfeited
    const expired = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(expired.status, BonusStatus.EXPIRED, "grant expired before the in-flight bets settle");
    const expiredAt0 = expired.expiredAt;
    assert.equal(Number((await prisma.wallet.findUniqueOrThrow({ where: { userId } })).bonusAmount), 0, "bucket forfeited");

    // WON on the EXPIRED grant → winnings routed to CASH (live-set excludes EXPIRED).
    const netPayout = calculateKenyaTax(100, won.compiledOdds).netPayout;
    await settlementService.settleEvent({ eventId: won.eventId, selections: [{ selectionId: won.selectionId, outcome: "WON" }] });
    const wAfterWin = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wAfterWin.availableAmount).toFixed(2), netPayout.toFixed(2), "winnings booked to CASH, not a dead bonus bucket");
    assert.equal(Number(wAfterWin.bonusAmount), 0, "bonus bucket stays 0 (no revival)");

    // VOID on the EXPIRED grant → refund routed to CASH (terminal-set includes EXPIRED).
    await settlementService.settleEvent({ eventId: voided.eventId, selections: [{ selectionId: voided.selectionId, outcome: "VOID" }] });
    const wAfterVoid = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(Number(wAfterVoid.availableAmount).toFixed(2), (netPayout + 100).toFixed(2), "void stake refunded to CASH");
    assert.equal(Number(wAfterVoid.bonusAmount), 0, "bonus bucket still 0 after the void refund");

    // No re-expire / no conversion; grant untouched (accrual CAS no-ops on EXPIRED).
    const grant2 = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(grant2.status, BonusStatus.EXPIRED, "grant stays EXPIRED");
    assert.deepEqual(grant2.expiredAt, expiredAt0, "expiredAt unchanged");
    assert.equal((await expirePosting(grantId)).length, 2, "still exactly one forfeit pair (no double-forfeit)");
    assert.equal(await prisma.ledgerEntry.count({ where: { bonusGrantId: grantId, type: LedgerEntryType.BONUS_DEBIT, reference: { contains: "cleared" } } }), 0, "no CLEARED conversion fired on the EXPIRED grant");
  });

  await t.test("EX-5: race — clearing vs expiry resolve to exactly one terminal state; money moves once", async () => {
    // Contention is forced deterministically by CALL ORDER (not real threads): each CAS
    // is guarded on the prior status, so whichever runs first wins and the other no-ops.

    // (A) clearing wins: settle the crossing bet BEFORE the sweep → CLEARED + converted;
    // the later sweep excludes the now-terminal grant. (Owner rule: clearing is
    // time-agnostic — a met requirement clears even past expiresAt.)
    {
      const { userId, grantId } = await makeActiveBonusUser("75a");
      await setRequirement(grantId, 100);
      const bet = await placeBonusBet(userId, "75a", 100);
      await makeOverdue(grantId); // overdue, but the crossing settlement runs first
      await settlementService.settleEvent({ eventId: bet.eventId, selections: [{ selectionId: bet.selectionId, outcome: "WON" }] });
      const swept = await bonusService.sweepExpiredGrants(new Date());

      const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
      assert.equal(grant.status, BonusStatus.CLEARED, "clearing won the race");
      assert.equal(swept.swept, 0, "sweep found nothing to expire (already CLEARED)");
      assert.equal((await expirePosting(grantId)).length, 0, "no forfeit posting");
      assert.ok(Number((await prisma.wallet.findUniqueOrThrow({ where: { userId } })).availableAmount) > 0, "money converted to cash, once");
    }

    // (B) expiry wins: run the sweep BEFORE the crossing settlement → EXPIRED + forfeited;
    // the later settlement's clearing CAS (WAGERING→CLEARED) matches zero rows and the
    // winnings route to CASH.
    {
      const { userId, grantId } = await makeActiveBonusUser("75b");
      await setRequirement(grantId, 100);
      const bet = await placeBonusBet(userId, "75b", 100);
      const netPayout = calculateKenyaTax(100, bet.compiledOdds).netPayout;
      await makeOverdue(grantId);
      const swept = await bonusService.sweepExpiredGrants(new Date()); // expiry wins
      assert.equal(swept.swept, 1, "sweep expired the grant");
      await settlementService.settleEvent({ eventId: bet.eventId, selections: [{ selectionId: bet.selectionId, outcome: "WON" }] });

      const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
      assert.equal(grant.status, BonusStatus.EXPIRED, "expiry won the race");
      const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
      assert.equal(Number(wallet.bonusAmount), 0, "forfeited (not converted)");
      assert.equal(Number(wallet.availableAmount).toFixed(2), netPayout.toFixed(2), "winnings to CASH; no double money-move");
      assert.equal((await expirePosting(grantId)).length, 2, "money moved once — the forfeit pair");
    }
  });

  await t.test("EX-6: sweep is idempotent (re-run expires nothing twice) and an empty bucket makes no vacuous posting", async () => {
    // Idempotency: two sweeps, one forfeit.
    const { userId, grantId } = await makeActiveBonusUser("76");
    await makeOverdue(grantId);
    const first = await bonusService.sweepExpiredGrants(new Date());
    assert.equal(first.swept, 1, "first sweep expires it");
    const expiredAt0 = (await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } })).expiredAt;
    const second = await bonusService.sweepExpiredGrants(new Date());
    assert.equal(second.swept, 0, "second sweep is a no-op (already EXPIRED, excluded)");
    assert.deepEqual((await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } })).expiredAt, expiredAt0, "expiredAt unchanged");
    assert.equal((await expirePosting(grantId)).length, 2, "exactly one forfeit pair");

    // Empty bucket (all bonus wagered away): grant still EXPIRES, but no forfeit posting.
    const drained = await makeActiveBonusUser("76b");
    const bet = await placeBonusBet(drained.userId, "76b", bonusAmount); // all-in → bucket 0
    await settlementService.settleEvent({ eventId: bet.eventId, selections: [{ selectionId: bet.selectionId, outcome: "LOST" }] });
    assert.equal(Number((await prisma.wallet.findUniqueOrThrow({ where: { userId: drained.userId } })).bonusAmount), 0, "bucket already empty");
    await makeOverdue(drained.grantId);
    const res = await bonusService.sweepExpiredGrants(new Date());
    assert.equal(res.swept, 1, "empty-bucket grant still counts as swept");
    const g = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: drained.grantId } });
    assert.equal(g.status, BonusStatus.EXPIRED, "grant EXPIRED");
    assert.equal((await expirePosting(drained.grantId)).length, 0, "no vacuous forfeit posting for an empty bucket");
  });

  await t.test("EX-7: non-overdue grants are untouched by the sweep", async () => {
    const { userId, grantId } = await makeActiveBonusUser("77"); // expiresAt = now + 30d (future)
    const res = await bonusService.sweepExpiredGrants(new Date());
    assert.equal(res.swept, 0, "nothing overdue → nothing swept");
    const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(grant.status, BonusStatus.ACTIVE, "grant stays ACTIVE");
    assert.equal(grant.expiredAt, null, "expiredAt untouched");
    assert.equal(Number((await prisma.wallet.findUniqueOrThrow({ where: { userId } })).bonusAmount), bonusAmount, "bonus intact");
    assert.equal((await expirePosting(grantId)).length, 0, "no forfeit posting");
  });

  await t.test("EX-8: per-grant CAS loses (grant went terminal after the scan) → no-op, no forfeit posting", async () => {
    // EX-5 forces contention at the SWEEP SCAN (findMany excludes the now-terminal
    // grant). This closes the other window: the scan already picked the grant up, but
    // a concurrent clearing settlement drove it terminal before the per-grant CAS runs.
    const { userId, grantId } = await makeActiveBonusUser("78");
    await makeOverdue(grantId);
    // The concurrent settlement CLEARED it after the scan but before this CAS.
    await prisma.bonusGrant.update({ where: { id: grantId }, data: { status: BonusStatus.CLEARED } });

    // Force the scan to still yield the grant; the per-grant CAS (ACTIVE/WAGERING only)
    // then matches zero rows and the grant no-ops. Everything but the scan is the real DB.
    const racedService = new BonusService({
      db: withSweepSelectionOverride(prisma, [{ id: grantId, userId }]),
    });
    const res = await racedService.sweepExpiredGrants(new Date());
    assert.equal(res.swept, 0, "the lost CAS counts this grant as not swept");

    const grant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grantId } });
    assert.equal(grant.status, BonusStatus.CLEARED, "status unchanged — the sweep did not force-expire it");
    assert.equal(grant.expiredAt, null, "no expiredAt written on the lost CAS");
    assert.equal((await expirePosting(grantId)).length, 0, "no forfeit posting on the no-op path (money moves exactly once)");
  });
});
