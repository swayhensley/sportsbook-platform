/**
 * Admin API test suite — B-08 (real Postgres).
 *
 * AM-1/AM-2: GET /api/v1/admin/metrics figures (GGR, bets, stakes, open
 *   liability) — money figures. Asserts AdminService.getMetrics() exactly equals
 *   an independent recompute over the same window, and that seeded bets move the
 *   numbers. Validated open (liability) and post-settlement (GGR/payouts).
 * AB-1/AB-2: GET /api/v1/admin/bets — cursor pagination + status filter.
 *
 * Metrics are global aggregates, so assertions compare the service output to a
 * hand-written aggregate query rather than to isolated per-user values.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import {
  prisma,
  BetStatus,
  EventStatus,
  MarketStatus,
  SelectionStatus,
} from "@repo/db";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService } from "../services/bet.service.js";
import { AdminService } from "../services/admin.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { SettlementService } from "../services/settlement.service.js";

function startOfUtcDay(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

async function recomputeMetrics(since: Date) {
  const [stake, pay, lia] = await Promise.all([
    prisma.betSlip.aggregate({ where: { createdAt: { gte: since } }, _count: { _all: true }, _sum: { stakeAmount: true } }),
    prisma.betSlip.aggregate({ where: { settledAt: { gte: since } }, _sum: { settledPayout: true } }),
    prisma.betSlip.aggregate({
      where: { status: { in: [BetStatus.PENDING, BetStatus.ACCEPTED, BetStatus.OPEN] } },
      _sum: { potentialPayout: true },
    }),
  ]);
  const stakeSum = Number(stake._sum.stakeAmount ?? 0);
  const paySum = Number(pay._sum.settledPayout ?? 0);
  return {
    betsToday: stake._count._all,
    stakesToday: stakeSum.toFixed(2),
    ggrToday: (stakeSum - paySum).toFixed(2),
    openLiability: Number(lia._sum.potentialPayout ?? 0).toFixed(2),
  };
}

test("Admin API integration (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const betService = new BetService();
  const compilerService = new OddsCompilerService();
  const oddsQueryService = new OddsQueryService();
  const settlementService = new SettlementService({ redis: null, queue: null });
  const adminService = new AdminService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  let testUserId = "";
  let testEventId = "";
  let testSportId = "";
  let testCompetitionId = "";
  const betIds: string[] = [];

  t.after(async () => {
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
        await prisma.oddsSnapshot.deleteMany({ where: { selection: { market: { eventId: testEventId } } } });
        await prisma.selection.deleteMany({ where: { market: { eventId: testEventId } } });
        await prisma.market.deleteMany({ where: { eventId: testEventId } });
        await prisma.sportEvent.deleteMany({ where: { id: testEventId } });
      }
      if (testCompetitionId) await prisma.competition.deleteMany({ where: { id: testCompetitionId } });
      if (testSportId) await prisma.sport.deleteMany({ where: { id: testSportId } });
    } catch (err) {
      console.error("[admin-api cleanup]", err);
    }
  });

  // ── Seed: user + funded wallet + event + 3 ACCEPTED bets ──────────────────────
  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone: `0788${rand}`,
    password: "Admin123!@#",
    email: `admin_${rand}@sportsbook.example`,
    firstName: "Admin",
    lastName: "Metrics",
  });
  testUserId = reg.user.id;

  await walletService.credit({
    userId: testUserId,
    amount: 5000,
    type: "DEPOSIT",
    idempotencyKey: `admin_dep_${rand}`,
    reference: "ADMIN_TEST_FUNDING",
  });

  const sport = await prisma.sport.create({
    data: { externalId: `admin_sport_${rand}`, name: "Admin Soccer", slug: `admin-soccer-${rand}` },
  });
  testSportId = sport.id;
  const comp = await prisma.competition.create({
    data: { sportId: sport.id, externalId: `admin_comp_${rand}`, name: "Admin League" },
  });
  testCompetitionId = comp.id;
  const event = await prisma.sportEvent.create({
    data: {
      sportId: sport.id,
      competitionId: comp.id,
      externalId: `admin_event_${rand}`,
      name: "Admin FC vs Metrics FC",
      homeName: "Admin FC",
      awayName: "Metrics FC",
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      status: EventStatus.SCHEDULED,
    },
  });
  testEventId = event.id;
  const market = await prisma.market.create({
    data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", status: MarketStatus.OPEN },
  });
  const selection = await prisma.selection.create({
    data: { marketId: market.id, providerSelectionId: "home", name: "Admin FC", status: SelectionStatus.ACTIVE, currentOdds: 2.0 },
  });
  await prisma.oddsSnapshot.createMany({ data: [{ selectionId: selection.id, odds: 2.0, source: "pinnacle" }] });
  await compilerService.compileEventOdds(testEventId);
  const oddsItem = await oddsQueryService.getSelectionOdds(selection.id);
  const acceptedOdds = oddsItem?.compiledOdds ?? "2.0";

  for (let i = 0; i < 3; i++) {
    const slip = await betService.placeBet(testUserId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId: selection.id, acceptedOdds }],
      idempotencyKey: `admin_bet_${rand}_${i}`,
    });
    betIds.push(slip.betSlipId);
  }

  const since = startOfUtcDay();

  // ── AM-1: metrics with bets still OPEN — service == independent recompute ─────
  await t.test("AM-1 — metrics match an independent recompute (open liability counts unsettled bets)", async () => {
    const metrics = await adminService.getMetrics(since);
    const expected = await recomputeMetrics(since);

    assert.equal(metrics.betsToday, expected.betsToday, "betsToday must match recompute");
    assert.equal(metrics.stakesToday, expected.stakesToday, "stakesToday must match recompute");
    assert.equal(metrics.ggrToday, expected.ggrToday, "ggrToday must match recompute");
    assert.equal(metrics.openLiability, expected.openLiability, "openLiability must match recompute");

    // Seeded bets are counted: my 3 ACCEPTED bets contribute to the totals.
    const mine = await prisma.betSlip.findMany({ where: { userId: testUserId } });
    assert.equal(mine.length, 3, "seeded 3 bets must exist");
    assert.ok(mine.every((b) => b.status === "ACCEPTED"), "my bets are open (ACCEPTED) at this point");
    assert.ok(metrics.betsToday >= 3, "global betsToday includes my 3 bets");

    // Open liability must include my bets' actual (tax-adjusted) potential payouts.
    const myPotential = mine.reduce((sum, b) => sum + Number(b.potentialPayout), 0);
    assert.ok(myPotential > 0, "seeded bets have a positive potential payout");
    assert.ok(
      Number(metrics.openLiability) >= myPotential,
      "open liability includes my open bets' potential payouts"
    );
  });

  // ── AM-2: after settlement, GGR reflects payouts ─────────────────────────────
  await t.test("AM-2 — GGR reflects settled payouts after settlement", async () => {
    await settlementService.settleEvent({
      eventId: testEventId,
      selections: [{ selectionId: selection.id, outcome: "WON" }],
    });

    const metrics = await adminService.getMetrics(since);
    const expected = await recomputeMetrics(since);

    assert.equal(metrics.stakesToday, expected.stakesToday);
    assert.equal(metrics.ggrToday, expected.ggrToday, "GGR = stakes − settled payouts");
    assert.equal(metrics.openLiability, expected.openLiability);

    // My bets are now WON and settled today → they contributed payouts.
    const settled = await prisma.betSlip.findMany({ where: { userId: testUserId } });
    assert.ok(settled.every((b) => b.status === "WON"), "all 3 bets settled WON");
    assert.ok(settled.every((b) => b.settledPayout != null), "settledPayout set on all");
  });

  // ── AB-1: cursor pagination ──────────────────────────────────────────────────
  await t.test("AB-1 — admin bets list paginates by cursor", async () => {
    const page1 = await adminService.listBets({ limit: 1 });
    assert.equal(page1.items.length, 1, "limit=1 returns one item");
    assert.ok(page1.nextCursor, "nextCursor present when more rows exist");

    const page2 = await adminService.listBets({ limit: 1, cursor: page1.nextCursor! });
    assert.equal(page2.items.length, 1);
    assert.notEqual(page2.items[0]!.id, page1.items[0]!.id, "page 2 returns a different bet");
  });

  // ── AB-2: status filter ──────────────────────────────────────────────────────
  await t.test("AB-2 — admin bets list filters by status", async () => {
    const won = await adminService.listBets({ status: BetStatus.WON, limit: 100 });
    assert.ok(won.items.every((b) => b.status === "WON"), "every returned bet has the filtered status");
    // My 3 settled WON bets must be visible to the admin list.
    const mine = won.items.filter((b) => b.userId === testUserId);
    assert.ok(mine.length >= 1, "admin can see my settled WON bets (cross-user)");
  });
});
