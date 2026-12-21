/**
 * B-16 regression guard — Redis cold-start ordering.
 *
 * The rate-limit store runs on an ioredis client created with
 * `enableOfflineQueue: false`. If the FIRST HTTP request after boot races an
 * unconnected client, the store command throws "Stream isn't writeable" → 500
 * (the B-16 cold-start bug, masked in CI only by Playwright retries).
 *
 * The fix: the server bootstrap awaits `connectRedis()` (connect + ping) before
 * `app.listen()`. These tests prove both halves:
 *   CS-1 (NEG): an UNCONNECTED rate-limit client 500s on the first request.
 *   CS-2 (POS): after `connectRedis()`, the first request succeeds.
 *
 * Both require real Redis (CI provides REDIS_URL); they skip gracefully when
 * Redis is not reachable — same pattern as rate-limit.test.ts RL-1.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import rateLimit from "@fastify/rate-limit";
import type { Redis as RedisClient } from "ioredis";
import { connectRedis } from "../redis.js";

const redisUrl = process.env.REDIS_URL;

// A client with the exact options the production singleton uses (redis.ts).
async function makeClient(): Promise<RedisClient> {
  const { Redis } = await import("ioredis");
  return new Redis(redisUrl as string, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    lazyConnect: true,
    connectTimeout: 3000,
  });
}

// Build an app wired exactly like index.ts: @fastify/rate-limit backed by the
// given client, with one rate-limited route to exercise the store.
async function buildApp(client: RedisClient): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(rateLimit, {
    global: false,
    redis: client,
    keyGenerator: (req) => req.ip,
  });
  app.setErrorHandler((error: FastifyError, _req, reply) => {
    const statusCode = error.statusCode ?? 500;
    return reply.status(statusCode).send({ success: false, error: error.message });
  });
  app.get("/ping", { config: { rateLimit: { max: 5, timeWindow: 1000 } } }, async () => ({ ok: true }));
  await app.ready();
  return app;
}

// CS-1 — reproduces the cold-start race the fix removes.
test("CS-1: first request on an UNCONNECTED rate-limit client 500s (cold-start race)", async () => {
  if (!redisUrl) {
    console.log("# CS-1 skipped: REDIS_URL not set");
    return;
  }
  // Confirm Redis is reachable first, so we never assert on an env without it.
  const probe = await makeClient();
  try {
    await connectRedis(probe);
  } catch {
    probe.disconnect();
    console.log("# CS-1 skipped: Redis not reachable");
    return;
  } finally {
    probe.disconnect();
  }

  // Deliberately NOT connected — mirrors a request arriving before bootstrap connect.
  const client = await makeClient();
  client.on("error", () => void 0); // swallow background connect noise
  const app = await buildApp(client);
  try {
    const res = await app.inject({ method: "GET", url: "/ping", remoteAddress: "10.16.0.1" });
    assert.equal(res.statusCode, 500, `unconnected client must 500, got ${res.statusCode}`);
    assert.match(
      res.json<{ error: string }>().error,
      /Stream isn't writeable/,
      "must be the offline-queue error this fix removes"
    );
  } finally {
    await app.close();
    client.disconnect(); // synchronous teardown — cancels any pending reconnect timer
  }
});

// CS-2 — the fix: connect + ping before serving makes the FIRST request succeed.
test("CS-2: first request after connectRedis() succeeds (no cold-start 500)", async () => {
  if (!redisUrl) {
    console.log("# CS-2 skipped: REDIS_URL not set");
    return;
  }
  const client = await makeClient();
  try {
    await connectRedis(client); // mirrors the bootstrap: connect + ping before listen
  } catch {
    client.disconnect();
    console.log("# CS-2 skipped: could not connect to Redis");
    return;
  }

  const app = await buildApp(client);
  try {
    const res = await app.inject({ method: "GET", url: "/ping", remoteAddress: "10.16.0.2" });
    assert.equal(res.statusCode, 200, `first request must succeed, got ${res.statusCode}: ${res.body}`);
    assert.equal(res.json<{ ok: boolean }>().ok, true);
  } finally {
    await app.close();
    client.disconnect(); // synchronous teardown — cancels any pending reconnect timer
  }
});

// CS-3 — fail-fast: connectRedis rejects when Redis is unreachable.
test("CS-3: connectRedis() rejects fast when Redis is unreachable (startup fail-fast)", async () => {
  const { Redis } = await import("ioredis");
  // Closed port → connect must reject (not hang), so the bootstrap can abort.
  const dead = new Redis("redis://127.0.0.1:6399", {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    lazyConnect: true,
    connectTimeout: 1500,
    retryStrategy: () => null, // don't retry a dead host during this assertion
  });
  try {
    await assert.rejects(connectRedis(dead), "connectRedis must reject on an unreachable host");
  } finally {
    dead.disconnect();
  }
});
