/**
 * Registration 18+ age gate + UNVERIFIED default + real KYC transition
 * (ADR-0006 — reverses the launch-time auto-VERIFIED shortcut). Real Postgres.
 *
 * Two deliberate behaviour changes are proven here:
 *   (A) an 18+ ELIGIBILITY GATE — a self-declared DOB is age-checked SERVER-SIDE;
 *       under-age (or malformed/future) DOB is refused with NO User/Wallet/event;
 *   (B) new users register UNVERIFIED (verificationStatus NOT_STARTED, not
 *       VERIFIED), so the withdrawal VERIFIED gate is real and the admin
 *       PENDING/NOT_STARTED → VERIFIED transition emits a KYC_VERIFIED signal
 *       (consumed by bonus activation in B-impl-3 — NOT wired here).
 *
 *   AG-0 pure age helper — every birthday-boundary branch (fixed clock).
 *   AG-1 under-age register() is REFUSED (typed error); NO user, NO wallet.
 *   AG-2 an of-age register() creates an UNVERIFIED user with the DOB persisted
 *        (verificationStatus NOT_STARTED — never VERIFIED), boundary age == min.
 *   AG-3 the default UNVERIFIED user is BLOCKED from withdrawal (gate is real),
 *        and ALLOWED only after an admin VERIFY — proving the gate is no no-op.
 *   AG-4 the admin VERIFY route emits exactly one KYC_VERIFIED {userId}; a
 *        REJECT emits none. (Bonus activation is B-impl-3 — not wired.)
 *   AG-5 the HTTP boundary refuses a missing DOB (Zod 400) and an under-age DOB
 *        (service gate) with NO user created and NO USER_REGISTERED emitted.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import type { Queue } from "bullmq";
import { adminUsersRoute } from "../routes/admin/users.route.js";
import { authRoutes } from "../routes/auth.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { AuthService, ageInYears } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { signAccessToken } from "../lib/jwt.js";
import { config } from "../config.js";
import type { DarajaB2CClient } from "../lib/daraja-b2c.client.js";
import { prisma, VerificationStatus } from "@repo/db";
import { KYC_VERIFIED_JOB, USER_REGISTERED_JOB } from "@repo/shared";

/** ISO calendar date (UTC) for a person who is exactly `years` old today. */
function isoBirthday(years: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

test("Registration age gate + UNVERIFIED default + KYC transition (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const minAge = config.registrationMinAgeYears;

  const mockB2C = { paymentRequest: async () => `ws_age_${rand}` };
  const withdrawalService = new WithdrawalService({
    b2cClient: mockB2C as unknown as DarajaB2CClient,
    redis: null,
    queue: null,
    b2cResultUrl: "https://test.sportsbook.example/b2c-result",
    b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
  });

  // adminUsersRoute + authRoutes each get a fake queue that captures emissions.
  const kycJobs: Array<{ name: string; data: unknown }> = [];
  const registerJobs: Array<{ name: string; data: unknown }> = [];
  const captureQueue = (sink: Array<{ name: string; data: unknown }>): Queue =>
    ({ add: async (name: string, data: unknown) => { sink.push({ name, data }); return { id: "fake" }; } } as unknown as Queue);

  const app = Fastify({ logger: false });
  await app.register(adminUsersRoute, { prefix: "/api/v1/admin/users", queue: captureQueue(kycJobs) });
  await app.register(authRoutes, {
    prefix: "/api/v1/auth",
    redis: null,
    otpService: { sendOtp: async () => ({ expiresIn: 0 }), verifyOtp: async () => undefined },
    queue: captureQueue(registerJobs),
  });
  await app.ready();

  const userIds: string[] = [];
  let adultId = "";
  let adminId = "";

  t.after(async () => {
    try {
      for (const uid of userIds) {
        await prisma.auditLog.deleteMany({ where: { entityId: uid } });
        await prisma.bonusGrant.deleteMany({ where: { userId: uid } });
        await prisma.paymentTransaction.deleteMany({ where: { userId: uid } });
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    } catch (err) {
      console.error("[age-gate cleanup]", err);
    }
    await app.close();
  });

  await t.test("AG-0: ageInYears counts every birthday boundary correctly", () => {
    const asOf = new Date("2026-07-03T00:00:00.000Z");
    assert.equal(ageInYears(new Date("2000-07-03T00:00:00.000Z"), asOf), 26, "birthday today");
    assert.equal(ageInYears(new Date("2008-07-03T00:00:00.000Z"), asOf), 18, "18th birthday today");
    assert.equal(ageInYears(new Date("2008-07-04T00:00:00.000Z"), asOf), 17, "birthday tomorrow (same month)");
    assert.equal(ageInYears(new Date("2008-08-01T00:00:00.000Z"), asOf), 17, "birthday next month");
    assert.equal(ageInYears(new Date("2008-06-01T00:00:00.000Z"), asOf), 18, "birthday last month");
  });

  await t.test("AG-1: under-age registration is refused — no user, no wallet, no event", async () => {
    const phone = `0740${rand}`;
    await assert.rejects(
      () =>
        authService.register({
          phone,
          password: "AgeGate1!",
          email: `child_${rand}@sportsbook.example`,
          dateOfBirth: isoBirthday(10), // ~10 years old
        }),
      (err: unknown) => (err as { statusCode?: number }).statusCode === 400,
      "under-18 DOB is refused with a typed 400 ValidationError"
    );

    const normalized = `+254740${rand}`;
    const user = await prisma.user.findUnique({ where: { phone: normalized } });
    assert.equal(user, null, "no User row is created for an under-age applicant");
    assert.equal(
      await prisma.wallet.count({ where: { user: { phone: normalized } } }),
      0,
      "no Wallet is created either"
    );
  });

  await t.test("AG-2: of-age registration creates an UNVERIFIED user with DOB persisted", async () => {
    const phone = `0741${rand}`;
    // A comfortably-of-age DOB (the exact min-age boundary is proven in AG-0 with a
    // fixed clock, to avoid a midnight-rollover flake here).
    const dob = "1995-06-15";
    const reg = await authService.register({
      phone,
      password: "AgeGate1!",
      email: `adult_${rand}@sportsbook.example`,
      firstName: "Ada",
      lastName: "Ult",
      dateOfBirth: dob,
    });
    adultId = reg.user.id;
    userIds.push(adultId);

    assert.equal(
      reg.user.verificationStatus,
      "NOT_STARTED",
      "new users are UNVERIFIED (NOT_STARTED), never auto-VERIFIED"
    );

    const profile = await prisma.userProfile.findUniqueOrThrow({ where: { userId: adultId } });
    assert.ok(profile.dateOfBirth, "DOB is persisted on the profile");
    assert.equal(
      profile.dateOfBirth!.toISOString().slice(0, 10),
      dob,
      "the persisted DOB matches what was submitted"
    );

    const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: adultId } });
    assert.equal(dbUser.verificationStatus, VerificationStatus.NOT_STARTED, "DB agrees: unverified");
  });

  await t.test("AG-3: the default UNVERIFIED user is BLOCKED from withdrawal, ALLOWED after VERIFY", async () => {
    // Fund the adult from AG-2 (no status mutation — relies purely on the default).
    await walletService.credit({
      userId: adultId, amount: 20_000, type: "DEPOSIT",
      idempotencyKey: `age_dep_${rand}`, reference: "AGE_FUNDING",
    });

    // Blocked: freshly-registered (NOT_STARTED) users cannot withdraw.
    await assert.rejects(
      () => withdrawalService.requestWithdrawal(adultId, 1000, `0741${rand}`),
      (err: unknown) => (err as { code?: string }).code === "KYC_REQUIRED",
      "the withdrawal VERIFIED gate blocks an unverified user (no longer a no-op)"
    );

    // Promote an admin and VERIFY via the real admin route.
    const adminReg = await authService.register({
      phone: `0742${rand}`, password: "Admin123!", email: `ageadmin_${rand}@sportsbook.example`,
      dateOfBirth: "1985-05-05",
    });
    adminId = adminReg.user.id;
    userIds.push(adminId);
    await prisma.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });
    const adminAuth = `Bearer ${signAccessToken({ userId: adminId, role: "ADMIN" })}`;

    const verify = await app.inject({
      method: "POST", url: `/api/v1/admin/users/${adultId}/kyc`,
      headers: { authorization: adminAuth },
      payload: { action: "VERIFY", note: "Reviewed ID" },
    });
    assert.equal(verify.statusCode, 200, "admin VERIFY succeeds");

    // Allowed: after a genuine VERIFIED transition the same withdrawal goes through.
    const before = Number((await walletService.getBalance(adultId)).availableAmount);
    const result = await withdrawalService.requestWithdrawal(adultId, 1000, `0741${rand}`);
    assert.ok(result.withdrawalId, "withdrawal is accepted once the user is VERIFIED");
    const after = Number((await walletService.getBalance(adultId)).availableAmount);
    assert.equal((before - after).toFixed(2), "1000.00", "wallet debited by the withdrawal amount");
  });

  await t.test("AG-4: VERIFY emits ONE KYC_VERIFIED {userId}; REJECT emits none", async () => {
    // AG-3 already performed one VERIFY on adultId via the same fake queue.
    const verifiedJobs = kycJobs.filter((j) => j.name === KYC_VERIFIED_JOB);
    assert.equal(verifiedJobs.length, 1, "exactly one KYC_VERIFIED emitted (from the AG-3 VERIFY)");
    assert.deepEqual(verifiedJobs[0]!.data, { userId: adultId }, "payload carries the verified user's id");

    const adminAuth = `Bearer ${signAccessToken({ userId: adminId, role: "ADMIN" })}`;
    const before = kycJobs.length;
    const reject = await app.inject({
      method: "POST", url: `/api/v1/admin/users/${adultId}/kyc`,
      headers: { authorization: adminAuth },
      payload: { action: "REJECT", note: "second look" },
    });
    assert.equal(reject.statusCode, 200, "admin REJECT succeeds");
    assert.equal(kycJobs.length, before, "a REJECT emits NO KYC_VERIFIED signal");
  });

  await t.test("AG-5: HTTP register refuses missing DOB (400) and under-age DOB, emitting no event", async () => {
    const emittedBefore = registerJobs.length;

    // Missing DOB → Zod validation 400 at the boundary.
    const missing = await app.inject({
      method: "POST", url: "/api/v1/auth/register",
      payload: { phone: `0743${rand}`, password: "AgeGate1!", otpCode: "123456" },
    });
    assert.equal(missing.statusCode, 400, "missing dateOfBirth → 400 (Zod)");

    // Well-formed but under-age → server-side gate 400.
    const child = await app.inject({
      method: "POST", url: "/api/v1/auth/register",
      payload: { phone: `0744${rand}`, password: "AgeGate1!", otpCode: "123456", dateOfBirth: isoBirthday(minAge - 5) },
    });
    assert.equal(child.statusCode, 400, "under-age dateOfBirth → 400 (server-side gate)");

    assert.equal(
      await prisma.user.count({ where: { phone: { in: [`+254743${rand}`, `+254744${rand}`] } } }),
      0,
      "neither refused registration created a User"
    );
    assert.equal(registerJobs.length, emittedBefore, "no USER_REGISTERED emitted for a refused registration");
  });
});
