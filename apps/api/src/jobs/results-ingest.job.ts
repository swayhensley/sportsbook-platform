/* ─────────────────────────────────────────────
   Sportsbook Platform — Results Ingest Background Job

   Periodically queries TheOddsApi /scores for finished matches, then calls
   ResultsIngestService to grade and settle any matching OPEN bet legs.

   Concurrency shield: uses a Redis SET NX (or in-memory boolean fallback)
   mutex lock so that if a settlement batch takes longer than the interval,
   the next tick is skipped rather than running concurrently.
   ───────────────────────────────────────────── */

import { redis } from "../redis.js";
import { TheOddsApiProvider } from "../lib/theoddsapi.provider.js";
import { ResultsIngestService } from "../services/results-ingest.service.js";
import { SettlementService } from "../services/settlement.service.js";
import { prisma } from "@repo/db";

const LOCK_KEY = "lock:results-ingest";
const LOCK_TTL_MS = 10 * 60 * 1_000; // 10 minutes — maximum expected batch time

// In-memory fallback when Redis is unavailable
let _inMemoryLock = false;

/**
 * Try to acquire the distributed mutex lock.
 * Returns true if the lock was acquired, false if already held.
 */
async function acquireLock(): Promise<boolean> {
  if (redis) {
    try {
      // ioredis: set(key, value, expiryMode, time, setMode)
      // Returns "OK" if the key was set, null if it already existed
      const result = await redis.set(LOCK_KEY, "1", "PX", LOCK_TTL_MS, "NX");
      return result === "OK";
    } catch {
      // Redis unavailable — fall back to in-memory flag
    }
  }
  if (_inMemoryLock) return false;
  _inMemoryLock = true;
  return true;
}

/**
 * Release the distributed mutex lock.
 */
async function releaseLock(): Promise<void> {
  if (redis) {
    try {
      await redis.del(LOCK_KEY);
    } catch {
      // ignore Redis errors on release
    }
  }
  _inMemoryLock = false;
}

/**
 * Run one settlement cycle:
 * 1. Find all sport keys that have at least one OPEN bet leg in the database.
 * 2. For each sport key, fetch scores from TheOddsApi and settle matched events.
 */
async function runSettlementCycle(): Promise<void> {
  // Find distinct Sport slugs that have at least one OPEN bet leg.
  // Join chain: BetLeg -> Selection -> Market -> SportEvent -> Sport
  const sportsWithOpenLegs = await prisma.sport.findMany({
    where: {
      events: {
        some: {
          markets: {
            some: {
              selections: {
                some: {
                  betLegs: {
                    some: {
                      status: "OPEN",
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    select: { slug: true },
  });

  if (sportsWithOpenLegs.length === 0) {
    console.log("[results-ingest] No OPEN bet legs found — skipping cycle.");
    return;
  }

  // Sport.slug maps to the TheOddsApi sport key (e.g. "soccer_fifa_world_cup")
  const sportKeys = [...new Set(sportsWithOpenLegs.map((s) => s.slug))];
  console.log(`[results-ingest] Checking scores for ${sportKeys.length} sport(s): ${sportKeys.join(", ")}`);

  const provider = new TheOddsApiProvider();
  const service = new ResultsIngestService(provider);

  for (const sportKey of sportKeys) {
    try {
      const result = await service.ingestResults(sportKey);
      console.log(
        `[results-ingest] ${sportKey}: finished=${result.finished} settled=${result.settled} unmatched=${result.unmatched}`,
        result.errors.length ? `errors=${result.errors.join("; ")}` : ""
      );
    } catch (err) {
      // Log but don't throw — other sport keys should still be processed
      console.error(`[results-ingest] Error processing ${sportKey}:`, (err as Error).message);
    }
  }
}

/**
 * Scan the database for any ACCEPTED or PENDING bet slips where all legs
 * are already graded (status != OPEN). This catches any bets that got stuck
 * due to a worker race condition or temporary worker outage.
 */
async function sweepStuckBets(): Promise<void> {
  const service = new SettlementService();

  // Find all slips that have NO open legs but are still ACCEPTED or PENDING
  const stuckSlips = await prisma.betSlip.findMany({
    where: {
      status: { in: ["ACCEPTED", "PENDING"] },
      legs: {
        none: {
          status: "OPEN",
        },
      },
    },
    select: { id: true },
  });

  if (stuckSlips.length === 0) return;

  console.log(`[results-ingest] Found ${stuckSlips.length} stuck bet slips to sweep: ${stuckSlips.map((s) => s.id).join(", ")}`);

  for (const slip of stuckSlips) {
    try {
      const result = await service.settleBet(slip.id);
      console.log(`[results-ingest] Successfully swept/settled bet ${slip.id}: outcome=${result.outcome}`);
    } catch (err) {
      console.error(`[results-ingest] Failed to sweep/settle bet ${slip.id}:`, (err as Error).message);
    }
  }
}

/**
 * Execute one tick of the results-ingest job.
 * Skips execution if a previous batch is still running (concurrency shield).
 */
export async function runResultsIngestTick(): Promise<void> {
  const acquired = await acquireLock();
  if (!acquired) {
    console.log("[results-ingest] Lock held by another process — skipping tick.");
    return;
  }
  try {
    // The sweep must run even when fetching scores fails (e.g. no ODDS_API_KEY),
    // otherwise graded bets stay unpaid for as long as any other bet is open.
    try {
      await runSettlementCycle();
    } catch (err) {
      console.error("[results-ingest] Settlement cycle failed:", (err as Error).message);
    }
    await sweepStuckBets();
  } finally {
    await releaseLock();
  }
}

/**
 * Initialise the recurring results-ingest job.
 * Runs every 30 minutes so recent results are picked up quickly.
 */
export function initResultsIngestJob(): void {
  const INTERVAL_MS = 30 * 60 * 1_000; // 30 minutes

  console.log(`[results-ingest] Starting results ingest job (every ${INTERVAL_MS / 60_000} min)`);

  // Run immediately on startup to catch any bets that should have been settled
  runResultsIngestTick().catch((err) => console.error("[results-ingest] Startup tick failed:", err));

  // Then run on the recurring schedule
  setInterval(() => {
    runResultsIngestTick().catch((err) => console.error("[results-ingest] Scheduled tick failed:", err));
  }, INTERVAL_MS);
}
