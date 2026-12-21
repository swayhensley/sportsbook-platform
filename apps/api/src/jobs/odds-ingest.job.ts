import { Worker } from "bullmq";
import { platformQueue, redisConnection } from "../queues.js";
import { redis } from "../redis.js";
import { OddsIngestService } from "../services/odds/odds-ingest.service.js";
import { OddsPapiProvider } from "../lib/oddspapi.provider.js";
import { TheOddsApiProvider } from "../lib/theoddsapi.provider.js";
import {
  getDailyCount,
  getQuotaLevel,
  DAILY_QUOTA_LIMIT,
  type QuotaLevel,
} from "../lib/quota-tracker.js";
import type { OddsProvider } from "@repo/shared";
import { prisma } from "@repo/db";
import { EventStatus } from "@repo/db";

type UrgencyBucket = "LIVE" | "IMMINENT" | "TODAY" | "FUTURE" | "IDLE";

// ── MVP: poll only football.  Add other sport keys here when we expand. ────────
//
// These are the 12 soccer leagues with verified OddsPapi tournament IDs.
// ALL 12 are batched into a SINGLE HTTP call via OddsPapiProvider.getBatchedEvents().
//
const SPORT_KEYS = [
  "soccer_fifa_world_cup",
  "soccer_conmebol_copa_libertadores",
  "soccer_conmebol_copa_sudamericana",
  "soccer_germany_dfb_pokal",
  "soccer_brazil_serie_b",
  "soccer_finland_veikkausliiga",
  "soccer_norway_eliteserien",
  "soccer_sweden_allsvenskan",
  "soccer_china_superleague",
  "soccer_league_of_ireland",
  "soccer_spain_segunda_division",
  "soccer_sweden_superettan",
  "soccer_epl",
  "soccer_uefa_champs_league",
  "soccer_spain_la_liga",
  "soccer_italy_serie_a",
  "soccer_germany_bundesliga",
  "soccer_france_ligue_one",
  "basketball_nba",
  "basketball_euroleague",
  "basketball_wnba",
  "cricket_international_t20",
  "cricket_odi",
  "cricket_test_match",
  "baseball_mlb",
  "baseball_kbo",
  "baseball_npb",
  "americanfootball_nfl",
  "americanfootball_cfl",
  "americanfootball_ncaaf",
  "tennis_atp_queens_club_champ",
  "tennis_atp_halle_open",
  "tennis_wta_german_open",
  "icehockey_nhl",
  "icehockey_ahl",
  "boxing_boxing",
  "mma_mixed_martial_arts",
  "rugbyleague_nrl"
] as const;

// ── Minimum seconds between soccer batch fetches, by urgency and quota level ──
//
// Budget maths (worst case — busy football Saturday with ~4 h of live action):
//   Normal  × LIVE (120 s)  → 120 requests during live windows
//   Normal  × IMMINENT       → ~20 requests
//   Normal  × TODAY          → ~20 requests
//   Total: ~160 requests  ←  fits in 250 with ~36% headroom on a normal day.
//
// On a heavy day (8 h live): ~240 live + 40 pre-match ≈ 280 → over limit.
// The circuit breaker at THROTTLED (200/250) slows live to 5 min,
// cutting live requests by 4×.  See FLAG note in initOddsJobs().
//
const FETCH_INTERVALS: Record<QuotaLevel, Record<UrgencyBucket, number | null>> = {
  NORMAL: {
    LIVE:     120,    // 2 min
    IMMINENT: 180,    // 3 min  (starts < 2 h)
    TODAY:    900,    // 15 min (starts today, > 2 h away)
    FUTURE:   7_200,  // 2 h    (starts tomorrow or later)
    IDLE:     14_400, // 4 h    (no upcoming soccer events in DB)
  },
  THROTTLED: {        // 80 – 95 % quota used
    LIVE:     300,
    IMMINENT: 600,
    TODAY:    3_600,
    FUTURE:   14_400,
    IDLE:     28_800,
  },
  CRITICAL: {         // > 95 % quota used — only live + imminent
    LIVE:     600,
    IMMINENT: 1_800,
    TODAY:    null,   // skip — quota nearly gone
    FUTURE:   null,
    IDLE:     null,
  },
} as const;

// Redis key tracking last successful soccer batch fetch (Unix seconds).
const LAST_FETCH_KEY = "provider:oddspapi:last-fetch:soccer";

// BullMQ job name for the adaptive tick.
const TICK_JOB_NAME = "ODDS_CHECK";

// How often the tick job itself runs (the tick is cheap — it just checks and
// decides whether the actual fetch interval has elapsed).
const TICK_INTERVAL_MS = 60_000; // 1 min

// ─────────────────────────────────────────────────────────────────────────────

function buildProvider(): OddsProvider {
  const name = (process.env.ODDS_PROVIDER ?? "oddspapi").toLowerCase();
  if (name === "theoddsapi") {
    console.log("[odds] Provider: TheOddsApi");
    return new TheOddsApiProvider();
  }
  console.log("[odds] Provider: OddsPapi");
  return new OddsPapiProvider();
}

