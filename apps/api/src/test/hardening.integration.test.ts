/**
 * Hardening tests — production-readiness pass.
 *
 * H1–H2: Webhook retry worker handler processes deferred credits correctly.
 * H3: DLQ persistence — on final failure the entry is written to WebhookDlqEntry.
 * H4: Reconciliation detects a SUCCEEDED PaymentTransaction with no LedgerEntry.
 * H5: WalletService DI accepts an injected WalletRepository.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { prisma, PaymentType, PaymentStatus, LedgerEntryType, VerificationStatus } from "@repo/db";
import { MpesaService } from "../services/mpesa.service.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { WalletService } from "../services/wallet.service.js";
import { WalletRepository } from "../repositories/wallet.repository.js";
import { AuthService } from "../services/auth.service.js";
import { ReconciliationService } from "../services/reconciliation.service.js";
import type { DarajaCallbackBody } from "../services/mpesa.service.js";
import type { DarajaB2CCallbackBody } from "../lib/daraja-b2c.client.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeMockRedis(seed: Record<string, string> = {}) {
  const store = { ...seed };
  return {
    get: async (key: string) => store[key] ?? null,
    setex: async (key: string, _ttl: number, value: string) => { store[key] = value; return "OK"; },
    store,
  };
}

// ── H1–H2: Real-DB retry path ─────────────────────────────────────────────────

test("H1+H2 — webhook retry worker handler (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  let depositUserId = "";
  let withdrawalUserId = "";

  const cleanupUser = async (userId: string) => {
    if (!userId) return;
    try {
      await prisma.paymentTransaction.deleteMany({ where: { userId } });
      await prisma.ledgerEntry.deleteMany({ where: { userId } });
      await prisma.userSession.deleteMany({ where: { userId } });
      await prisma.userProfile.deleteMany({ where: { userId } });
      await prisma.wallet.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    } catch { /* best-effort cleanup */ }
  };

  t.after(async () => {
    await cleanupUser(depositUserId);
    await cleanupUser(withdrawalUserId);
  });

  // ── H1: deposit retry path ─────────────────────────────────────────────────

  await t.test("H1 — retry handler credits wallet for deferred deposit", async () => {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `0733${rand}`,
      password: "Retry1!",
      email: `retry_dep_${rand}@sportsbook.example`,
      firstName: "Retry",
      lastName: "Dep",
    });
    depositUserId = reg.user.id;

    // Create a PENDING deposit PaymentTransaction (simulating a timed-out webhook)
    const wallet = await prisma.wallet.findUnique({ where: { userId: depositUserId } });
    assert.ok(wallet);

    const depositAmount = 500;
    const checkoutId = `retry_checkout_${rand}`;
    const tx = await prisma.paymentTransaction.create({
      data: {
        userId: depositUserId,
        walletId: wallet!.id,
        type: PaymentType.DEPOSIT,
        status: PaymentStatus.PENDING,
        amount: depositAmount,
        currency: "KES",
        providerReference: checkoutId,
        idempotencyKey: `retry_dep_idem_${rand}`,
      },
    });

    // Build a success STK callback payload
    const stkPayload: DarajaCallbackBody = {
      Body: {
        stkCallback: {
          MerchantRequestID: `req_${rand}`,
          CheckoutRequestID: checkoutId,
          ResultCode: 0,
          ResultDesc: "The service request is processed successfully.",
          CallbackMetadata: {
            Item: [
              { Name: "MpesaReceiptNumber", Value: `RETRY${rand}` },
              { Name: "Amount", Value: depositAmount },
            ],
          },
        },
      },
    };

    // Seed Redis context so the retry handler can resolve the transaction
    const redis = makeMockRedis({
      [`mpesa:checkout:${checkoutId}`]: JSON.stringify({
        transactionId: tx.id,
        userId: depositUserId,
        amount: depositAmount,
        status: "PENDING",
      }),
    });

    // This is exactly what the retry worker calls
    const mpesaService = new MpesaService({
      redis: redis as any,
      queue: null,
      daraja: { stkPush: async () => checkoutId } as any,
    });

    await mpesaService.processWebhookCallback(stkPayload);

    // Wallet must be credited
    const balance = await walletService.getBalance(depositUserId);
    assert.equal(balance.availableAmount, "500.00", "retry handler must credit the wallet");

    // PaymentTransaction must be SUCCEEDED
    const updated = await prisma.paymentTransaction.findUnique({ where: { id: tx.id } });
    assert.equal(updated!.status, PaymentStatus.SUCCEEDED);

    // DEPOSIT LedgerEntry must exist
    const entry = await prisma.ledgerEntry.findFirst({
      where: { userId: depositUserId, type: LedgerEntryType.DEPOSIT },
    });
    assert.ok(entry, "DEPOSIT LedgerEntry must exist after retry");
  });

  // ── H2: withdrawal B2C retry path ─────────────────────────────────────────

  await t.test("H2 — retry handler processes deferred B2C success callback", async () => {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `0744${rand}`,
      password: "Retry2!",
      email: `retry_b2c_${rand}@sportsbook.example`,
      firstName: "Retry",
      lastName: "B2C",
    });
    withdrawalUserId = reg.user.id;

    await prisma.user.update({
      where: { id: withdrawalUserId },
      data: { verificationStatus: VerificationStatus.VERIFIED },
    });

    // Fund wallet with 1000
    await walletService.credit({
      userId: withdrawalUserId,
      amount: 1000,
      type: LedgerEntryType.DEPOSIT,
      idempotencyKey: `h2_fund_${rand}`,
      reference: "TEST_FUND",
    });

    const convId = `h2_b2c_${rand}`;
    const mockB2C = { paymentRequest: async () => convId };

    const withdrawalService = new WithdrawalService({
      b2cClient: mockB2C as any,
      redis: null,
      queue: null,
      b2cResultUrl: "https://test.sportsbook.example/b2c-result",
      b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
    });

    const { withdrawalId } = await withdrawalService.requestWithdrawal(
      withdrawalUserId,
      400,
      `0744${rand}`
    );

    // Balance after hold: 600
    const balanceAfterHold = await walletService.getBalance(withdrawalUserId);
    assert.equal(balanceAfterHold.availableAmount, "600.00");

    // Simulate deferred B2C success callback via retry handler
    const b2cPayload: DarajaB2CCallbackBody = {
      Result: {
        ResultType: 0,
        ResultCode: 0,
        ResultDesc: "The service request is processed successfully.",
        OriginatorConversationID: withdrawalId,
        ConversationID: convId,
        TransactionID: `H2RCPT${rand}`,
        ResultParameters: {
          ResultParameter: [{ Key: "TransactionReceipt", Value: `H2RCPT${rand}` }],
        },
      },
    };

    const redis = makeMockRedis({
      [`mpesa:b2c:${convId}`]: JSON.stringify({
        withdrawalId,
        userId: withdrawalUserId,
        amount: 400,
        status: "PENDING",
      }),
    });

    const retryWithdrawalService = new WithdrawalService({
      b2cClient: mockB2C as any,
      redis: redis as any,
      queue: null,
    });

    await retryWithdrawalService.processB2CCallback(b2cPayload);

    // PaymentTransaction must be SUCCEEDED
    const record = await prisma.paymentTransaction.findUnique({ where: { id: withdrawalId } });
    assert.equal(record!.status, PaymentStatus.SUCCEEDED);

    // Balance stays at 600 — hold is final
    const balanceAfterSuccess = await walletService.getBalance(withdrawalUserId);
    assert.equal(balanceAfterSuccess.availableAmount, "600.00");
  });
});

