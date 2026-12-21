/**
 * Loaded via --import before any test file (node:test, isolation=none default in Node 22).
 *
 * Registers a single root-level `after` hook that closes every long-lived handle
 * so the process exits cleanly instead of hanging on open Prisma / Redis / BullMQ
 * connections after all assertions finish.
 *
 * Teardown order matters: Queue first (flushes pending BullMQ commands and closes
 * its internal ioredis connections), then the shared Redis singleton, then Prisma.
 * Sequential — not parallel — so no command races a closing connection.
 *
 * dotenv/config must be first: teardown imports redis.ts→config.ts which calls
 * requireEnv() at module evaluation time. Loading dotenv here ensures env vars
 * are available before config.ts initialises in every test subprocess.
 */
import "dotenv/config";
import { after } from "node:test";
import { prisma } from "@repo/db";
import { redis } from "../redis.js";
import { platformQueue } from "../queues.js";

after(async () => {
  if (platformQueue) {
    await platformQueue.close().catch((err: Error) =>
      console.error('[teardown] platformQueue.close():', err.message)
    );
  }
  if (redis && redis.status !== "wait" && redis.status !== "end") {
    await redis.quit().catch((err: Error) =>
      console.error('[teardown] redis.quit():', err.message)
    );
  }
  await prisma.$disconnect().catch((err: Error) =>
    console.error('[teardown] prisma.$disconnect():', err.message)
  );
});
