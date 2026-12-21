/**
 * MONEY-PATH × CSRF GATE — real Postgres, real auth cookie flow.
 *
 * The auth-hardening PR put a CSRF double-submit check in front of every
 * cookie-authenticated mutation. This proves each money FLOW still COMPLETES
 * through the cookie+CSRF path (positive proof — not 403), and posts the
 * expected ledger:
 *
 *   MG-1 deposit (STK init)   — cookie+CSRF → 202; confirmed callback posts the
 *                               deposit pair +player / −OPERATOR_BANK_CLEARING (Σ=0)
 *   MG-2 withdrawal (B2C req) — cookie+CSRF → 202; hold pair −player / +OPERATOR_BANK_CLEARING (Σ=0)
 *   MG-3 placement           — cookie+CSRF → 201; stake debit −player / +OPERATOR_PNL (Σ=0)
 *   MG-4 cashout             — cookie+CSRF → passes CSRF, then 403 CASHOUT_DISABLED (flag-gated off for launch, not CSRF_FAILED)
 *
 * Each flow also asserts the gate is live: the SAME request WITHOUT the
 * X-CSRF-Token header is rejected 403 (CSRF_FAILED).
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import {
  prisma,
  EventStatus,
  MarketStatus,
  SelectionStatus,
  AccountType,
  LedgerEntryType,
  VerificationStatus,
  PaymentType,
  PaymentStatus,
} from "@repo/db";
import { authRoutes } from "../routes/auth.js";
import { mpesaPaymentRoute } from "../routes/payments/mpesa.route.js";
import { withdrawalRoute } from "../routes/payments/withdrawal.route.js";
import { betsPlaceRoute } from "../routes/bets/place.route.js";
import { betsV1Routes } from "../routes/bets.v1.js";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BetService } from "../services/bet.service.js";
import { MpesaService } from "../services/mpesa.service.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import type { DarajaClient } from "../lib/daraja.client.js";
import type { DarajaB2CClient } from "../lib/daraja-b2c.client.js";

const PASSWORD = "MoneyGate1!";

// ── cookie-flow helpers ──────────────────────────────────────────────────────

function cookieJar(res: { headers: Record<string, unknown> }): Record<string, string> {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? (raw as string[]) : raw ? [raw as string] : [];
  const jar: Record<string, string> = {};
  for (const c of list) {
    const pair = c.split(";")[0]!;
    const i = pair.indexOf("=");
    if (i > 0) jar[pair.slice(0, i)] = pair.slice(i + 1);
  }
  return jar;
}

/** Log in through the real HTTP route and return the cookie header + CSRF token. */
async function loginCookies(app: FastifyInstance, identifier: string) {
  const res = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    payload: { identifier, password: PASSWORD },
  });
  assert.equal(res.statusCode, 200, `login should succeed: ${res.body}`);
  const jar = cookieJar(res);
  assert.ok(jar["sportsbook_platform_access_token"], "login set an access cookie");
  assert.ok(jar["sportsbook_platform_csrf"], "login set a CSRF cookie");
  const cookieHeader = Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  return { cookieHeader, csrf: jar["sportsbook_platform_csrf"]! };
}

type LedgerRow = { amount: unknown; walletId: string | null; accountId: string | null; transactionGroupId: string | null };

const sum = (entries: { amount: unknown }[]): number =>
  entries.reduce((s, e) => s + Number(e.amount), 0);

/**
 * Bounded retry for an idempotent op. Absorbs the documented slow-disk Postgres
 * flake where the deposit webhook's interactive transaction occasionally trips
 * its 5s timeout (env, not logic). processWebhookCallback is idempotent
 * (postDoubleEntry keyed on `mpesa_credit_${checkoutId}`), so a retry can never
 * double-credit.
 */
async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw last;
}

// ── shared services / cleanup ────────────────────────────────────────────────

const authService = new AuthService();
const walletService = new WalletService();
const compiler = new OddsCompilerService();
const oddsQuery = new OddsQueryService();

const userIds: string[] = [];
const eventIds: string[] = [];
const compIds: string[] = [];
const sportIds: string[] = [];

