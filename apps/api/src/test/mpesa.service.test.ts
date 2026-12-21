/**
 * Unit/integration tests for the M-Pesa deposit flow.
 *
 * Covers: MpesaService (initiateDeposit, processWebhookCallback, getDepositStatus),
 * DarajaClient (OAuth token caching), and the webhook route (signature check).
 *
 * All DB, Redis, Daraja, and WalletService dependencies are injected as mocks —
 * no network or DB connections are made.
 *
 * "dotenv/config" must be FIRST so DATABASE_URL / JWT_ACCESS_SECRET are set
 * before config.ts runs in the module graph.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { MpesaService } from "../services/mpesa.service.js";
import { DarajaClient } from "../lib/daraja.client.js";
import { mpesaWebhookRoute } from "../routes/webhooks/mpesa.route.js";
import { ValidationError, AppError } from "@repo/shared";

// ── Fixture helpers ───────────────────────────────────────────────────────────

const CHECKOUT_ID = "ws_CO_TestId_001";
const USER_ID = "user-mpesa-test-1";
const WALLET_ID = "wallet-mpesa-1";
const TX_ID = "tx-mpesa-001";

function makeWallet() {
  return { id: WALLET_ID, userId: USER_ID, availableAmount: 5000, status: "ACTIVE", currency: "KES" };
}

function makePendingTx(overrides: Record<string, unknown> = {}) {
  return {
    id: TX_ID,
    userId: USER_ID,
    walletId: WALLET_ID,
    type: "DEPOSIT",
    status: "PENDING",
    amount: 500,
    currency: "KES",
    customerPhone: "254712345678",
    idempotencyKey: "idem-mpesa-1",
    providerReference: CHECKOUT_ID,
    providerStatus: "STK_SENT",
    requestedAt: new Date(),
    ...overrides,
  };
}

/** Mock Daraja client — records how many times stkPush was called */
function makeMockDaraja(checkoutId = CHECKOUT_ID) {
  let calls = 0;
  return {
    stkPush: async () => { calls++; return checkoutId; },
    callCount: () => calls,
  };
}

/** Mock Redis with simple in-memory store */
function makeMockRedis(seed: Record<string, string> = {}) {
  const store = { ...seed };
  return {
    get: async (key: string) => store[key] ?? null,
    setex: async (key: string, _ttl: number, value: string) => { store[key] = value; return "OK"; },
    store, // expose for assertions
  };
}

/** Mock WalletService — records whether the deposit posting was called.
 * The confirmed-deposit credit now posts double-entry (ADR-0003 Phase B), so the
 * deposit path invokes postDoubleEntry rather than the single-entry credit. */
function makeMockWalletService() {
  let creditCallCount = 0;
  return {
    credit: async (..._args: any[]) => { creditCallCount++; return {}; },
    postDoubleEntry: async (..._args: any[]) => { creditCallCount++; return { transactionGroupId: "grp", playerEntry: {}, operatorEntry: {} }; },
    creditCallCount: () => creditCallCount,
  };
}

/** Mock DB — minimal Prisma-shaped object */
function makeMockDb(opts: {
  wallet?: any;
  findFirst?: any;
  throwOnStkFail?: boolean;
}) {
  const tx = makePendingTx();
  return {
    wallet: { findUnique: async () => opts.wallet ?? makeWallet() },
    paymentTransaction: {
      create: async (args: any) => ({ ...tx, ...args.data, id: TX_ID }),
      update: async (args: any) => ({ ...tx, ...args.data }),
      findFirst: async () => opts.findFirst ?? tx,
      findUnique: async () => tx,
    },
    $transaction: async (fn: (txClient: any) => Promise<any>) => {
      const txClient = {
        paymentTransaction: {
          update: async (args: any) => ({ ...tx, ...args.data }),
          findUnique: async () => tx,
        },
      };
      return fn(txClient);
    },
  };
}

