/**
 * Withdrawal tests — M-Pesa B2C flow.
 *
 * Integration tests (A–C) run against real Postgres and verify that the two-phase
 * withdrawal flow (hold-on-request, finalise-on-callback) is correct and atomic.
 *
 * Unit tests (D–G) use mocks to verify validation and idempotency logic in isolation.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { prisma, VerificationStatus, PaymentStatus, LedgerEntryType } from "@repo/db";
import type { DarajaB2CCallbackBody } from "../lib/daraja-b2c.client.js";
import { AppError, ValidationError, InsufficientFundsError } from "@repo/shared";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeMockB2CClient(conversationId: string) {
  let calls = 0;
  return {
    paymentRequest: async () => { calls++; return conversationId; },
    callCount: () => calls,
  };
}

function makeMockRedis(seed: Record<string, string> = {}) {
  const store = { ...seed };
  return {
    get: async (key: string) => store[key] ?? null,
    setex: async (key: string, _ttl: number, value: string) => { store[key] = value; return "OK"; },
    store,
  };
}

function successCallback(conversationId: string, withdrawalId: string): DarajaB2CCallbackBody {
  return {
    Result: {
      ResultType: 0,
      ResultCode: 0,
      ResultDesc: "The service request is processed successfully.",
      OriginatorConversationID: withdrawalId,
      ConversationID: conversationId,
      TransactionID: "MPESA_RECEIPT_001",
      ResultParameters: {
        ResultParameter: [
          { Key: "TransactionReceipt", Value: "MPESA_RECEIPT_001" },
          { Key: "TransactionAmount", Value: 500 },
        ],
      },
    },
  };
}

function failCallback(conversationId: string, withdrawalId: string, code = 2001): DarajaB2CCallbackBody {
  return {
    Result: {
      ResultType: 0,
      ResultCode: code,
      ResultDesc: "Insufficient funds in B2C account",
      OriginatorConversationID: withdrawalId,
      ConversationID: conversationId,
    },
  };
}

// ── A–C: Integration against real Postgres ────────────────────────────────────

test("Withdrawal integration (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  let successUserId = "";
  let failUserId = "";

  const cleanupUser = async (userId: string) => {
    if (!userId) return;
    try {
      await prisma.paymentTransaction.deleteMany({ where: { userId } });
      await prisma.ledgerEntry.deleteMany({ where: { userId } });
      await prisma.userSession.deleteMany({ where: { userId } });
      await prisma.userProfile.deleteMany({ where: { userId } });
      await prisma.wallet.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    } catch (err) {
      console.error("[withdrawal-integration cleanup]", err);
    }
  };

  t.after(async () => {
    await cleanupUser(successUserId);
    await cleanupUser(failUserId);
  });

  // ── A — request holds funds immediately ──────────────────────────────────

  await t.test("A — requestWithdrawal debits wallet immediately (WITHDRAWAL_HOLD)", async () => {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `0711${rand}`,
      password: "Withdraw1!",
      email: `withdraw_ok_${rand}@sportsbook.example`,
      firstName: "Wdraw",
      lastName: "OK",
    });
    successUserId = reg.user.id;

    // Mark user as KYC-verified
    await prisma.user.update({
      where: { id: successUserId },
      data: { verificationStatus: VerificationStatus.VERIFIED },
    });

    // Fund wallet with KES 1000
    await walletService.credit({
      userId: successUserId,
      amount: 1000,
      type: LedgerEntryType.DEPOSIT,
      idempotencyKey: `withdraw_fund_${rand}`,
      reference: "TEST_FUND",
    });

    const conversationId = `ws_B2C_success_${rand}`;
    const mockB2C = makeMockB2CClient(conversationId);

    const service = new WithdrawalService({
      b2cClient: mockB2C as any,
      redis: null,
      queue: null,
      b2cResultUrl: "https://test.sportsbook.example/b2c-result",
      b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
    });

    const result = await service.requestWithdrawal(successUserId, 500, `0711${rand}`);

    assert.ok(result.withdrawalId, "withdrawalId must be returned");
    assert.equal(mockB2C.callCount(), 1, "Daraja B2C must be called exactly once");

    // Wallet balance should be 500 immediately (hold applied)
    const balance = await walletService.getBalance(successUserId);
    assert.equal(balance.availableAmount, "500.00", "balance must be debited immediately after request");

    // Player-side WITHDRAWAL_HOLD entry (walletId set) must exist at −amount.
    // (ADR-0003 Phase B: the hold now also writes an operator counter-entry at
    // +amount; this asserts the player debit specifically.)
    const holdEntry = await prisma.ledgerEntry.findFirst({
      where: { userId: successUserId, type: LedgerEntryType.WITHDRAWAL_HOLD, walletId: { not: null } },
    });
    assert.ok(holdEntry, "WITHDRAWAL_HOLD ledger entry must exist");
    assert.equal(Number(holdEntry!.amount), -500, "hold entry amount must be -500");

    // PaymentTransaction must be PENDING
    const record = await prisma.paymentTransaction.findUnique({
      where: { id: result.withdrawalId },
    });
    assert.ok(record, "PaymentTransaction must exist");
    assert.equal(record!.status, PaymentStatus.PENDING);
    assert.equal(record!.providerReference, conversationId);
  });

  // ── B — B2C success marks COMPLETED, balance stays debited ──────────────

  await t.test("B — B2C success callback marks withdrawal COMPLETED, balance unchanged", async () => {
    // Re-load the PaymentTransaction for this user
    const record = await prisma.paymentTransaction.findFirst({
      where: { userId: successUserId, status: PaymentStatus.PENDING },
    });
    assert.ok(record, "PENDING withdrawal must exist from test A");

    const conversationId = record!.providerReference!;
    const payload = successCallback(conversationId, record!.id);

    // Seed Redis context so the service can look it up without a DB query
    const redis = makeMockRedis({
      [`mpesa:b2c:${conversationId}`]: JSON.stringify({
        withdrawalId: record!.id,
        userId: successUserId,
        amount: 500,
        status: "PENDING",
      }),
    });

    const service = new WithdrawalService({
      b2cClient: makeMockB2CClient(conversationId) as any,
      redis: redis as any,
      queue: null,
    });

    await service.processB2CCallback(payload);

    // PaymentTransaction must be SUCCEEDED
    const updated = await prisma.paymentTransaction.findUnique({ where: { id: record!.id } });
    assert.equal(updated!.status, PaymentStatus.SUCCEEDED);

    // Balance must still be 500 — no credit-back on success
    const balance = await walletService.getBalance(successUserId);
    assert.equal(balance.availableAmount, "500.00", "balance must remain 500 after B2C success");

    // No WITHDRAWAL_REVERSAL entry
    const reversalCount = await prisma.ledgerEntry.count({
      where: { userId: successUserId, type: LedgerEntryType.WITHDRAWAL_REVERSAL },
    });
    assert.equal(reversalCount, 0, "no WITHDRAWAL_REVERSAL entry on success");

    // Redis processed key must be set
    assert.ok(redis.store[`mpesa:b2c:processed:${conversationId}`], "processed key must be set");
  });

  // ── C — B2C failure reverses hold, wallet restored exactly once ──────────

  await t.test("C — B2C failure callback reverses hold, wallet fully restored", async () => {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `0722${rand}`,
      password: "Withdraw2!",
      email: `withdraw_fail_${rand}@sportsbook.example`,
      firstName: "Wdraw",
      lastName: "Fail",
    });
    failUserId = reg.user.id;

    await prisma.user.update({
      where: { id: failUserId },
      data: { verificationStatus: VerificationStatus.VERIFIED },
    });

    await walletService.credit({
      userId: failUserId,
      amount: 1000,
      type: LedgerEntryType.DEPOSIT,
      idempotencyKey: `withdraw_fail_fund_${rand}`,
      reference: "TEST_FUND",
    });

    const conversationId = `ws_B2C_fail_${rand}`;
    const mockB2C = makeMockB2CClient(conversationId);

    const service = new WithdrawalService({
      b2cClient: mockB2C as any,
      redis: null,
      queue: null,
      b2cResultUrl: "https://test.sportsbook.example/b2c-result",
      b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
    });

    const result = await service.requestWithdrawal(failUserId, 600, `0722${rand}`);

    // After hold: balance = 400
    const balanceAfterHold = await walletService.getBalance(failUserId);
    assert.equal(balanceAfterHold.availableAmount, "400.00");

    // Process failure webhook
    const redis = makeMockRedis({
      [`mpesa:b2c:${conversationId}`]: JSON.stringify({
        withdrawalId: result.withdrawalId,
        userId: failUserId,
        amount: 600,
        status: "PENDING",
      }),
    });

    const service2 = new WithdrawalService({
      b2cClient: mockB2C as any,
      redis: redis as any,
      queue: null,
    });

    await service2.processB2CCallback(failCallback(conversationId, result.withdrawalId));

    // Balance must be fully restored to 1000
    const balanceAfterReversal = await walletService.getBalance(failUserId);
    assert.equal(balanceAfterReversal.availableAmount, "1000.00", "balance must be restored after B2C failure");

    // Player-side WITHDRAWAL_REVERSAL entry (walletId set) must exist at +amount.
    const reversal = await prisma.ledgerEntry.findFirst({
      where: { userId: failUserId, type: LedgerEntryType.WITHDRAWAL_REVERSAL, walletId: { not: null } },
    });
    assert.ok(reversal, "WITHDRAWAL_REVERSAL ledger entry must exist");
    assert.equal(Number(reversal!.amount), 600, "reversal amount must be +600");

    // PaymentTransaction must be FAILED
    const record = await prisma.paymentTransaction.findUnique({ where: { id: result.withdrawalId } });
    assert.equal(record!.status, PaymentStatus.FAILED);
  });
});

// ── D–G: Unit tests (mocked DB) ───────────────────────────────────────────────

// ── D — duplicate B2C callback is a no-op ────────────────────────────────────

test("D — duplicate B2C callback (same conversationId) is a no-op", async () => {
  let creditCalls = 0;
  const mockWallet = {
    credit: async () => { creditCalls++; return {}; },
    debit: async () => ({}),
  };

  // Redis already has processed key — service must return immediately
  const redis = makeMockRedis({ "mpesa:b2c:processed:conv-dup-001": "1" });

  const service = new WithdrawalService({
    b2cClient: makeMockB2CClient("conv-dup-001") as any,
    walletService: mockWallet as any,
    redis: redis as any,
    queue: null,
    db: { paymentTransaction: { findFirst: async () => null } } as any,
  });

  const payload: DarajaB2CCallbackBody = {
    Result: {
      ResultType: 0,
      ResultCode: 2001,
      ResultDesc: "Duplicate",
      OriginatorConversationID: "wd-001",
      ConversationID: "conv-dup-001",
    },
  };

  await service.processB2CCallback(payload);

  assert.equal(creditCalls, 0, "duplicate callback must not trigger a credit");
});

// ── E — insufficient balance rejected before Daraja call ─────────────────────

test("E — withdrawal exceeding balance is rejected, no Daraja call made", async () => {
  let b2cCalls = 0;
  const mockB2C = {
    paymentRequest: async () => { b2cCalls++; return "conv-e"; },
  };

  // Mock DB: user verified, wallet with KES 200
  const mockDb = {
    paymentTransaction: {
      aggregate: async () => ({ _sum: { amount: null } }),
      create: async () => ({ id: "tx-e" }),
      update: async () => ({}),
    },
    user: {
      findUnique: async () => ({
        id: "user-e",
        verificationStatus: VerificationStatus.VERIFIED,
        // The registered number IS the payout destination, so the fixture must
        // carry it. The `phone` passed to requestWithdrawal below is only an
        // assertion that it is the same line.
        phone: "0712345678",
      }),
    },
    wallet: {
      findUnique: async () => ({ id: "wallet-e", userId: "user-e", availableAmount: 200, status: "ACTIVE", currency: "KES" }),
    },
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      // Simulate InsufficientFundsError from wallet debit
      throw new InsufficientFundsError();
    },
  };

  const service = new WithdrawalService({
    b2cClient: mockB2C as any,
    redis: null,
    queue: null,
    db: mockDb as any,
    b2cResultUrl: "https://test.example.com/result",
    b2cTimeoutUrl: "https://test.example.com/timeout",
  });

  await assert.rejects(
    () => service.requestWithdrawal("user-e", 500, "0712345678"),
    (err: any) => {
      assert.ok(err instanceof InsufficientFundsError || err instanceof AppError);
      return true;
    }
  );

  assert.equal(b2cCalls, 0, "Daraja B2C must NOT be called when balance is insufficient");
});

// ── F — first withdrawal without KYC returns KYC_REQUIRED ────────────────────

test("F — withdrawal without KYC returns KYC_REQUIRED", async () => {
  const mockDb = {
    paymentTransaction: {
      aggregate: async () => ({ _sum: { amount: null } }),
    },
    user: {
      findUnique: async () => ({
        id: "user-f",
        verificationStatus: VerificationStatus.NOT_STARTED,
      }),
    },
    wallet: { findUnique: async () => ({ id: "wallet-f", status: "ACTIVE" }) },
  };

  const service = new WithdrawalService({
    b2cClient: makeMockB2CClient("conv-f") as any,
    redis: null,
    queue: null,
    db: mockDb as any,
    b2cResultUrl: "https://test.example.com/result",
    b2cTimeoutUrl: "https://test.example.com/timeout",
  });

  await assert.rejects(
    () => service.requestWithdrawal("user-f", 500, "0712345678"),
    (err: any) => {
      assert.ok(err instanceof AppError);
      assert.equal(err.code, "KYC_REQUIRED");
      return true;
    }
  );
});

// ── G — amount below KES 100 / above KES 150,000 rejected at entry ───────────

test("G — amount below KES 100 or above KES 150,000 is rejected immediately", async () => {
  const service = new WithdrawalService({
    b2cClient: makeMockB2CClient("conv-g") as any,
    redis: null,
    queue: null,
    db: {} as any,
    b2cResultUrl: "https://test.example.com/result",
    b2cTimeoutUrl: "https://test.example.com/timeout",
  });

  await assert.rejects(
    () => service.requestWithdrawal("user-g", 99, "0712345678"),
    (err: any) => {
      assert.ok(err instanceof ValidationError);
      assert.match(err.message, /100/);
      return true;
    }
  );

  await assert.rejects(
    () => service.requestWithdrawal("user-g", 150_001, "0712345678"),
    (err: any) => {
      assert.ok(err instanceof ValidationError);
      assert.match(err.message, /150,000/);
      return true;
    }
  );
});
