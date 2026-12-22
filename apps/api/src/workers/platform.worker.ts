import { UnrecoverableError, Worker, type ConnectionOptions } from "bullmq";
import { PLATFORM_QUEUE_NAME, redisConnection } from "../queues.js";

/**
 * The ONE consumer of the "platform" queue.
 *
 * BullMQ gives each job to whichever worker is free, whatever the job's name.
 * With several workers on one queue, a worker that receives another worker's job
 * and simply returns marks it COMPLETED without doing the work. That is how
 * SETTLE_BET jobs were lost and winning bets went unpaid.
 *
 * So there is a single worker, which looks the handler up by job name. A name
 * nobody handles FAILS loudly instead of being reported as finished.
 *
 * To add a job type: export its handler and pass it in from index.ts. Never call
 * `new Worker("platform", …)` anywhere else (platform-worker.test.ts guards this).
 */

/** The parts of a BullMQ job the handlers use, so they can be tested without one. */
export interface PlatformJob {
  id?: string;
  name: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  attemptsMade: number;
  opts: { attempts?: number };
}

export interface JobHandler {
  process(job: PlatformJob): Promise<void>;
  /** Called after every failed attempt; check attemptsMade for the final one. */
  onFailed?(job: PlatformJob, err: Error): Promise<void>;
}

export type JobHandlers = Record<string, JobHandler>;

const ignore: JobHandler = { process: async () => {} };

/** Events we publish but have no consumer for yet. Listed so ignoring them is a choice. */
export const NOTIFICATION_ONLY_HANDLERS: JobHandlers = {
  BET_CREATED: ignore,
  ADMIN_BET_NOTIFICATION: ignore,
  BET_SETTLED: ignore,
  ODDS_COMPILED: ignore,
};

/** Combine handler sets, refusing two handlers for the same job name. */
export function mergeJobHandlers(...sets: JobHandlers[]): JobHandlers {
  const merged: JobHandlers = {};
  for (const set of sets) {
    for (const [name, handler] of Object.entries(set)) {
      if (Object.hasOwn(merged, name)) {
        throw new Error(`Two handlers registered for job "${name}"`);
      }
      merged[name] = handler;
    }
  }
  return merged;
}

export interface PlatformWorkerOptions {
  connection?: ConnectionOptions | null;
  queueName?: string;
  concurrency?: number;
}

/** Returns null when Redis is not configured (development without a queue). */
export function createPlatformWorker(
  handlers: JobHandlers,
  options: PlatformWorkerOptions = {}
): Worker | null {
  const connection = options.connection !== undefined ? options.connection : redisConnection;
  if (!connection) return null;

  const worker = new Worker(
    options.queueName ?? PLATFORM_QUEUE_NAME,
    async (job) => {
      if (!Object.hasOwn(handlers, job.name)) {
        // Retrying cannot help: no handler will appear until the next deploy.
        throw new UnrecoverableError(`No handler registered for job "${job.name}"`);
      }
      await handlers[job.name]!.process(job);
    },
    // Handlers are idempotent, so different jobs may safely run side by side.
    { connection, concurrency: options.concurrency ?? 5 }
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;
    console.error(`[platform-worker] job ${job.id} (${job.name}) failed:`, err.message);
    try {
      if (Object.hasOwn(handlers, job.name)) await handlers[job.name]!.onFailed?.(job, err);
    } catch (handlerErr) {
      console.error(`[platform-worker] onFailed for ${job.name} threw:`, handlerErr);
    }
  });

  worker.on("error", (err) => {
    console.error("[platform-worker] error:", err.message);
  });

  return worker;
}
