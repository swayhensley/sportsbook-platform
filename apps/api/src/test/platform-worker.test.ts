/**
 * Platform worker — one consumer for the shared "platform" queue (real Redis).
 *
 * Regression: five workers used to share the queue. A worker that received another
 * worker's job returned early, BullMQ marked it completed, and winning bets were
 * never paid (2 of 20 in a manual run).
 *
 *   PW-1 every SETTLE_BET job is processed exactly once in a mixed queue
 *   PW-2 a job nobody handles FAILS instead of being marked completed
 *   PW-3 a failing job reaches its own handler's onFailed
 *   PW-4 two handlers for one job name are refused
 *   PW-5 no other file creates a worker (the mistake that caused the bug)
 *   PW-6 every job name the API enqueues has a handler
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { Queue, type Job } from "bullmq";
import { redisConnection } from "../queues.js";
import {
  createPlatformWorker,
  mergeJobHandlers,
  NOTIFICATION_ONLY_HANDLERS,
  type JobHandlers,
} from "../workers/platform.worker.js";
import { settlementHandlers } from "../workers/settlement.worker.js";
import { settleBetHandlers } from "../workers/settle-bet.worker.js";
import { webhookRetryHandlers } from "../workers/webhook-retry.worker.js";
import { platformBonusHandlers } from "../workers/platform-bonus.worker.js";

const SRC = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function startQueue(t: TestContext, handlers: JobHandlers) {
  assert.ok(redisConnection, "REDIS_URL must be set for this test");
  const queueName = `platform-test-${process.pid}-${Math.random().toString(36).slice(2)}`;
  const queue = new Queue(queueName, { connection: redisConnection });
  const worker = createPlatformWorker(handlers, { queueName });
  assert.ok(worker);
  t.after(async () => {
    await worker.close();
    await queue.obliterate({ force: true });
    await queue.close();
  });
  return queue;
}

async function untilDone(jobs: Job[]): Promise<string[]> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const states = await Promise.all(jobs.map((job) => job.getState()));
    if (states.every((s) => s === "completed" || s === "failed")) return states;
    assert.ok(Date.now() < deadline, `jobs did not finish: ${states.join(", ")}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

test("PW-1: every SETTLE_BET job runs exactly once in a mixed queue", async (t) => {
  const settled: string[] = [];
  const service = {
    settleBet: async (betId: string) => {
      settled.push(betId);
      return { betSlipId: betId, userId: "u", outcome: "WON" as const };
    },
  };
  const queue = startQueue(
    t,
    mergeJobHandlers(settleBetHandlers(service as never, {} as never), NOTIFICATION_ONLY_HANDLERS)
  );

  const ids = Array.from({ length: 30 }, (_, i) => `bet-${i}`);
  const jobs = await queue.addBulk(
    ids.flatMap((betId) => [
      { name: "SETTLE_BET", data: { betId } },
      { name: "BET_CREATED", data: { betId } },
    ])
  );

  assert.ok((await untilDone(jobs)).every((s) => s === "completed"));
  assert.deepEqual(settled.sort(), ids.sort());
});

test("PW-2: a job with no handler fails, without retries", async (t) => {
  const queue = startQueue(t, {});
  const job = await queue.add("NOBODY_HANDLES_THIS", {}, { attempts: 3 });
  assert.deepEqual(await untilDone([job]), ["failed"]);
  const failed = await queue.getJob(job.id!);
  assert.match(failed!.failedReason, /No handler registered for job "NOBODY_HANDLES_THIS"/);
  assert.equal(failed!.attemptsMade, 1);
});

test("PW-3: a failing job reaches its own handler's onFailed", async (t) => {
  const failures: string[] = [];
  const onFailed = (label: string) => async (_job: unknown, err: Error) => {
    failures.push(`${label}: ${err.message}`);
  };
  const queue = startQueue(t, {
    A: { process: async () => { throw new Error("boom"); }, onFailed: onFailed("A") },
    B: { process: async () => {}, onFailed: onFailed("B") },
  });
  await untilDone([await queue.add("A", {}), await queue.add("B", {})]);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(failures, ["A: boom"]);
});

test("PW-4: two handlers for one job name are refused", () => {
  const handler = { process: async () => {} };
  assert.throws(() => mergeJobHandlers({ X: handler }, { X: handler }), /Two handlers/);
});

const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts") && !file.startsWith("test"))
  .map((file) => ({ file, text: readFileSync(join(SRC, file), "utf8") }));

test("PW-5: only platform.worker.ts creates a BullMQ worker", () => {
  const files = sources.filter(({ text }) => /new Worker\(\s*[^)\s]/.test(text.replace(/^\s*\*.*$/gm, ""))).map(({ file }) => file);
  assert.deepEqual(files, [join("workers", "platform.worker.ts")]);
});

test("PW-6: every job name the API enqueues has a handler", () => {
  const handlers = mergeJobHandlers(
    settlementHandlers(),
    settleBetHandlers(),
    webhookRetryHandlers(),
    platformBonusHandlers(),
    NOTIFICATION_ONLY_HANDLERS
  );
  const names = sources.flatMap(({ text }) =>
    [...text.matchAll(/ueue\??\s*\.add\(\s*"([A-Z0-9_]+)"/g)].map((match) => match[1]!)
  );
  assert.ok(names.includes("SETTLE_BET"), "the scan must find the known job names");
  assert.deepEqual(names.filter((name) => !(name in handlers)), []);
});
