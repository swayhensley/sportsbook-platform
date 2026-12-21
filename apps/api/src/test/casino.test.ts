import "dotenv/config";
import assert from "node:assert";
import test from "node:test";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { CasinoService } from "../services/casino.service.js";
import { prisma } from "@repo/db";

test("Casino & Virtual Games Integration Tests", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const casinoService = new CasinoService();

  // Mock global.fetch for Palace Casino API calls
  const originalFetch = global.fetch;
  global.fetch = async (url: any, options: any) => {
    const urlStr = String(url);
    if (urlStr.includes("v4/user/create")) {
      return new Response(JSON.stringify({
        code: 0,
        message: "OK",
        data: { user_code: 999888 }
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (urlStr.includes("v4/game/game-url")) {
      return new Response(JSON.stringify({
        code: 0,
        message: "OK",
        data: { game_url: "https://agent.goldslotpalase.com/play/vswaysdogs" }
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return originalFetch ? originalFetch(url, options) : new Response();
  };

  // Create unique credentials for this test run to avoid collisions
  const rand = Math.floor(Math.random() * 1000000).toString().padStart(6, "0");
  const testPhone = `0733${rand}`;
  const testEmail = `casino_player_${rand}@sportsbook.example`;
  const rawPassword = "SecurePassword123!";
  
  let testUserId: string;
  let testGameSlug: string = "aviator"; // Seeded in Phase 3.2
  let testProviderSlug: string = "spribe"; // Seeded in Phase 3.2

  // Cleanup helper
  const cleanup = async () => {
    if (!testUserId) return;
    try {
      console.log(`[test-cleanup] Cleaning up records for test user ID: ${testUserId}`);
      
      // Delete child records first to satisfy foreign key constraints
      await prisma.gameTransaction.deleteMany({
        where: {
          wallet: { userId: testUserId }
        }
      });
      await prisma.gameRound.deleteMany({ where: { userId: testUserId } });
      await prisma.gameSession.deleteMany({ where: { userId: testUserId } });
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

  await t.test("0. Register User and Setup Wallet", async () => {
    // Programmatically seed required provider and game for catalog & session tests
    const provider = await prisma.provider.upsert({
      where: { slug: testProviderSlug },
      update: { name: "Spribe", type: "CRASH", status: "ACTIVE" },
      create: { name: "Spribe", slug: testProviderSlug, type: "CRASH", status: "ACTIVE" },
    });

    await prisma.casinoGame.upsert({
      where: { slug: testGameSlug },
      update: {
        name: "Aviator",
        type: "CRASH",
        isActive: true,
        providerId: provider.id,
        externalId: "aviator",
      },
      create: {
        name: "Aviator",
        slug: testGameSlug,
        type: "CRASH",
        isActive: true,
        providerId: provider.id,
        externalId: "aviator",
      },
    });

    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: testPhone,
      password: rawPassword,
      email: testEmail,
      firstName: "Casino",
      lastName: "Tester",
    });
    testUserId = reg.user.id;

    // Fund the wallet with 1000 KES
    await walletService.credit({
      userId: testUserId,
      amount: 1000.00,
      type: "DEPOSIT",
      idempotencyKey: `casino_seed_${rand}`,
      reference: "TEST_CASH_FUNDING",
    });

    const balance = await walletService.getBalance(testUserId);
    assert.strictEqual(balance.availableAmount, "1000.00", "Wallet must start with 1000 KES");
  });

  await t.test("1. Catalog Queries & Filters", async () => {
    const list = await casinoService.getGamesList({ limit: 10, offset: 0 });
    assert.ok(list.games.length > 0, "Catalog should return seeded games");
    assert.ok(list.total > 0, "Total games count should be greater than zero");

    // Test filter by type
    const crashList = await casinoService.getGamesList({ limit: 10, offset: 0, type: "CRASH" });
    assert.ok(crashList.games.every(g => g.type === "CRASH"), "Filtered list must only contain CRASH games");

    // Test categories list
    const categories = await casinoService.getCategoriesList();
    assert.ok(categories.length > 0, "Categories list should not be empty");
    assert.ok(categories.some(c => c.type === "CRASH"), "Should contain CRASH category");

    // Test providers list
    const providers = await casinoService.getProvidersList();
    assert.ok(providers.length > 0, "Providers list should not be empty");
  });

  await t.test("2. Session Launching", async () => {
    const launch = await casinoService.launchGame(testUserId, testGameSlug, "127.0.0.1", "Node-Test");
    assert.ok(launch.launchUrl, "Launch URL must be returned");
    assert.ok(launch.sessionId, "Session ID must be returned");
    assert.ok(launch.launchUrl.includes(launch.sessionId), "Launch URL must contain the session ID");

    // Verify Session is in DB
    const session = await prisma.gameSession.findUnique({
      where: { id: launch.sessionId }
    });
    assert.ok(session, "Game session should exist in the database");
    assert.strictEqual(session.userId, testUserId, "Session owner must match test user");
    assert.strictEqual(session.status, "ACTIVE", "Session must be ACTIVE");
  });

  await t.test("2.1 Palace Session Launching (Seamless)", async () => {
    // Seed a Palace provider and game
    const palaceProviderSlug = `palace-${rand}`;
    const palaceGameSlug = `palace-game-${rand}`;
    const palaceExternalId = `vswaysdogs-${rand}`;

    const palaceProvider = await prisma.provider.upsert({
      where: { slug: palaceProviderSlug },
      update: { name: "Palace Provider 1", type: "CASINO", status: "ACTIVE" },
      create: { name: "Palace Provider 1", slug: palaceProviderSlug, type: "CASINO", status: "ACTIVE" },
    });

    const palaceGame = await prisma.casinoGame.upsert({
      where: { slug: palaceGameSlug },
      update: {
        name: "Palace Game 1",
        type: "SLOT",
        isActive: true,
        providerId: palaceProvider.id,
        externalId: palaceExternalId,
      },
      create: {
        name: "Palace Game 1",
        slug: palaceGameSlug,
        type: "SLOT",
        isActive: true,
        providerId: palaceProvider.id,
        externalId: palaceExternalId,
      },
    });

    const balanceBefore = await walletService.getBalance(testUserId);
    
    const launch = await casinoService.launchGame(testUserId, palaceGameSlug, "127.0.0.1", "Node-Test");
    assert.ok(launch.launchUrl, "Palace Launch URL must be returned");
    assert.ok(launch.sessionId, "Palace Session ID must be returned");

    const balanceAfter = await walletService.getBalance(testUserId);
    assert.strictEqual(balanceAfter.availableAmount, balanceBefore.availableAmount, "Seamless launch must not debit wallet balance");

    // Clean up seeded game session
    await prisma.gameSession.deleteMany({ where: { id: launch.sessionId } });
    await prisma.casinoGame.delete({ where: { id: palaceGame.id } });
    await prisma.provider.delete({ where: { id: palaceProvider.id } });
  });

  await t.test("3. Seamless Wallet Webhooks: Debit, Credit & Idempotency", async () => {
    // 3.1 Launch a session first
    const launch = await casinoService.launchGame(testUserId, testGameSlug, "127.0.0.1", "Node-Test");
    const sessionId = launch.sessionId;
    const roundId = `round_${rand}_1`;
    const debitKey = `debit_key_${rand}_1`;

    // 3.2 Execute Debit callback (Place 150 KES bet)
    const debitResponse = await casinoService.handleSeamlessWebhook(testProviderSlug, "debit", {
      userId: testUserId,
      sessionId,
      roundId,
      amount: 150.00,
      reference: `BET:${roundId}`,
      idempotencyKey: debitKey,
    });

    assert.strictEqual(debitResponse.availableBalance, "850.00", "Balance must decrease by 150.00 to 850.00");
    assert.ok(debitResponse.transactionId, "Debit response must include transaction ID");

    // Verify round and transaction in DB
    const roundInDb = await prisma.gameRound.findFirst({
      where: { userId: testUserId, providerRoundId: roundId }
    });
    assert.ok(roundInDb, "Game round must exist in DB");
    assert.strictEqual(Number(roundInDb.stakeAmount), 150.00, "Stake amount must be 150.00");
    assert.strictEqual(roundInDb.status, "OPEN", "Game round status must be OPEN");

    // 3.3 Execute duplicate Debit call (Idempotency test)
    const duplicateDebit = await casinoService.handleSeamlessWebhook(testProviderSlug, "debit", {
      userId: testUserId,
      sessionId,
      roundId,
      amount: 150.00,
      reference: `BET:${roundId}`,
      idempotencyKey: debitKey,
    });
    assert.strictEqual(duplicateDebit.availableBalance, "850.00", "Balance must remain 850.00 on duplicate debit");
    assert.strictEqual(duplicateDebit.transactionId, debitResponse.transactionId, "Must return the same transaction ID");

    // 3.4 Execute Credit callback (Win 400 KES)
    const creditKey = `credit_key_${rand}_1`;
    const creditResponse = await casinoService.handleSeamlessWebhook(testProviderSlug, "credit", {
      userId: testUserId,
      sessionId,
      roundId,
      amount: 400.00,
      reference: `WIN:${roundId}`,
      idempotencyKey: creditKey,
    });

    assert.strictEqual(creditResponse.availableBalance, "1250.00", "Balance must increase by 400.00 to 1250.00");
    assert.ok(creditResponse.transactionId, "Credit response must include transaction ID");

    // Verify round is settled in DB
    const settledRound = await prisma.gameRound.findFirst({
      where: { userId: testUserId, providerRoundId: roundId }
    });
    assert.ok(settledRound, "Game round must exist");
    assert.strictEqual(Number(settledRound.winAmount), 400.00, "Win amount must be 400.00");
    assert.strictEqual(settledRound.status, "WON", "Game round status must be WON");
    assert.ok(settledRound.settledAt, "Settled timestamp must be present");

    // 3.5 Execute duplicate Credit call (Idempotency test)
    const duplicateCredit = await casinoService.handleSeamlessWebhook(testProviderSlug, "credit", {
      userId: testUserId,
      sessionId,
      roundId,
      amount: 400.00,
      reference: `WIN:${roundId}`,
      idempotencyKey: creditKey,
    });
    assert.strictEqual(duplicateCredit.availableBalance, "1250.00", "Balance must remain 1250.00 on duplicate credit");
    assert.strictEqual(duplicateCredit.transactionId, creditResponse.transactionId, "Must return the same transaction ID");
  });

  await t.test("4. Seamless Wallet Webhooks: Rollback / Refund", async () => {
    const launch = await casinoService.launchGame(testUserId, testGameSlug, "127.0.0.1", "Node-Test");
    const sessionId = launch.sessionId;
    const roundId = `round_${rand}_2`;
    const debitKey = `debit_key_${rand}_2`;
    const rollbackKey = `rollback_key_${rand}_2`;

    // Place bet of 250 KES
    const debitResponse = await casinoService.handleSeamlessWebhook(testProviderSlug, "debit", {
      userId: testUserId,
      sessionId,
      roundId,
      amount: 250.00,
      reference: `BET:${roundId}`,
      idempotencyKey: debitKey,
    });
    assert.strictEqual(debitResponse.availableBalance, "1000.00", "Balance should drop by 250.00 to 1000.00");

    // Rollback bet
    const rollbackResponse = await casinoService.handleSeamlessWebhook(testProviderSlug, "rollback", {
      userId: testUserId,
      sessionId,
      roundId,
      amount: 250.00,
      reference: `ROLLBACK:${roundId}`,
      idempotencyKey: rollbackKey,
    });

    assert.strictEqual(rollbackResponse.availableBalance, "1250.00", "Balance must be refunded to 1250.00");
    assert.ok(rollbackResponse.transactionId, "Rollback response must include transaction ID");

    // Verify round is VOID in DB
    const voidRound = await prisma.gameRound.findFirst({
      where: { userId: testUserId, providerRoundId: roundId }
    });
    assert.ok(voidRound, "Round should exist in DB");
    assert.strictEqual(voidRound.status, "VOID", "Round status must be VOID");

    // Replay rollback
    const duplicateRollback = await casinoService.handleSeamlessWebhook(testProviderSlug, "rollback", {
      userId: testUserId,
      sessionId,
      roundId,
      amount: 250.00,
      reference: `ROLLBACK:${roundId}`,
      idempotencyKey: rollbackKey,
    });
    assert.strictEqual(duplicateRollback.availableBalance, "1250.00", "Balance must remain 1250.00 on duplicate rollback");
    assert.strictEqual(duplicateRollback.transactionId, rollbackResponse.transactionId, "Must return the same transaction ID");
  });

  // Always clean up database records
  await cleanup();
  global.fetch = originalFetch;
});
