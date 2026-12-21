/**
 * Daraja B2C result/timeout callback — path-token auth guard.
 *
 * Like the STK deposit callback, the B2C result callback authenticates via a
 * shared secret carried in the URL PATH (the ResultURL/QueueTimeOutURL we
 * register with Daraja), NOT a header — Safaricom cannot attach custom headers.
 *
 * These route-level tests (injected stub service, no DB) prove the auth gate:
 *  - valid token  → 200, callback reaches the service exactly once
 *  - wrong token  → 401 INVALID_SIGNATURE, service NOT called
 *  - empty token  → 401 (constant-time compare fails), service NOT called
 *
 * The B2C ledger/reversal behaviour itself is covered by the real-DB
 * money-csrf-gate integration test (MG-2).
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { mpesaB2CWebhookRoute } from "../routes/webhooks/mpesa-b2c.route.js";

const TEST_SECRET = "b2c-test-webhook-secret-constant-time";

function makeB2CResultPayload() {
  return {
    Result: {
      ResultType: 0,
      ResultCode: 0,
      ResultDesc: "The service request is processed successfully.",
      OriginatorConversationID: "b2c-orig-001",
      ConversationID: "AG_20260628_b2c001",
      TransactionID: "TX12345B2C",
    },
  };
}

async function buildApp() {
  let calls = 0;
  const app = Fastify({ logger: false });
  await app.register(mpesaB2CWebhookRoute, {
    withdrawalService: { processB2CCallback: async () => { calls++; } } as never,
    queue: null,
    webhookSecret: TEST_SECRET,
  });
  await app.ready();
  return { app, calls: () => calls };
}

test("B2C-TOK-1 — valid path token → 200, callback processed once", async () => {
  const { app, calls } = await buildApp();
  try {
    const res = await app.inject({
      method: "POST",
      url: `/${TEST_SECRET}`,
      headers: { "content-type": "application/json" },
      payload: makeB2CResultPayload(),
    });
    assert.equal(res.statusCode, 200, "valid token must return 200");
    assert.equal(calls(), 1, "valid callback must reach the service exactly once");
  } finally {
    await app.close();
  }
});

test("B2C-TOK-2 — wrong path token → 401, service not called", async () => {
  const { app, calls } = await buildApp();
  try {
    const res = await app.inject({
      method: "POST",
      url: "/wrong-secret",
      headers: { "content-type": "application/json" },
      payload: makeB2CResultPayload(),
    });
    assert.equal(res.statusCode, 401, "wrong token must return 401");
    assert.equal(res.json<{ code: string }>().code, "INVALID_SIGNATURE");
    assert.equal(calls(), 0, "rejected callback must not reach the service");
  } finally {
    await app.close();
  }
});

test("B2C-TOK-3 — empty token segment → 401, service not called", async () => {
  const { app, calls } = await buildApp();
  try {
    const res = await app.inject({
      method: "POST",
      url: "/",
      headers: { "content-type": "application/json" },
      payload: makeB2CResultPayload(),
    });
    assert.equal(res.statusCode, 401, "empty token segment → constant-time compare fails → 401");
    assert.equal(calls(), 0, "missing-token callback must not reach the service");
  } finally {
    await app.close();
  }
});
