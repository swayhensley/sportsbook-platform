/**
 * Admin manual KYC verification — interim path (real Postgres).
 *
 * Lets compliance set a user VERIFIED/REJECTED (audited) so withdrawals become
 * reachable. Proves the withdrawal VERIFIED gate end-to-end and that the B-12
 * OTP step-up is NOT weakened.
 *
 *  KA-1 requireAdmin: no token → 401; PLAYER token → 403
 *  KA-2 admin VERIFY → 200, DB VERIFIED, AuditLog entry (actor/when/before→after/note)
 *  KA-3 gate end-to-end: unverified → KYC_REQUIRED; after VERIFY → withdrawal succeeds + debit
 *  KA-4 admin REJECT → REJECTED (audited) → withdrawal blocked again
 *  KA-5 B-12 no-regression: verified user, above-threshold withdrawal, NO otp → 401 OTP_REQUIRED, wallet unchanged
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { adminUsersRoute } from "../routes/admin/users.route.js";
import { withdrawalRoute } from "../routes/payments/withdrawal.route.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { OtpService } from "../services/otp.service.js";
import { FakeSmsProvider } from "../services/sms-provider.js";
import { signAccessToken } from "../lib/jwt.js";
import { config } from "../config.js";
import type { DarajaB2CClient } from "../lib/daraja-b2c.client.js";
import { prisma, VerificationStatus } from "@repo/db";

test("Admin manual KYC verification (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  const fake = new FakeSmsProvider();
  const otpService = new OtpService({ smsProvider: fake, redis: null });
  let b2cCalls = 0;
  const mockB2C = { paymentRequest: async () => { b2cCalls++; return `ws_kyc_${rand}`; } };
  const withdrawalService = new WithdrawalService({
    b2cClient: mockB2C as unknown as DarajaB2CClient,
    redis: null,
    queue: null,
    b2cResultUrl: "https://test.sportsbook.example/b2c-result",
    b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
  });

  const app = Fastify({ logger: false });
  await app.register(adminUsersRoute, { prefix: "/api/v1/admin/users" });
  await app.register(withdrawalRoute, {
    prefix: "/api/v1/payments/withdrawal",
    withdrawalService,
    otpService,
    redis: null,
  });
  await app.ready();

  const phone = `0755${rand}`;
  let userId = "";
  let adminId = "";

  t.after(async () => {
    try {
      for (const uid of [userId, adminId].filter(Boolean)) {
        await prisma.auditLog.deleteMany({ where: { entityId: uid } });
        await prisma.paymentTransaction.deleteMany({ where: { userId: uid } });
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    } catch (err) {
      console.error("[kyc cleanup]", err);
    }
    await app.close();
  });

  // Player (NOT_STARTED) + funds; admin (role ADMIN)
  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone, password: "Kyc12345!", email: `kyc_${rand}@sportsbook.example`, firstName: "Kay", lastName: "See",
  });
  userId = reg.user.id;
  await prisma.user.update({
    where: { id: userId },
    data: { verificationStatus: "NOT_STARTED" },
  });
  await walletService.credit({
    userId, amount: 30_000, type: "DEPOSIT", idempotencyKey: `kyc_dep_${rand}`, reference: "KYC_FUNDING",
  });
  const adminReg = await authService.register({ dateOfBirth: "1990-01-01",
    phone: `0766${rand}`, password: "Admin12345!", email: `kycadmin_${rand}@sportsbook.example`, firstName: "Ad", lastName: "Min",
  });
  adminId = adminReg.user.id;
  await prisma.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });

  const adminAuth = `Bearer ${signAccessToken({ userId: adminId, role: "ADMIN" })}`;
  const playerAuth = `Bearer ${signAccessToken({ userId, role: "PLAYER" })}`;
  const kycUrl = `/api/v1/admin/users/${userId}/kyc`;

  await t.test("KA-1: requireAdmin guards the endpoint (no token → 401, player → 403)", async () => {
    const anon = await app.inject({ method: "POST", url: kycUrl, payload: { action: "VERIFY" } });
    assert.equal(anon.statusCode, 401, "unauthenticated → 401");
    const player = await app.inject({
      method: "POST", url: kycUrl,
      headers: { authorization: playerAuth },
      payload: { action: "VERIFY" },
    });
    assert.equal(player.statusCode, 403, "non-admin → 403");
  });

  await t.test("KA-3a: unverified user cannot withdraw (KYC gate blocks)", async () => {
    await assert.rejects(
      () => withdrawalService.requestWithdrawal(userId, 1000, phone),
      (err: unknown) => (err as { code?: string }).code === "KYC_REQUIRED"
    );
  });

  await t.test("KA-2: admin VERIFY sets VERIFIED and writes an audit entry", async () => {
    const res = await app.inject({
      method: "POST", url: kycUrl,
      headers: { authorization: adminAuth },
      payload: { action: "VERIFY", note: "Reviewed national ID #12345678" },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json<{ user: { verificationStatus: string } }>().user.verificationStatus, "VERIFIED");

    const dbUser = await prisma.user.findUnique({ where: { id: userId } });
    assert.equal(dbUser!.verificationStatus, VerificationStatus.VERIFIED);

    const audit = await prisma.auditLog.findFirst({
      where: { entityType: "User", entityId: userId, action: "KYC_VERIFY" },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(audit, "AuditLog KYC_VERIFY entry persisted");
    assert.equal((audit.metadata as { actorUserId: string }).actorUserId, adminId, "records which admin");
    assert.equal((audit.metadata as { note: string | null }).note, "Reviewed national ID #12345678");
    assert.equal((audit.before as { verificationStatus: string }).verificationStatus, "NOT_STARTED");
    assert.equal((audit.after as { verificationStatus: string }).verificationStatus, "VERIFIED");
    assert.ok(audit.createdAt, "records when");
  });

  await t.test("KA-3b: verified user can withdraw (gate passes, wallet debited)", async () => {
    const before = Number((await walletService.getBalance(userId)).availableAmount);
    const callsBefore = b2cCalls;
    const result = await withdrawalService.requestWithdrawal(userId, 1000, phone);
    assert.ok(result.withdrawalId, "withdrawal accepted after verification");
    assert.equal(b2cCalls, callsBefore + 1, "B2C called once");
    const after = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal((before - after).toFixed(2), "1000.00", "wallet debited by the withdrawal amount");
  });

  await t.test("KA-5: B-12 OTP step-up still enforced above threshold (no regression)", async () => {
    const before = Number((await walletService.getBalance(userId)).availableAmount);
    const amount = config.withdrawalReauthThreshold + 5000; // strictly above threshold
    const res = await app.inject({
      method: "POST", url: "/api/v1/payments/withdrawal",
      headers: { authorization: playerAuth },
      payload: { amount, phone }, // no otpCode
    });
    assert.equal(res.statusCode, 401, "above threshold without OTP → 401");
    assert.equal(res.json<{ code: string }>().code, "OTP_REQUIRED");
    const after = Number((await walletService.getBalance(userId)).availableAmount);
    assert.equal(before.toFixed(2), after.toFixed(2), "wallet unchanged — no debit without OTP");
  });

  await t.test("KA-4: admin REJECT sets REJECTED (audited) and re-blocks withdrawal", async () => {
    const res = await app.inject({
      method: "POST", url: kycUrl,
      headers: { authorization: adminAuth },
      payload: { action: "REJECT", note: "Document mismatch" },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json<{ user: { verificationStatus: string } }>().user.verificationStatus, "REJECTED");

    const audit = await prisma.auditLog.findFirst({
      where: { entityType: "User", entityId: userId, action: "KYC_REJECT" },
    });
    assert.ok(audit, "AuditLog KYC_REJECT entry persisted");
    assert.equal((audit.before as { verificationStatus: string }).verificationStatus, "VERIFIED");

    await assert.rejects(
      () => withdrawalService.requestWithdrawal(userId, 1000, phone),
      (err: unknown) => (err as { code?: string }).code === "KYC_REQUIRED"
    );
  });
});
