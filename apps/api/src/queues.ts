import { Queue } from "bullmq";
import { config } from "./config.js";

/** Shared by the producers and the single consumer (workers/platform.worker.ts). */
export const PLATFORM_QUEUE_NAME = "platform";

export function getRedisConnection(url: string) {
  const parsed = new URL(url);

  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    tls: parsed.protocol === "rediss:" ? {} : undefined
  };
}

export const redisConnection = config.redisUrl ? getRedisConnection(config.redisUrl) : null;

// Skip Queue instantiation in the test environment: BullMQ's internal ioredis
// connections fire unhandled promise rejections during teardown that the Node.js
// test runner misattributes to whichever test file happens to be active. Tests
// inject their own queue/null dependency via constructor DI, so the global
// instance is not needed in that context.
export const platformQueue =
  redisConnection && process.env.NODE_ENV !== "test"
    ? new Queue(PLATFORM_QUEUE_NAME, { connection: redisConnection })
    : null;

// Required in production: BullMQ Queue surfaces internal ioredis connection
// errors as 'error' events. Without a listener they become unhandled exceptions.
if (platformQueue) {
  platformQueue.on('error', (err: Error) =>
    console.error('[bullmq:platform] error:', err.message)
  );
}