async function makeUser(seq: string, opts: { funds?: number; verified?: boolean } = {}) {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const email = `mg_${seq}_${rand}@sportsbook.example`;
  const phone = `07${seq}${rand}`.slice(0, 13);
  const reg = await authService.register({ dateOfBirth: "1990-01-01", phone, password: PASSWORD, email, firstName: "MG", lastName: seq });
  userIds.push(reg.user.id);
  if (opts.verified) {
    await prisma.user.update({ where: { id: reg.user.id }, data: { verificationStatus: VerificationStatus.VERIFIED } });
  }
  if (opts.funds) {
    await walletService.credit({
      userId: reg.user.id,
      amount: opts.funds,
      type: "DEPOSIT",
      idempotencyKey: `mg_fund_${seq}_${rand}`,
      reference: "gate-fund",
    });
  }
  return { userId: reg.user.id, email, phone };
}

async function seedSelection() {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const sport = await prisma.sport.create({ data: { externalId: `mg_sport_${rand}`, name: "Gate Soccer", slug: `mg-soccer-${rand}` } });
  sportIds.push(sport.id);
  const comp = await prisma.competition.create({ data: { sportId: sport.id, externalId: `mg_comp_${rand}`, name: "Gate League" } });
  compIds.push(comp.id);
  const event = await prisma.sportEvent.create({
    data: {
      sportId: sport.id,
      competitionId: comp.id,
      externalId: `mg_event_${rand}`,
      name: "Alpha FC vs Beta FC",
      homeName: "Alpha FC",
      awayName: "Beta FC",
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      status: EventStatus.SCHEDULED,
    },
  });
  eventIds.push(event.id);
  const market = await prisma.market.create({
    data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", marketType: "ONE_X_TWO", status: MarketStatus.OPEN },
  });
  const selection = await prisma.selection.create({
    data: { marketId: market.id, providerSelectionId: "home", name: "Alpha FC", status: SelectionStatus.ACTIVE, currentOdds: 2.1 },
  });
  await prisma.oddsSnapshot.createMany({ data: [{ selectionId: selection.id, odds: 2.0, source: "bet365" }] });
  await compiler.compileEventOdds(event.id);
  return selection.id;
}