/**
 * Classify the urgency of the current football schedule by querying the DB.
 * Returns the bucket that determines the minimum fetch interval.
 */
async function getUrgencyBucket(): Promise<UrgencyBucket> {
  const soccerSlugs = [...SPORT_KEYS];

  // Any live soccer events right now?
  const liveEvent = await prisma.sportEvent.findFirst({
    where: {
      sport: { slug: { in: soccerSlugs } },
      status: EventStatus.LIVE,
    },
    select: { id: true },
  });
  if (liveEvent) return "LIVE";

  // Nearest upcoming scheduled event
  const nextEvent = await prisma.sportEvent.findFirst({
    where: {
      sport: { slug: { in: soccerSlugs } },
      status: EventStatus.SCHEDULED,
      startsAt: { gte: new Date() },
    },
    orderBy: { startsAt: "asc" },
    select: { startsAt: true },
  });

  if (!nextEvent) return "IDLE";

  const msUntil = nextEvent.startsAt.getTime() - Date.now();
  if (msUntil <= 2 * 3_600_000)  return "IMMINENT"; // < 2 h
  if (msUntil <= 24 * 3_600_000) return "TODAY";    // today
  return "FUTURE";
}

let localLastFetchSecs = 0;
let isIngesting = false;

let cachedActiveSports: Set<string> | null = null;
let lastActiveSportsFetch = 0;
const ACTIVE_SPORTS_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

async function getActiveSportsSet(): Promise<Set<string>> {
  const now = Date.now();
  if (cachedActiveSports && (now - lastActiveSportsFetch < ACTIVE_SPORTS_CACHE_TTL_MS)) {
    return cachedActiveSports;
  }

  const providerName = (process.env.ODDS_PROVIDER ?? "oddspapi").toLowerCase();
  if (providerName === "theoddsapi") {
    const apiKey = process.env.ODDS_API_KEY;
    if (!apiKey) {
      console.warn("[odds] ODDS_API_KEY is not defined. Skipping active sports check.");
      return new Set(SPORT_KEYS);
    }
    const baseUrl = process.env.ODDS_BASE_URL ?? "https://api.the-odds-api.com/v4";
    const url = `${baseUrl}/sports?apiKey=${apiKey}`;

    try {
      console.log("[odds] Fetching active sports list from The Odds API...");
      const res = await fetch(url);
      if (res.ok) {
        const sports = (await res.json()) as { key: string; active: boolean }[];
        const activeKeys = new Set(sports.filter((s) => s.active).map((s) => s.key));
        cachedActiveSports = activeKeys;
        lastActiveSportsFetch = now;
        console.log(`[odds] Loaded ${activeKeys.size} active sports from The Odds API`);
        return activeKeys;
      } else {
        console.warn(`[odds] Failed to fetch active sports list: ${res.status} ${res.statusText}`);
      }
    } catch (err: any) {
      console.warn("[odds] Error fetching active sports list:", err.message);
    }
  }

  return new Set(SPORT_KEYS);
}

/**
 * The core adaptive tick.  Called every TICK_INTERVAL_MS; decides whether to
 * actually call the provider based on urgency + remaining daily quota.
 */