function makeSuccessCallbackPayload(checkoutId = CHECKOUT_ID) {
  return {
    Body: {
      stkCallback: {
        MerchantRequestID: "merchant-001",
        CheckoutRequestID: checkoutId,
        ResultCode: 0,
        ResultDesc: "The service request is processed successfully.",
        CallbackMetadata: {
          Item: [
            { Name: "Amount", Value: 500 },
            { Name: "MpesaReceiptNumber", Value: "REC123ABC" },
            { Name: "TransactionDate", Value: 20260614123456 },
            { Name: "PhoneNumber", Value: 254712345678 },
          ],
        },
      },
    },
  };
}

function makeFailCallbackPayload(checkoutId = CHECKOUT_ID, resultCode = 1032) {
  return {
    Body: {
      stkCallback: {
        MerchantRequestID: "merchant-001",
        CheckoutRequestID: checkoutId,
        ResultCode: resultCode,
        ResultDesc: "Request cancelled by user",
      },
    },
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

// 1 — initiateDeposit creates a PENDING transaction and returns checkoutRequestId
test("1 — initiateDeposit creates a PENDING transaction and returns checkoutRequestId", async () => {
  const daraja = makeMockDaraja();
  const redis = makeMockRedis();
  const db = makeMockDb({});

  const service = new MpesaService({
    daraja: daraja as any,
    walletService: makeMockWalletService() as any,
    redis: redis as any,
    queue: null,
    db: db as any,
    callbackUrl: "https://test.sportsbook.example/webhook",
  });

  const result = await service.initiateDeposit(USER_ID, 500, "0712345678");

  assert.equal(result.checkoutRequestId, CHECKOUT_ID, "should return checkoutRequestId");
  assert.equal(result.message, "Check your phone to complete the payment");
  assert.equal(daraja.callCount(), 1, "Daraja stkPush must be called exactly once");

  // Context should be stored in Redis
  const stored = redis.store[`mpesa:checkout:${CHECKOUT_ID}`];
  assert.ok(stored, "checkout context must be stored in Redis");
  const ctx = JSON.parse(stored);
  assert.equal(ctx.userId, USER_ID);
  assert.equal(ctx.amount, 500);
  assert.equal(ctx.status, "PENDING");
});

// 2 — OAuth token is reused from Redis cache (fetch called only once across two calls)
test("2 — OAuth token is reused from Redis cache on second call (Daraja fetch called once)", async () => {
  let fetchCalls = 0;
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async (url: string | URL | Request) => {
      fetchCalls++;
      const u = String(url);
      if (u.includes("/oauth/")) {
        return { ok: true, json: async () => ({ access_token: "cached-token-abc" }) } as any;
      }
      if (u.includes("/stkpush/")) {
        return {
          ok: true,
          json: async () => ({ ResponseCode: "0", CheckoutRequestID: "ws_CO_abc", MerchantRequestID: "m1", ResponseDescription: "", CustomerMessage: "" }),
        } as any;
      }
      throw new Error(`Unexpected fetch to ${u}`);
    };

    // Redis starts empty → first getAccessToken hits Daraja and populates cache
    let cachedToken: string | null = null;
    const redis = {
      get: async (_key: string) => cachedToken,
      setex: async (_key: string, _ttl: number, value: string) => { cachedToken = value; return "OK"; },
    };

    process.env.DARAJA_CONSUMER_KEY = "test-key";
    process.env.DARAJA_CONSUMER_SECRET = "test-secret";
    process.env.DARAJA_SHORTCODE = "174379";
    process.env.DARAJA_PASSKEY = "test-passkey";

    const client = new DarajaClient({ redis: redis as any, baseUrl: "https://test.daraja.example" });

    // First call — cache miss → hits Daraja OAuth
    const token1 = await client.getAccessToken();
    assert.equal(token1, "cached-token-abc");
    assert.equal(fetchCalls, 1, "first call must hit Daraja OAuth");

    // Second call — cache hit → must NOT call Daraja again
    const token2 = await client.getAccessToken();
    assert.equal(token2, "cached-token-abc");
    assert.equal(fetchCalls, 1, "second call must reuse Redis cache — fetch count stays at 1");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 3 — successful webhook credits wallet exactly once via LedgerEntry
test("3 — successful webhook credits wallet exactly once via LedgerEntry (inside $transaction)", async () => {
  const walletSvc = makeMockWalletService();
  const redis = makeMockRedis();
  const db = makeMockDb({});

  const service = new MpesaService({
    daraja: makeMockDaraja() as any,
    walletService: walletSvc as any,
    redis: redis as any,
    queue: null,
    db: db as any,
    callbackUrl: "https://test.sportsbook.example/webhook",
  });

  // Seed Redis with the checkout context so the service can find it
  await redis.setex(
    `mpesa:checkout:${CHECKOUT_ID}`,
    300,
    JSON.stringify({ transactionId: TX_ID, userId: USER_ID, amount: 500, status: "PENDING" })
  );

  await service.processWebhookCallback(makeSuccessCallbackPayload() as any);

  assert.equal(walletSvc.creditCallCount(), 1, "wallet.credit must be called exactly once");

  // Processed fence must be set
  assert.ok(redis.store[`mpesa:processed:${CHECKOUT_ID}`], "processed key must be set in Redis");

  // Status in checkout context must be updated to COMPLETED
  const updated = JSON.parse(redis.store[`mpesa:checkout:${CHECKOUT_ID}`] ?? "{}");
  assert.equal(updated.status, "COMPLETED");
});

// 4 — duplicate webhook for same checkoutRequestId does not double-credit
test("4 — duplicate webhook (same checkoutRequestId) is a no-op — wallet not credited twice", async () => {
  const walletSvc = makeMockWalletService();
  const redis = makeMockRedis({
    [`mpesa:checkout:${CHECKOUT_ID}`]: JSON.stringify({
      transactionId: TX_ID,
      userId: USER_ID,
      amount: 500,
      status: "PENDING",
    }),
    // Pre-mark as already processed — simulates the second arrival
    [`mpesa:processed:${CHECKOUT_ID}`]: "1",
  });

  const service = new MpesaService({
    daraja: makeMockDaraja() as any,
    walletService: walletSvc as any,
    redis: redis as any,
    queue: null,
    db: makeMockDb({}) as any,
    callbackUrl: "https://test.sportsbook.example/webhook",
  });

  await service.processWebhookCallback(makeSuccessCallbackPayload() as any);

  assert.equal(walletSvc.creditCallCount(), 0, "duplicate callback must not trigger a second credit");
});

// 5 — failed ResultCode marks Transaction FAILED, wallet balance unchanged
test("5 — failed ResultCode marks transaction FAILED and wallet is not credited", async () => {
  const walletSvc = makeMockWalletService();
  const redis = makeMockRedis();
  let updatedStatus: string | null = null;

  const db = {
    ...makeMockDb({}),
    paymentTransaction: {
      ...makeMockDb({}).paymentTransaction,
      update: async (args: any) => {
        if (args.data.status) updatedStatus = args.data.status;
        return { ...makePendingTx(), ...args.data };
      },
      findFirst: async () => makePendingTx(),
    },
  };

  await redis.setex(
    `mpesa:checkout:${CHECKOUT_ID}`,
    300,
    JSON.stringify({ transactionId: TX_ID, userId: USER_ID, amount: 500, status: "PENDING" })
  );

  const service = new MpesaService({
    daraja: makeMockDaraja() as any,
    walletService: walletSvc as any,
    redis: redis as any,
    queue: null,
    db: db as any,
    callbackUrl: "https://test.sportsbook.example/webhook",
  });

  await service.processWebhookCallback(makeFailCallbackPayload() as any);

  assert.equal(updatedStatus, "FAILED", "transaction status must be FAILED");
  assert.equal(walletSvc.creditCallCount(), 0, "wallet must NOT be credited on failure");

  const ctxAfter = JSON.parse(redis.store[`mpesa:checkout:${CHECKOUT_ID}`] ?? "{}");
  assert.equal(ctxAfter.status, "FAILED", "Redis checkout context must reflect FAILED status");
});

// 6 — webhook with wrong path token returns 401 (secret is in the URL path, not a header)
test("6 — webhook request with wrong path token returns 401", async () => {
  let processed = false;
  const app = Fastify({ logger: false });
  await app.register(mpesaWebhookRoute, {
    mpesaService: { processWebhookCallback: async () => { processed = true; } } as any,
    queue: null,
    webhookSecret: "correct-secret-xyz",
  });
  await app.ready();

  // Wrong token in the path
  const res = await app.inject({
    method: "POST",
    url: "/wrong-secret",
    headers: { "content-type": "application/json" },
    payload: makeSuccessCallbackPayload(),
  });

  assert.equal(res.statusCode, 401);
  const body = res.json();
  assert.equal(body.code, "INVALID_SIGNATURE");
  assert.equal(processed, false, "rejected callback must not reach the service");

  // Empty token segment (POST /) → constant-time compare fails → 401, no processing
  const noToken = await app.inject({
    method: "POST",
    url: "/",
    headers: { "content-type": "application/json" },
    payload: makeSuccessCallbackPayload(),
  });
  assert.equal(noToken.statusCode, 401, "empty token segment → 401, never authenticates");
  assert.equal(processed, false, "missing-token callback must not reach the service");
});

// 7 — status poll returns cached status without calling Daraja
test("7 — getDepositStatus returns status from Redis without calling Daraja", async () => {
  const darajaCallCount = { n: 0 };
  const daraja = {
    stkPush: async () => { darajaCallCount.n++; return CHECKOUT_ID; },
    getAccessToken: async () => { darajaCallCount.n++; return "token"; },
  };

  const redis = makeMockRedis({
    [`mpesa:checkout:${CHECKOUT_ID}`]: JSON.stringify({
      transactionId: TX_ID,
      userId: USER_ID,
      amount: 750,
      status: "COMPLETED",
    }),
  });

  const service = new MpesaService({
    daraja: daraja as any,
    walletService: makeMockWalletService() as any,
    redis: redis as any,
    queue: null,
    db: makeMockDb({}) as any,
    callbackUrl: "https://test.sportsbook.example/webhook",
  });

  const result = await service.getDepositStatus(CHECKOUT_ID, USER_ID);

  assert.equal(result.status, "COMPLETED");
  assert.equal(result.amount, 750);
  assert.equal(darajaCallCount.n, 0, "Daraja must NOT be called during status poll");
});

// 8 — amount below KES 100 or above KES 150,000 is rejected
test("8 — initiateDeposit rejects amount below KES 100 and above KES 150,000", async () => {
  const service = new MpesaService({
    daraja: makeMockDaraja() as any,
    walletService: makeMockWalletService() as any,
    redis: makeMockRedis() as any,
    queue: null,
    db: makeMockDb({}) as any,
    callbackUrl: "https://test.sportsbook.example/webhook",
  });

  // Below minimum
  await assert.rejects(
    () => service.initiateDeposit(USER_ID, 99, "0712345678"),
    (err: any) => {
      assert.ok(err instanceof ValidationError);
      assert.match(err.message, /100/);
      return true;
    }
  );

  // Above maximum
  await assert.rejects(
    () => service.initiateDeposit(USER_ID, 150_001, "0712345678"),
    (err: any) => {
      assert.ok(err instanceof ValidationError);
      assert.match(err.message, /150,000/);
      return true;
    }
  );

  // Boundary values must NOT throw
  const db = makeMockDb({});
  const daraja = makeMockDaraja();
  const svc2 = new MpesaService({
    daraja: daraja as any,
    walletService: makeMockWalletService() as any,
    redis: makeMockRedis() as any,
    queue: null,
    db: db as any,
    callbackUrl: "https://test.sportsbook.example/webhook",
  });

  await assert.doesNotReject(() => svc2.initiateDeposit(USER_ID, 100, "0712345678"));
  await assert.doesNotReject(() => svc2.initiateDeposit(USER_ID, 150_000, "0712345678"));
});