test("Money-path CSRF gate (real Postgres, cookie auth)", async (t) => {
  t.after(async () => {
    try {
      for (const uid of userIds) {
        await prisma.betLeg.deleteMany({ where: { betSlip: { userId: uid } } });
        await prisma.betSlip.deleteMany({ where: { userId: uid } });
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
      for (const cid of compIds) await prisma.competition.deleteMany({ where: { id: cid } });
      for (const sid of sportIds) await prisma.sport.deleteMany({ where: { id: sid } });
    } catch (err) {
      console.error("[money-gate cleanup]", err);
    }
  });

  // ── MG-1: DEPOSIT (STK init) ────────────────────────────────────────────────
  await t.test("MG-1 deposit STK init survives CSRF; confirmed callback posts Σ=0 deposit pair", async () => {
    const fakeDaraja = { stkPush: async () => "ws_CO_deposit_gate" } as unknown as DarajaClient;
    const mpesaService = new MpesaService({ daraja: fakeDaraja, redis: null, queue: null });

    const app = Fastify({ logger: false });
    await app.register(authRoutes, { prefix: "/api/v1/auth", redis: null });
    await app.register(mpesaPaymentRoute, { prefix: "/api/v1/payments/mpesa", mpesaService });
    await app.ready();

    const { email, userId } = await makeUser("21");
    const { cookieHeader, csrf } = await loginCookies(app, email);
    const payload = { amount: 500, phone: "0712345678" };

    // Gate is live: cookie auth, NO CSRF header → 403.
    const blocked = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: { cookie: cookieHeader },
      payload,
    });
    assert.equal(blocked.statusCode, 403, "no CSRF → blocked");
    assert.equal(blocked.json().code, "CSRF_FAILED");

    // Real path: cookie + matching CSRF header → 202 success.
    const ok = await app.inject({
      method: "POST",
      url: "/api/v1/payments/mpesa/initiate",
      headers: { cookie: cookieHeader, "x-csrf-token": csrf },
      payload,
    });
    assert.equal(ok.statusCode, 202, `deposit init should succeed: ${ok.body}`);
    const checkoutId = ok.json().checkoutRequestId as string;
    assert.ok(checkoutId, "checkoutRequestId returned");

    // A PENDING deposit transaction exists; no ledger yet (credit is callback-driven).
    const tx = await prisma.paymentTransaction.findFirstOrThrow({
      where: { userId, type: PaymentType.DEPOSIT, providerReference: checkoutId },
    });
    assert.equal(tx.status, PaymentStatus.PENDING);

    // Drive the confirmed callback (not CSRF-gated — Daraja → us) to prove the
    // money lands as a balanced double-entry pair.
    await withRetry(() =>
      mpesaService.processWebhookCallback({
        Body: {
          stkCallback: {
            MerchantRequestID: "m1",
            CheckoutRequestID: checkoutId,
            ResultCode: 0,
            ResultDesc: "Success",
            CallbackMetadata: { Item: [{ Name: "MpesaReceiptNumber", Value: "RCPT1" }] },
          },
        },
      })
    );

    const depositEntries = await prisma.ledgerEntry.findMany({ where: { userId, type: LedgerEntryType.DEPOSIT } });
    assert.equal(depositEntries.length, 2, "deposit posts a double-entry pair");
    assert.equal(sum(depositEntries), 0, "deposit pair sums to zero");
    const player = depositEntries.find((e: LedgerRow) => e.walletId !== null)!;
    const operator = depositEntries.find((e: LedgerRow) => e.accountId !== null)!;
    assert.equal(Number(player.amount), 500, "player +amount");
    const acct = await prisma.account.findUniqueOrThrow({ where: { id: operator.accountId! } });
    assert.equal(acct.type, AccountType.OPERATOR_BANK_CLEARING);
    assert.equal((await walletService.getBalance(userId)).availableAmount, "500.00", "balance credited");

    await app.close();
  });

  // ── MG-2: WITHDRAWAL (B2C request) ──────────────────────────────────────────
  await t.test("MG-2 withdrawal B2C request survives CSRF; hold pair Σ=0", async () => {
    const fakeB2C = { paymentRequest: async () => "ws_CO_withdraw_gate" } as unknown as DarajaB2CClient;
    const withdrawalService = new WithdrawalService({ b2cClient: fakeB2C, redis: null, queue: null });

    const app = Fastify({ logger: false });
    await app.register(authRoutes, { prefix: "/api/v1/auth", redis: null });
    await app.register(withdrawalRoute, { prefix: "/api/v1/payments/withdrawal", withdrawalService, redis: null });
    await app.ready();

    const { email, userId, phone } = await makeUser("22", { funds: 1000, verified: true });
    const { cookieHeader, csrf } = await loginCookies(app, email);
    // The payout destination is pinned to the account's registered number, so the
    // body `phone` must assert that same line (this test is about CSRF, not routing).
    const payload = { amount: 600, phone }; // ≤ reauth threshold → no OTP step-up

    const blocked = await app.inject({
      method: "POST",
      url: "/api/v1/payments/withdrawal/",
      headers: { cookie: cookieHeader },
      payload,
    });
    assert.equal(blocked.statusCode, 403, "no CSRF → blocked");

    const ok = await app.inject({
      method: "POST",
      url: "/api/v1/payments/withdrawal/",
      headers: { cookie: cookieHeader, "x-csrf-token": csrf },
      payload,
    });
    assert.equal(ok.statusCode, 202, `withdrawal request should succeed: ${ok.body}`);

    const holdPlayer = await prisma.ledgerEntry.findFirstOrThrow({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD, walletId: { not: null } },
    });
    const group = await prisma.ledgerEntry.findMany({ where: { transactionGroupId: holdPlayer.transactionGroupId! } });
    assert.equal(group.length, 2, "hold is a pair");
    assert.equal(sum(group), 0, "hold pair sums to zero");
    assert.equal(Number(holdPlayer.amount), -600, "player −amount");
    const operator = group.find((e: LedgerRow) => e.accountId !== null)!;
    const acct = await prisma.account.findUniqueOrThrow({ where: { id: operator.accountId! } });
    assert.equal(acct.type, AccountType.OPERATOR_BANK_CLEARING);
    assert.equal((await walletService.getBalance(userId)).availableAmount, "400.00", "wallet debited");

    await app.close();
  });

  // ── MG-3: PLACEMENT ─────────────────────────────────────────────────────────
  await t.test("MG-3 bet placement survives CSRF; stake debit pair Σ=0", async () => {
    const betService = new BetService({ queue: null });
    const app = Fastify({ logger: false });
    await app.register(authRoutes, { prefix: "/api/v1/auth", redis: null });
    await app.register(betsPlaceRoute, { prefix: "/api/v1/bets", betService, redis: null });
    await app.ready();

    const { email, userId } = await makeUser("23", { funds: 500 });
    const selectionId = await seedSelection();
    const acceptedOdds = (await oddsQuery.getSelectionOdds(selectionId))?.compiledOdds ?? "2.00";
    const { cookieHeader, csrf } = await loginCookies(app, email);

    const body = (key: string) => ({
      type: "SINGLE",
      stakeAmount: "50.00",
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: key,
    });

    const blocked = await app.inject({
      method: "POST",
      url: "/api/v1/bets/place",
      headers: { cookie: cookieHeader },
      payload: body(`mg3_blocked_${userId}`),
    });
    assert.equal(blocked.statusCode, 403, "no CSRF → blocked");
    // Nothing was debited by the blocked attempt.
    assert.equal((await walletService.getBalance(userId)).availableAmount, "500.00");

    const ok = await app.inject({
      method: "POST",
      url: "/api/v1/bets/place",
      headers: { cookie: cookieHeader, "x-csrf-token": csrf },
      payload: body(`mg3_ok_${userId}`),
    });
    assert.equal(ok.statusCode, 201, `placement should succeed: ${ok.body}`);
    const betSlipId = ok.json().betSlipId as string;

    const debitPlayer = await prisma.ledgerEntry.findFirstOrThrow({
      where: { userId, type: LedgerEntryType.BET_DEBIT, walletId: { not: null } },
    });
    const group = await prisma.ledgerEntry.findMany({ where: { transactionGroupId: debitPlayer.transactionGroupId! } });
    assert.equal(group.length, 2, "stake debit is a pair");
    assert.equal(sum(group), 0, "stake debit pair sums to zero");
    assert.equal(Number(debitPlayer.amount), -50, "player −stake");
    assert.equal(debitPlayer.betSlipId, betSlipId, "ledger linked to the slip");
    const operator = group.find((e: LedgerRow) => e.accountId !== null)!;
    const acct = await prisma.account.findUniqueOrThrow({ where: { id: operator.accountId! } });
    assert.equal(acct.type, AccountType.OPERATOR_PNL);
    assert.equal((await walletService.getBalance(userId)).availableAmount, "450.00", "wallet debited by stake");

    await app.close();
  });

  // ── MG-4: CASHOUT ───────────────────────────────────────────────────────────
  // Cashout is feature-flagged OFF for launch (CASHOUT_ENABLED). The CSRF gate
  // still applies, so this proves CSRF-survival by the DIFFERENCE in the 403:
  // no CSRF → CSRF_FAILED (blocked at the guard); cookie+CSRF → CASHOUT_DISABLED
  // (passed the guard, reached the handler, gated by the launch flag).
  //
  // TODO(cashout-re-enable): when CASHOUT_ENABLED flips on, restore this test to
  // assert 200 + CASHED_OUT and DOUBLE-entry ledger postings (Σ=0) — the old
  // single-entry credit was a known gap fixed by the re-enable PR.
  await t.test("MG-4 cashout passes CSRF but is flag-gated off for launch (403 CASHOUT_DISABLED, not CSRF_FAILED)", async () => {
    const app = Fastify({ logger: false });
    await app.register(authRoutes, { prefix: "/api/v1/auth", redis: null });
    await app.register(betsV1Routes, { prefix: "/api/v1/bets" });
    await app.ready();

    const { email, userId } = await makeUser("24", { funds: 500 });
    const selectionId = await seedSelection();
    const acceptedOdds = (await oddsQuery.getSelectionOdds(selectionId))?.compiledOdds ?? "2.00";

    // Seed an ACCEPTED bet so the cashout route resolves a real slip.
    const placed = await new BetService({ queue: null }).placeBet(userId, {
      type: "SINGLE",
      stakeAmount: "100.00",
      selections: [{ selectionId, acceptedOdds }],
      idempotencyKey: `mg4_place_${userId}`,
    });
    const betSlipId = placed.betSlipId;

    const { cookieHeader, csrf } = await loginCookies(app, email);

    const blocked = await app.inject({
      method: "POST",
      url: `/api/v1/bets/${betSlipId}/cashout`,
      headers: { cookie: cookieHeader },
    });
    assert.equal(blocked.statusCode, 403, "no CSRF → blocked at the guard");
    assert.equal(blocked.json().code, "CSRF_FAILED", "no CSRF → CSRF_FAILED, never reaches the handler");

    const gated = await app.inject({
      method: "POST",
      url: `/api/v1/bets/${betSlipId}/cashout`,
      headers: { cookie: cookieHeader, "x-csrf-token": csrf },
    });
    // CSRF-survival proof: the request PASSED the CSRF gate (not CSRF_FAILED) and
    // reached the handler, which gates it on the launch flag.
    assert.equal(gated.statusCode, 403, `cookie+CSRF → reaches handler, flag-gated: ${gated.body}`);
    assert.equal(gated.json().code, "CASHOUT_DISABLED", "passed CSRF → flag-gated, NOT CSRF_FAILED");

    await app.close();
  });
});