async function runAdaptiveTick(ingestService: OddsIngestService): Promise<void> {
  if (isIngesting) {
    console.log("[odds] Ingestion already in progress, skipping tick.");
    return;
  }

  // 1. Check and log quota status
  const dailyCount  = await getDailyCount();
  if (dailyCount >= DAILY_QUOTA_LIMIT) {
    console.warn(`[odds] 🚨 QUOTA EXHAUSTED: ${dailyCount}/${DAILY_QUOTA_LIMIT} requests used today. Skipping fetch.`);
    return;
  }

  const quotaLevel  = await getQuotaLevel();
  const pct         = Math.round((dailyCount / DAILY_QUOTA_LIMIT) * 100);
  const providerName = (process.env.ODDS_PROVIDER ?? "oddspapi").toLowerCase();
  const providerDisplay = providerName === "theoddsapi" ? "TheOddsApi" : "OddsPapi";

  if (quotaLevel === "THROTTLED") {
    console.warn(
      `[odds] ⚠️  QUOTA WARNING: ${dailyCount}/${DAILY_QUOTA_LIMIT} (${pct}%) ${providerDisplay} requests used today. ` +
      `Slowing all poll intervals.`
    );
  } else if (quotaLevel === "CRITICAL") {
    console.warn(
      `[odds] 🚨 QUOTA CRITICAL: ${dailyCount}/${DAILY_QUOTA_LIMIT} (${pct}%) ${providerDisplay} requests used today. ` +
      `Only polling live / imminent matches.`
    );
  }

  // 2. Determine urgency from DB
  const urgency          = await getUrgencyBucket();
  const requiredInterval = FETCH_INTERVALS[quotaLevel][urgency];

  // 3. At CRITICAL quota some buckets are skipped entirely
  if (requiredInterval === null) {
    console.log(`[odds] Quota critical — skipping ${urgency} fetch.`);
    return;
  }

  // 4. Has enough time passed since the last fetch?
  const lastFetchStr     = redis ? await redis.get(LAST_FETCH_KEY) : null;
  const lastFetchSecs    = lastFetchStr ? parseInt(lastFetchStr, 10) : localLastFetchSecs;
  const secondsSinceLast = Math.floor(Date.now() / 1_000) - lastFetchSecs;

  if (secondsSinceLast < requiredInterval) {
    const remaining = requiredInterval - secondsSinceLast;
    console.log(
      `[odds] ${urgency} (${quotaLevel}): next fetch in ${remaining}s ` +
      `(${dailyCount}/${DAILY_QUOTA_LIMIT} quota used)`
    );
    return;
  }

  const activeSports = await getActiveSportsSet();
  const targetSports = SPORT_KEYS.filter((key) => activeSports.has(key));

  if (targetSports.length === 0) {
    console.log("[odds] No active sports found to fetch.");
    return;
  }

  // 5. Fetch — local tracking and state updates
  isIngesting = true;
  const nowSecs = Math.floor(Date.now() / 1_000);
  localLastFetchSecs = nowSecs;
  if (redis) {
    await redis.set(LAST_FETCH_KEY, nowSecs.toString());
  }

  console.log(
    `[odds] Fetching batch of ${targetSports.length} active sports — urgency=${urgency} (approx daily quota before fetch: ${dailyCount}/${DAILY_QUOTA_LIMIT})`
  );

  try {
    const result = await ingestService.ingestSportsBatch(targetSports);
    console.log(
      `[odds] Ingest done — ${result.eventsProcessed} events, ` +
      `${result.snapshotsCreated} snapshots, ${result.durationMs}ms`
    );
    if (result.errors.length > 0) {
      console.warn("[odds] Ingest errors:", result.errors);
    }
  } catch (err: any) {
    console.error("[odds] Batch ingest failed:", err.message);
  } finally {
    isIngesting = false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────


export async function initOddsJobs() {
  const provider         = buildProvider();
  const oddsIngestService = new OddsIngestService(provider);

  // ── FLAG: 250 requests/day is insufficient for live betting on a busy
  //   football day.  A Saturday with 8 hours of live coverage burns ~240
  //   quota slots at the 2-minute live interval — leaving almost no room
  //   for pre-match or background polling.  Recommend upgrading to the next
  //   OddsPapi tier (typically 1,000 – 5,000 req/day) before launch.
  //   Conservative requirement: ~500 req/day for a single-sport MVP.
  const providerName = (process.env.ODDS_PROVIDER ?? "oddspapi").toLowerCase();
  const providerDisplay = providerName === "theoddsapi" ? "TheOddsApi" : "OddsPapi";
  console.log(
    `[odds] ⚠️  ${providerDisplay} daily quota: ${DAILY_QUOTA_LIMIT} requests. ` +
    `Upgrade to ≥500 req/day before launch — a busy football Saturday ` +
    `can consume the entire 250-request budget in live polling alone.`
  );

  if (redisConnection) {
    const worker = new Worker(
      "platform",
      async (job) => {
        if (job.name === TICK_JOB_NAME) {
          await runAdaptiveTick(oddsIngestService);
        } else if (job.name === "ODDS_COMPILED") {
          // handled downstream; no action needed here
        }
      },
      { connection: redisConnection }
    );

    worker.on("error", (err) => {
      console.error("[odds-ingest-worker] error:", err.message);
    });

    if (platformQueue) {
      // Remove any stale ODDS_INGEST or ODDS_CHECK schedulers to avoid duplicates
      const schedulers = await platformQueue.getJobSchedulers();
      for (const job of schedulers) {
        if (job.name === "ODDS_INGEST" || job.name === TICK_JOB_NAME) {
          await platformQueue.removeJobScheduler(job.key);
        }
      }

      await platformQueue.add(
        TICK_JOB_NAME,
        {},
        {
          repeat: { every: TICK_INTERVAL_MS },
          removeOnComplete: true,
          removeOnFail: true,
        }
      );
      console.log(`[jobs] Adaptive odds tick scheduled every ${TICK_INTERVAL_MS / 1_000}s via BullMQ`);
    }
  } else {
    // Fallback for local dev without Redis
    console.log("[jobs] No Redis — using setInterval fallback (30 s tick).");

    // Delay first tick by 5 s to let the server finish starting up
    setTimeout(() => {
      runAdaptiveTick(oddsIngestService).catch(console.error);
    }, 5_000);

    setInterval(() => {
      runAdaptiveTick(oddsIngestService).catch((err: Error) => {
        console.error("[jobs] Adaptive tick failed:", err.message);
      });
    }, 30_000);
  }
}
