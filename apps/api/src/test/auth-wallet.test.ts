import "dotenv/config";
import assert from "node:assert";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { prisma } from "@repo/db";
import { InsufficientFundsError } from "@repo/shared";

test("Player Authentication and Wallet Integration Tests", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();

  // Create unique credentials for this test run to avoid collisions
  const rand = Math.floor(Math.random() * 1000000).toString().padStart(6, "0");
  const testPhone = `0712${rand}`; // Valid Kenyan format (will be normalized to +254712XXXXXX)
  const normalizedPhone = `+254712${rand}`;
  const testEmail = `player_${rand}@sportsbook.example`;
  const rawPassword = "SecurePassword123!";
  
  let testUserId: string;
  let testWalletId: string;

  // Cleanup helper to run at the end
  const cleanup = async () => {
    if (!testUserId) return;
    try {
      console.log(`[test-cleanup] Cleaning up records for test user ID: ${testUserId}`);
      // Delete child records first to satisfy foreign key constraints
      await prisma.ledgerEntry.deleteMany({ where: { userId: testUserId } });
      await prisma.paymentTransaction.deleteMany({ where: { userId: testUserId } });
      await prisma.userSession.deleteMany({ where: { userId: testUserId } });
      await prisma.userProfile.deleteMany({ where: { userId: testUserId } });
      await prisma.wallet.deleteMany({ where: { userId: testUserId } });
      await prisma.user.deleteMany({ where: { id: testUserId } });
      console.log("[test-cleanup] Cleanup complete.");
    } catch (err) {
      console.error("[test-cleanup] Error during test cleanup:", err);
    }
  };

  await t.test("1. Player Registration — account + wallet created, no session issued", async () => {
    const response = await authService.register({ dateOfBirth: "1990-01-01",
      phone: testPhone,
      password: rawPassword,
      email: testEmail,
      firstName: "Test",
      lastName: "Player",
    });

    assert.ok(response.user.id, "User ID should be generated");
    assert.strictEqual(response.user.phone, normalizedPhone, "Phone number should be normalized");
    assert.strictEqual(response.user.email, testEmail, "Email should be saved");
    assert.strictEqual("tokens" in response, false, "register() must NOT return tokens — no auto-login");

    testUserId = response.user.id;

    // Fetch raw user record from database to check password hash and wallet
    const dbUser = await prisma.user.findUnique({
      where: { id: testUserId },
      include: { wallet: true },
    });

    assert.ok(dbUser, "User should exist in database");
    assert.ok(dbUser.passwordHash, "Password hash should exist");
    assert.notStrictEqual(dbUser.passwordHash, rawPassword, "Password must not be stored in plaintext");
    assert.ok(dbUser.passwordHash.startsWith("$argon2id$"), "Password should be Argon2id hashed");
    assert.ok(dbUser.wallet, "Wallet should be atomically created with the user");

    // Registration must NOT create a session
    const sessions = await prisma.userSession.findMany({ where: { userId: testUserId } });
    assert.strictEqual(sessions.length, 0, "Newly registered user must have no active sessions");

    testWalletId = dbUser.wallet!.id;
  });

  await t.test("2. Player Login & Credentials Validation", async () => {
    // Attempt login with correct password
    const loginSuccess = await authService.login({
      identifier: testPhone,
      password: rawPassword,
    });

    assert.strictEqual(loginSuccess.user.id, testUserId, "Login should return correct user");
    assert.ok(loginSuccess.tokens.accessToken, "Login should issue access token");

    // Attempt login with invalid password
    await assert.rejects(
      authService.login({
        identifier: testPhone,
        password: "WrongPassword!",
      }),
      /Incorrect password/,
      "Login with incorrect password should throw ValidationError"
    );
  });

  await t.test("3. Wallet Credit (Deposit Ledger Entry)", async () => {
    const amountToCredit = 1000.00;
    const idempotencyKey = `credit_test_${rand}`;

    const ledger = await walletService.credit({
      userId: testUserId,
      amount: amountToCredit,
      type: "DEPOSIT",
      idempotencyKey,
      reference: "Mpesa_REF_123",
    });

    assert.strictEqual(Number(ledger.amount), amountToCredit, "Ledger amount should match credited amount");
    assert.strictEqual(Number(ledger.balanceBefore), 0, "Balance before credit should be 0");
    assert.strictEqual(Number(ledger.balanceAfter), amountToCredit, "Balance after credit should be equal to amount");

    // Retrieve active balance
    const walletBalance = await walletService.getBalance(testUserId);
    assert.strictEqual(walletBalance.availableAmount, "1000.00", "Wallet available amount should match credit");
    assert.strictEqual(walletBalance.reservedAmount, "0.00", "Wallet reserved amount should be 0");
  });

  await t.test("4. Wallet Debit & Insufficient Funds Guard", async () => {
    const amountToDebit = 400.00;
    const idempotencyKey = `debit_test_${rand}`;

    const ledger = await walletService.debit({
      userId: testUserId,
      amount: amountToDebit,
      type: "BET_DEBIT",
      idempotencyKey,
      reference: "BetSlip_REF_456",
    });

    assert.strictEqual(Number(ledger.amount), -amountToDebit, "Ledger amount should be negative for debits");
    assert.strictEqual(Number(ledger.balanceBefore), 1000.00, "Balance before debit should be 1000");
    assert.strictEqual(Number(ledger.balanceAfter), 600.00, "Balance after debit should be 600");

    const walletBalance = await walletService.getBalance(testUserId);
    assert.strictEqual(walletBalance.availableAmount, "600.00", "Wallet available amount should be updated to 600");

    // Attempt to debit more than available balance (600 KES)
    const overDebitAmount = 700.00;
    const overDebitKey = `debit_over_${rand}`;

    await assert.rejects(
      walletService.debit({
        userId: testUserId,
        amount: overDebitAmount,
        type: "BET_DEBIT",
        idempotencyKey: overDebitKey,
      }),
      (err) => {
        return err instanceof InsufficientFundsError;
      },
      "Over-debiting wallet should throw InsufficientFundsError"
    );

    // Verify wallet balance is unchanged
    const finalBalance = await walletService.getBalance(testUserId);
    assert.strictEqual(finalBalance.availableAmount, "600.00", "Wallet available amount should remain 600");
  });

  await t.test("5. Wallet Idempotency Gating", async () => {
    const amount = 100.00;
    const idempotencyKey = `idempotency_test_${rand}`;

    // First debit call
    const firstLedger = await walletService.debit({
      userId: testUserId,
      amount,
      type: "BET_DEBIT",
      idempotencyKey,
      reference: "Bet_First",
    });

    assert.strictEqual(Number(firstLedger.balanceAfter), 500.00, "Balance should be 500 after first 100 KES debit");

    // Second debit call with identical idempotency key (replay attack / network retry scenario)
    const secondLedger = await walletService.debit({
      userId: testUserId,
      amount,
      type: "BET_DEBIT",
      idempotencyKey,
      reference: "Bet_Retry_Duplicate",
    });

    // Verify that the returned ledger entry is the same as the first one and the balance was not mutated twice
    assert.strictEqual(secondLedger.id, firstLedger.id, "Second call should return the exact same ledger entry record");
    assert.strictEqual(Number(secondLedger.balanceAfter), 500.00, "Balance should remain 500.00");

    const walletBalance = await walletService.getBalance(testUserId);
    assert.strictEqual(walletBalance.availableAmount, "500.00", "Wallet balance should remain 500");
  });

  await t.test("6. High Concurrency Row-Level Lock Gating", async () => {
    // Run multiple parallel debit mutations simulating rapid betting actions
    const debitAmount = 50.00;
    const concurrencyCount = 3; // 3 parallel debits of 50 KES = 150 KES total
    
    const debitPromises = Array.from({ length: concurrencyCount }).map((_, index) => {
      return walletService.debit({
        userId: testUserId,
        amount: debitAmount,
        type: "BET_DEBIT",
        idempotencyKey: `concurrent_debit_${index}_${rand}`,
        reference: `Concurrent_Bet_${index}`,
      });
    });

    // Execute all mutations concurrently
    const results = await Promise.all(debitPromises);

    assert.strictEqual(results.length, concurrencyCount, "All concurrent debits should execute");
    
    // Fetch final wallet balance
    const finalBalance = await walletService.getBalance(testUserId);
    assert.strictEqual(finalBalance.availableAmount, "350.00", "Wallet balance should be exactly 350.00 after concurrent debits");

    // Confirm that a debit exceeding the remaining 350 KES triggers insufficient funds
    await assert.rejects(
      walletService.debit({
        userId: testUserId,
        amount: 351.00,
        type: "BET_DEBIT",
        idempotencyKey: `concurrent_after_${rand}`,
      }),
      (err) => err instanceof InsufficientFundsError,
      "Wallet should reject a debit of 351.00 KES with only 350.00 KES available"
    );
  });

  await t.test("7. Wallet Service - getBalance error when user not found", async () => {
    await assert.rejects(
      walletService.getBalance("non-existent-user-uuid"),
      (err: Error) => {
        assert.ok(err.message.includes("Wallet not found for user"));
        return true;
      }
    );
  });

  await t.test("8. Wallet Service - getTransactionHistory formatting", async () => {
    const history = await walletService.getTransactionHistory(testUserId, 5, 0);
    assert.ok(Array.isArray(history));
    assert.ok(history.length > 0, "should have at least one transaction in history");
    const item = history[0]!;
    assert.ok(item.id);
    assert.ok(item.amount);
    assert.ok(item.balanceBefore);
    assert.ok(item.balanceAfter);
    assert.ok(item.createdAt);
  });

  await t.test("9. Wallet Service - credit and debit validations for non-positive values", async () => {
    await assert.rejects(
      walletService.credit({
        userId: testUserId,
        amount: 0,
        type: "DEPOSIT",
        idempotencyKey: `invalid_credit_0_${rand}`,
      }),
      (err: Error) => err.message.includes("Credit amount must be greater than zero")
    );

    await assert.rejects(
      walletService.debit({
        userId: testUserId,
        amount: -10,
        type: "BET_DEBIT",
        idempotencyKey: `invalid_debit_neg_${rand}`,
      }),
      (err: Error) => err.message.includes("Debit amount must be greater than zero")
    );
  });

  // Always run database clean up after tests complete
  await cleanup();
});
