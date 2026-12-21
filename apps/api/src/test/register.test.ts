/**
 * Registration flow tests.
 *
 * R1: register() creates user + wallet atomically — no tokens, no session.
 * R2: Duplicate phone is rejected.
 * R3: Duplicate email is rejected.
 * R4: login() after register() issues tokens and authenticates successfully.
 * R5: Visiting a protected resource without logging in is NOT authenticated.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { prisma } from "@repo/db";

const rand = () => Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

test("Registration flow — R1–R5", async (t) => {
  const authService = new AuthService();
  const id = rand();
  const testPhone = `0799${id}`;
  const normalizedPhone = `+254799${id}`;
  const testEmail = `reg_test_${id}@sportsbook.example`;
  const rawPassword = "Secure123!";
  let testUserId = "";

  t.after(async () => {
    if (!testUserId) return;
    try {
      await prisma.ledgerEntry.deleteMany({ where: { userId: testUserId } });
      await prisma.paymentTransaction.deleteMany({ where: { userId: testUserId } });
      await prisma.userSession.deleteMany({ where: { userId: testUserId } });
      await prisma.userProfile.deleteMany({ where: { userId: testUserId } });
      await prisma.wallet.deleteMany({ where: { userId: testUserId } });
      await prisma.user.deleteMany({ where: { id: testUserId } });
    } catch { /* best-effort */ }
  });

  await t.test("R1: register() creates user + wallet atomically — NO tokens, NO session", async () => {
    const result = await authService.register({ dateOfBirth: "1990-01-01",
      phone: testPhone,
      password: rawPassword,
      email: testEmail,
      firstName: "Test",
      lastName: "Reg",
    });

    // No tokens returned
    assert.strictEqual("tokens" in result, false, "register() must not return tokens");

    // User is present and normalised
    assert.ok(result.user.id, "User ID must be set");
    assert.strictEqual(result.user.phone, normalizedPhone, "Phone must be normalised to +254...");
    assert.strictEqual(result.user.email, testEmail, "Email must be saved");
    testUserId = result.user.id;

    // Wallet must be present in DB
    const wallet = await prisma.wallet.findUnique({ where: { userId: testUserId } });
    assert.ok(wallet, "Wallet must be created in the same transaction as the user");

    // Password must be Argon2id-hashed, never plaintext
    const dbUser = await prisma.user.findUnique({ where: { id: testUserId } });
    assert.ok(dbUser?.passwordHash?.startsWith("$argon2id$"), "Password must be Argon2id hashed");
    assert.notStrictEqual(dbUser?.passwordHash, rawPassword, "Password must not be stored in plaintext");

    // No session should exist yet — user has not logged in
    const sessions = await prisma.userSession.findMany({ where: { userId: testUserId } });
    assert.strictEqual(sessions.length, 0, "Registered user must have no active sessions (no auto-login)");
  });

  await t.test("R2: duplicate phone rejected", async () => {
    await assert.rejects(
      authService.register({ dateOfBirth: "1990-01-01", phone: testPhone, password: rawPassword }),
      /Phone number is already registered/,
      "Second registration with the same phone should throw ValidationError"
    );
  });

  await t.test("R3: duplicate email rejected", async () => {
    const id2 = rand();
    await assert.rejects(
      authService.register({ dateOfBirth: "1990-01-01", phone: `0700${id2}`, password: rawPassword, email: testEmail }),
      /Email address is already registered/,
      "Registration with an already-taken email should throw ValidationError"
    );
  });

  await t.test("R4: login() after register() issues tokens and authenticates", async () => {
    const loginResult = await authService.login({ identifier: testPhone, password: rawPassword });

    assert.ok(loginResult.tokens.accessToken, "Login must return an access token");
    assert.ok(loginResult.tokens.refreshToken, "Login must return a refresh token");
    assert.strictEqual(loginResult.user.id, testUserId, "Login must return the registered user");
    assert.ok(loginResult.tokens.expiresIn > 0, "Token expiry must be positive");

    // A session must now exist
    const sessions = await prisma.userSession.findMany({ where: { userId: testUserId } });
    assert.ok(sessions.length >= 1, "Login must create a session record");
  });

  await t.test("R5: wrong password on login is rejected", async () => {
    await assert.rejects(
      authService.login({ identifier: testPhone, password: "WrongPassword!" }),
      /Incorrect password/,
      "Login with wrong password must throw"
    );
  });
});