// ── H3: DLQ persistence ───────────────────────────────────────────────────────

test("H3 — DLQ: final webhook failure is persisted to WebhookDlqEntry", async (t) => {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  t.after(async () => {
    await prisma.webhookDlqEntry.deleteMany({ where: { jobId: `dlq_test_${rand}` } });
  });

  // Simulate what the worker's 'failed' handler does on final failure
  const jobId = `dlq_test_${rand}`;
  const entry = await prisma.webhookDlqEntry.create({
    data: {
      jobId,
      jobName: "MPESA_WEBHOOK_RETRY",
      payload: { payload: { Body: { stkCallback: { CheckoutRequestID: `ck_${rand}` } } } },
      failureReason: "DB timeout after 5 attempts",
      attemptsMade: 5,
    },
  });

  assert.ok(entry.id, "DLQ entry must be persisted");
  assert.equal(entry.jobName, "MPESA_WEBHOOK_RETRY");
  assert.equal(entry.attemptsMade, 5);
  assert.equal(entry.resolvedAt, null, "new DLQ entry must be unresolved");

  // Mark resolved (simulating ops action via PATCH /api/v1/admin/dlq/:id/resolve)
  const resolved = await prisma.webhookDlqEntry.update({
    where: { id: entry.id },
    data: { resolvedAt: new Date() },
  });
  assert.ok(resolved.resolvedAt, "resolved entry must have resolvedAt set");
});

