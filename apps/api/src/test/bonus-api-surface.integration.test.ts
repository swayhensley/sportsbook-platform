/**
 * Bonus API surface — the read-paths that unblock the FE surfacing ticket
 * (real Postgres, real routes via app.inject). Three thin exposures, no engine
 * change:
 *   BS-1 GET /wallets/balance now carries `bonusAmount` (separate bucket, never
 *        summed into cash) — 0 on a fresh wallet, existing fields untouched.
 *   BS-2 GET /wallets/bonus with no live grant → 200 `data: null` (the codebase
 *        `{ success, data }` empty-read convention, not 204).
 *   BS-3 an ACTIVE grant serializes to the full BonusGrantSummary (status/amount/
 *        wageringProgress/wageringRequired/minOdds/expiresAt), decimals as strings;
 *        and the balance bonusAmount reflects the credit.
 *   BS-4 a terminal grant is excluded by getFundingGrant → the route returns null.
 *
 * Auth is a valid Bearer for the registered user (the guard's non-browser path).
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { AuthService } from "../services/auth.service.js";
import { BonusService } from "../services/bonus.service.js";
import { walletRoutes } from "../routes/wallets.js";
import { signAccessToken } from "../lib/jwt.js";
import { config } from "../config.js";
import { prisma, BonusStatus } from "@repo/db";
import type { BonusGrantSummary, WalletBalance } from "@repo/shared";

test("Bonus API surface — /wallets/balance bonusAmount + /wallets/bonus summary (real Postgres)", async (t) => {
  const authService = new AuthService();
  const bonusService = new BonusService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  const app = Fastify({ logger: false });
  await app.register(walletRoutes, { prefix: "/api/v1/wallets" });
  await app.ready();

  const reg = await authService.register({
    dateOfBirth: "1990-01-01",
    phone: `0713${rand}`.slice(0, 13),
    password: "Bonus123!",
    email: `bonussurface_${rand}@sportsbook.example`,
    firstName: "B",
    lastName: "S",
  });
  const userId = reg.user.id;
  const auth = { authorization: `Bearer ${signAccessToken({ userId, role: "PLAYER" })}` };

  t.after(async () => {
    try {
      await prisma.bonusGrant.deleteMany({ where: { userId } });
      await prisma.ledgerEntry.deleteMany({ where: { userId } });
      await prisma.userSession.deleteMany({ where: { userId } });
      await prisma.userProfile.deleteMany({ where: { userId } });
      await prisma.wallet.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    } catch (err) {
      console.error("[bonus-api-surface cleanup]", err);
    }
    await app.close();
  });

  await t.test("BS-1: GET /wallets/balance includes bonusAmount (separate bucket, 0 on a fresh wallet)", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/wallets/balance", headers: auth });
    assert.equal(res.statusCode, 200);
    const data = res.json<{ data: WalletBalance }>().data;
    assert.equal(data.bonusAmount, "0.00", "bonusAmount present and 0 before any grant");
    assert.equal(data.availableAmount, "0.00", "cash reported separately (never summed with bonus)");
    assert.equal(data.reservedAmount, "0.00", "existing reservedAmount untouched");
    assert.equal(data.currency, "KES", "existing currency untouched");
  });

  await t.test("BS-2: GET /wallets/bonus with no live grant → 200 data:null (empty-read convention)", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/wallets/bonus", headers: auth });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json<{ data: BonusGrantSummary | null }>().data, null, "no grant → null, uniform {success,data}");
  });

  await t.test("BS-3: an ACTIVE grant serializes to the full BonusGrantSummary + balance shows the bonus bucket", async () => {
    await bonusService.createRegistrationGrant({ userId });
    const act = await bonusService.activateRegistrationGrant({ userId });
    assert.equal(act.activated, true, "precondition: grant ACTIVE + bonus bucket credited");

    const bal = (await app.inject({ method: "GET", url: "/api/v1/wallets/balance", headers: auth }))
      .json<{ data: WalletBalance }>().data;
    assert.equal(bal.bonusAmount, config.registrationBonusAmount.toFixed(2), "bonusAmount reflects the credit");
    assert.equal(bal.availableAmount, "0.00", "cash unchanged — buckets stay separate");

    const res = await app.inject({ method: "GET", url: "/api/v1/wallets/bonus", headers: auth });
    assert.equal(res.statusCode, 200);
    const g = res.json<{ data: BonusGrantSummary }>().data;
    assert.equal(g.status, "ACTIVE", "live grant status");
    assert.equal(g.amount, config.registrationBonusAmount.toFixed(2), "amount");
    assert.equal(g.wageringProgress, "0.00", "no progress yet");
    assert.equal(
      g.wageringRequired,
      (config.registrationBonusAmount * config.bonusWageringMultiplier).toFixed(2),
      "wageringRequired = amount × multiplier (snapshotted)"
    );
    assert.equal(g.minOdds, config.bonusMinOdds.toFixed(2), "snapshotted min-odds floor");
    assert.ok(g.expiresAt !== null && !Number.isNaN(Date.parse(g.expiresAt)), "expiresAt is an ISO timestamp");
    assert.ok(new Date(g.expiresAt as string).getTime() > Date.now(), "expiry is in the future");
  });

  await t.test("BS-4: a terminal grant is excluded → /wallets/bonus back to null (through the route)", async () => {
    // Drive the grant terminal; getFundingGrant filters on non-terminal status, so
    // the route must report no live funding grant again.
    await prisma.bonusGrant.updateMany({ where: { userId }, data: { status: BonusStatus.CLEARED } });
    const res = await app.inject({ method: "GET", url: "/api/v1/wallets/bonus", headers: auth });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json<{ data: BonusGrantSummary | null }>().data, null, "terminal grant is not a funding grant → null");
  });
});
