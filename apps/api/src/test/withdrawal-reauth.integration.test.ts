/**
 * B-12 — Withdrawal OTP re-auth (real Postgres).
 *
 * CLAUDE.md §5: withdrawals strictly above WITHDRAWAL_REAUTH_THRESHOLD require a
 * verified OTP before any wallet debit / B2C call. Reuses the B-09 OtpService +
 * FakeSmsProvider — no real SMS. Drives the real route → service → wallet path.
 *
 *  RA-1 above-threshold, NO otp        → 401 OTP_REQUIRED, wallet UNCHANGED, B2C not called
 *  RA-2 above-threshold, WRONG otp     → rejected,        wallet UNCHANGED, B2C not called
 *  RA-3 above-threshold, VALID otp     → 202,             wallet debited,   B2C called once
 *  RA-4 below-threshold, NO otp        → 202,             wallet debited,   B2C called (no OTP)
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { withdrawalRoute } from "../routes/payments/withdrawal.route.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { OtpService, normalizeOtpPhone } from "../services/otp.service.js";
import { FakeSmsProvider } from "../services/sms-provider.js";
import { signAccessToken } from "../lib/jwt.js";
import { config } from "../config.js";
import type { DarajaB2CClient } from "../lib/daraja-b2c.client.js";
import { prisma, VerificationStatus, LedgerEntryType } from "@repo/db";

function makeMockB2CClient(conversationId: string) {
  let calls = 0;
  return {
    paymentRequest: async () => { calls++; return conversationId; },
    callCount: () => calls,
  };
}

test("B-12 withdrawal OTP re-auth (real Postgres)", async (t) => {
  const threshold = config.withdrawalReauthThreshold; // default 5000
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const phone = `0711${rand}`;
  const normalized = normalizeOtpPhone(phone);

  // Shared OTP service (fake SMS, in-memory store) + B2C mock, injected into the route.
  const fake = new FakeSmsProvider();
  const otpService = new OtpService({ smsProvider: fake, redis: null });
  const conversationId = `ws_B2C_reauth_${rand}`;
  const mockB2C = makeMockB2CClient(conversationId);
  const withdrawalService = new WithdrawalService({
    b2cClient: mockB2C as unknown as DarajaB2CClient,
    redis: null,
    queue: null,
    b2cResultUrl: "https://test.sportsbook.example/b2c-result",
    b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
  });

  const app = Fastify({ logger: false });
  await app.register(withdrawalRoute, {
    prefix: "/api/v1/payments/withdrawal",
    withdrawalService,
    otpService,
    redis: null, // disable the rate limiter for the test
  });
  await app.ready();

  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone,
    password: "Withdraw1!",
    email: `withdraw_reauth_${rand}@sportsbook.example`,
    firstName: "Reauth",
    lastName: "Test",
  });
  const userId = reg.user.id;
  await prisma.user.update({
    where: { id: userId },
    data: { verificationStatus: VerificationStatus.VERIFIED },
  });
  await walletService.credit({
    userId,
    amount: 30_000,
    type: LedgerEntryType.DEPOSIT,
    idempotencyKey: `reauth_fund_${rand}`,
    reference: "TEST_FUND",
  });

  const token = `Bearer ${signAccessToken({ userId, role: "PLAYER" })}`;
  const post = (body: Record<string, unknown>) =>
    app.inject({
      method: "POST",
      url: "/api/v1/payments/withdrawal",
      headers: { authorization: token, "content-type": "application/json" },
      payload: JSON.stringify(body),
    });
  const balance = async () => (await walletService.getBalance(userId)).availableAmount;

  t.after(async () => {
    try {
      await prisma.paymentTransaction.deleteMany({ where: { userId } });
      await prisma.ledgerEntry.deleteMany({ where: { userId } });
      await prisma.userSession.deleteMany({ where: { userId } });
      await prisma.userProfile.deleteMany({ where: { userId } });
      await prisma.wallet.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    } catch (err) {
      console.error("[withdrawal-reauth cleanup]", err);
    }
    await app.close();
  });

  const above = threshold + 5_000;

  await t.test("RA-1: above threshold without OTP → 401 OTP_REQUIRED, no debit, no B2C", async () => {
    const res = await post({ amount: above, phone });
    assert.equal(res.statusCode, 401, res.body);
    assert.equal(res.json<{ code: string }>().code, "OTP_REQUIRED");
    assert.equal(mockB2C.callCount(), 0, "B2C must NOT be called");
    assert.equal(await balance(), "30000.00", "wallet must be UNCHANGED");
    // The gate triggered an OTP send via the existing OtpService path (fake SMS).
    assert.match(fake.getLastCode(normalized) ?? "", /^\d{6}$/, "an OTP was sent to the user");
  });

  await t.test("RA-2: above threshold with WRONG OTP → rejected, no debit, no B2C", async () => {
    const res = await post({ amount: above, phone, otpCode: "000000" });
    assert.notEqual(res.statusCode, 202, "must not proceed on a wrong code");
    assert.ok(res.statusCode >= 400 && res.statusCode < 500, `expected client error, got ${res.statusCode}`);
    assert.equal(mockB2C.callCount(), 0, "B2C must NOT be called");
    assert.equal(await balance(), "30000.00", "wallet must be UNCHANGED");
  });

  await t.test("RA-3: above threshold with VALID OTP → 202, wallet debited, B2C called", async () => {
    // Fresh OTP via the gate, then read the code the FakeSmsProvider recorded.
    const trigger = await post({ amount: above, phone });
    assert.equal(trigger.statusCode, 401);
    const code = fake.getLastCode(normalized);
    assert.ok(code, "OTP code must have been recorded by the fake");

    const res = await post({ amount: above, phone, otpCode: code });
    assert.equal(res.statusCode, 202, res.body);
    assert.equal(mockB2C.callCount(), 1, "B2C must be called exactly once");
    assert.equal(await balance(), (30_000 - above).toFixed(2), "wallet must be debited by the amount");

    const hold = await prisma.ledgerEntry.findFirst({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD, walletId: { not: null } },
    });
    assert.ok(hold, "WITHDRAWAL_HOLD ledger entry must exist");
  });

  await t.test("RA-4: below threshold without OTP → 202, proceeds, no OTP required", async () => {
    const before = mockB2C.callCount();
    const balanceBefore = Number(await balance());
    const res = await post({ amount: threshold, phone }); // == threshold → NOT above → no OTP
    assert.equal(res.statusCode, 202, res.body);
    assert.equal(mockB2C.callCount(), before + 1, "B2C called for the below-threshold withdrawal");
    assert.equal(await balance(), (balanceBefore - threshold).toFixed(2), "wallet debited");
  });
});