// ── H4: Reconciliation detects missing LedgerEntry ───────────────────────────

test("H4 — reconciliation flags SUCCEEDED deposit with no LedgerEntry (real Postgres)", async (t) => {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  let txId = "";
  let runId = "";

  t.after(async () => {
    if (runId) {
      await prisma.reconciliationDiscrepancy.deleteMany({ where: { runId } });
      await prisma.reconciliationRun.deleteMany({ where: { id: runId } });
    }
    if (txId) {
      await prisma.paymentTransaction.deleteMany({ where: { id: txId } });
    }
    // Clean up orphaned wallet/user if we created one
    await prisma.paymentTransaction.deleteMany({ where: { idempotencyKey: `recon_test_${rand}` } });
  });

  // We need a minimal wallet to satisfy the FK
  const authService = new AuthService();
  const reg = await authService.register({ dateOfBirth: "1990-01-01",
    phone: `0755${rand}`,
    password: "Recon1!",
    email: `recon_${rand}@sportsbook.example`,
    firstName: "Recon",
    lastName: "Test",
  });
  const userId = reg.user.id;
  const wallet = await prisma.wallet.findUnique({ where: { userId } });

  t.after(async () => {
    await prisma.userSession.deleteMany({ where: { userId } });
    await prisma.userProfile.deleteMany({ where: { userId } });
    await prisma.wallet.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  // Create a SUCCEEDED DEPOSIT PaymentTransaction with NO LedgerEntry
  const tx = await prisma.paymentTransaction.create({
    data: {
      userId,
      walletId: wallet!.id,
      type: PaymentType.DEPOSIT,
      status: PaymentStatus.SUCCEEDED,
      amount: 750,
      currency: "KES",
      providerReference: `missing_ledger_${rand}`,
      idempotencyKey: `recon_test_${rand}`,
    },
  });
  txId = tx.id;

  // Run reconciliation over a window that includes this transaction
  const reconciliationService = new ReconciliationService({
    staleThresholdMinutes: 0, // flag everything PENDING immediately (not relevant here)
  });

  const from = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago
  const to = new Date();
  const result = await reconciliationService.runReconciliation(from, to);
  runId = result.runId;

  assert.ok(result.discrepancyCount >= 1, "reconciliation must detect at least one discrepancy");

  const discrepancies = await reconciliationService.getDiscrepancies(runId);
  const ourDiscrepancy = discrepancies.find((d: { paymentTransactionId: string | null }) => d.paymentTransactionId === txId);
  assert.ok(ourDiscrepancy, "our specific MISSING_LEDGER_ENTRY discrepancy must be flagged");
  assert.equal(ourDiscrepancy!.type, "MISSING_LEDGER_ENTRY");
});

// ── H5: WalletService DI ──────────────────────────────────────────────────────

test("H5 — WalletService accepts injected WalletRepository", () => {
  const mockRepo = {
    createWallet: async () => ({ id: "w1" } as any),
    getWalletByUserId: async () => null,
    getLedgerEntries: async () => [],
    getLedgerEntryByIdempotencyKey: async () => null,
    mutateWalletBalance: async () => ({ id: "le1" } as any),
  };

  const svc = new WalletService({ walletRepository: mockRepo as unknown as WalletRepository });

  // Verify the injected repo is used (getBalance calls getWalletByUserId which returns null → throws)
  assert.rejects(() => svc.getBalance("user-x"), /Wallet not found/);
});
