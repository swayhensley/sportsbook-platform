/**
 * Withdrawal destination pinning (real Postgres).
 *
 * The payout target is the M-Pesa number REGISTERED on the authenticated account —
 * always. The request body's `phone` is an assertion, not an input: it must equal
 * the registered number or the request is rejected. Before this, a body-supplied
 * number was paid out AND was where the step-up OTP was sent — so a stolen session
 * could redirect the money and receive its own approval code.
 *
 *  WD-1 mismatched phone, below threshold → 422, no tx, no ledger, no debit, no B2C
 *  WD-2 mismatched phone, ABOVE threshold → 422 (not 401), and NO OTP to EITHER line
 *  WD-3 absent phone                      → 202, B2C paid to the REGISTERED number
 *  WD-4 matching phone, different FORMAT  → 202 (the assertion is normalised)
 *  WD-5 above threshold, absent phone     → OTP delivered to the REGISTERED number,
 *                                            and that code completes the withdrawal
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
import { prisma, VerificationStatus, PaymentType, LedgerEntryType } from "@repo/db";

function makeMockB2CClient(conversationId: string) {
  const paidTo: string[] = [];
  return {
    paymentRequest: async (phone: string) => {
      paidTo.push(phone);
      return conversationId;
    },
    callCount: () => paidTo.length,
    lastPaidTo: () => paidTo.at(-1),
  };
}

test("withdrawal destination is pinned to the registered phone (real Postgres)", async (t) => {
  const threshold = config.withdrawalReauthThreshold; // default 5000
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  // The account's registered line, and an attacker-chosen line that is a perfectly
  // valid Kenyan number — it passes Zod. Only the pin can stop it.
  const registered = `0711${rand}`;
  const attacker = `0722${rand}`;
  const registeredNormalized = normalizeOtpPhone(registered);
  const attackerNormalized = normalizeOtpPhone(attacker);

  const fake = new FakeSmsProvider();
  const otpService = new OtpService({ smsProvider: fake, redis: null });
  const mockB2C = makeMockB2CClient(`ws_B2C_pin_${rand}`);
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

  const reg = await authService.register({
    dateOfBirth: "1990-01-01",
    phone: registered,
    password: "Withdraw1!",
    email: `withdraw_pin_${rand}@sportsbook.example`,
    firstName: "Pin",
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
    idempotencyKey: `pin_fund_${rand}`,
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
  const txCount = () =>
    prisma.paymentTransaction.count({ where: { userId, type: PaymentType.WITHDRAWAL } });

  t.after(async () => {
    try {
      await prisma.paymentTransaction.deleteMany({ where: { userId } });
      await prisma.ledgerEntry.deleteMany({ where: { userId } });
      await prisma.userSession.deleteMany({ where: { userId } });
      await prisma.userProfile.deleteMany({ where: { userId } });
      await prisma.wallet.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    } catch (err) {
      console.error("[withdrawal-pinning cleanup]", err);
    }
    await app.close();
  });

  const above = threshold + 5_000;

  await t.test("WD-1: mismatched phone → 422, no transaction, no debit, no B2C", async () => {
    const res = await post({ amount: 500, phone: attacker });

    assert.equal(res.statusCode, 422, res.body);
    assert.equal(res.json<{ code: string }>().code, "WITHDRAWAL_PHONE_MISMATCH");
    assert.equal(await txCount(), 0, "no PaymentTransaction may be created");
    assert.equal(await balance(), "30000.00", "wallet must be UNCHANGED");
    assert.equal(mockB2C.callCount(), 0, "B2C must NOT be called");

    const holds = await prisma.ledgerEntry.count({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD },
    });
    assert.equal(holds, 0, "no WITHDRAWAL_HOLD may be posted");
  });

  await t.test("WD-2: mismatched phone ABOVE threshold → 422, and NO OTP to either line", async () => {
    const res = await post({ amount: above, phone: attacker });

    // The pin is checked BEFORE the step-up send, so the attacker's line never
    // rings — and neither does the victim's. A redirect attempt costs nothing.
    assert.equal(res.statusCode, 422, "must be the mismatch, not an OTP challenge");
    assert.equal(res.json<{ code: string }>().code, "WITHDRAWAL_PHONE_MISMATCH");
    assert.equal(fake.getLastCode(attackerNormalized), null, "no OTP to the attacker's line");
    assert.equal(fake.getLastCode(registeredNormalized), null, "no OTP to the registered line");
    assert.equal(await txCount(), 0, "still no PaymentTransaction");
    assert.equal(await balance(), "30000.00", "wallet must be UNCHANGED");
  });

  await t.test("WD-3: absent phone → 202, paid out to the REGISTERED number", async () => {
    const res = await post({ amount: 500 });

    assert.equal(res.statusCode, 202, res.body);
    assert.equal(mockB2C.callCount(), 1, "B2C called once");
    assert.equal(
      mockB2C.lastPaidTo(),
      registeredNormalized.replace("+", ""),
      "B2C must pay the registered number"
    );

    const record = await prisma.paymentTransaction.findFirst({
      where: { userId, type: PaymentType.WITHDRAWAL },
      orderBy: { requestedAt: "desc" },
    });
    assert.equal(
      record!.customerPhone,
      registeredNormalized.replace("+", ""),
      "the stored destination is the registered number"
    );
  });

  await t.test("WD-4: matching phone in another FORMAT → 202 (assertion is normalised)", async () => {
    const before = mockB2C.callCount();
    // Same line, written +254… instead of 07… — an assertion, not a redirect.
    const res = await post({ amount: 500, phone: `+254711${rand}` });

    assert.equal(res.statusCode, 202, res.body);
    assert.equal(mockB2C.callCount(), before + 1, "B2C called for the matching request");
  });

  await t.test("WD-5: step-up OTP is delivered to the REGISTERED number", async () => {
    const trigger = await post({ amount: above });
    assert.equal(trigger.statusCode, 401, trigger.body);
    assert.equal(trigger.json<{ code: string }>().code, "OTP_REQUIRED");

    const code = fake.getLastCode(registeredNormalized);
    assert.match(code ?? "", /^\d{6}$/, "the code went to the REGISTERED line");
    assert.equal(fake.getLastCode(attackerNormalized), null, "and never to any other line");

    // And that code — sent to the registered line — is the one that completes it.
    const before = mockB2C.callCount();
    const balanceBefore = Number(await balance());
    const res = await post({ amount: above, otpCode: code });

    assert.equal(res.statusCode, 202, res.body);
    assert.equal(mockB2C.callCount(), before + 1, "B2C called exactly once");
    assert.equal(mockB2C.lastPaidTo(), registeredNormalized.replace("+", ""), "paid to the registered number");
    assert.equal(await balance(), (balanceBefore - above).toFixed(2), "wallet debited by the amount");
  });
});
