import { redis } from "../redis.js";

export const DAILY_QUOTA_LIMIT = Number(process.env.ODDS_DAILY_QUOTA_LIMIT || "20000");
const WARN_AT     = Math.floor(DAILY_QUOTA_LIMIT * 0.80);
const CRITICAL_AT = Math.floor(DAILY_QUOTA_LIMIT * 0.95);

export type QuotaLevel = "NORMAL" | "THROTTLED" | "CRITICAL";

// In-memory fallback for local dev without Redis
const _memCounts: Record<string, number> = {};

function getActiveProvider(): string {
  return (process.env.ODDS_PROVIDER ?? "oddspapi").toLowerCase();
}

function todayKey(): string {
  const provider = getActiveProvider();
  return `provider:${provider}:calls:${new Date().toISOString().slice(0, 10)}`;
}

/**
 * Increment the daily request counter for the active provider and return the new total.
 * Call this exactly once per HTTP request made to the provider.
 */
export async function trackRequest(): Promise<number> {
  if (redis) {
    const key = todayKey();
    const count = await redis.incr(key);
    // Expire ~28 hours after first write to survive midnight with margin
    if (count === 1) await redis.expire(key, 28 * 3_600);
    return count;
  }
  const provider = getActiveProvider();
  _memCounts[provider] = (_memCounts[provider] || 0) + 1;
  return _memCounts[provider];
}

/** Read the current daily total for the active provider without incrementing. */
export async function getDailyCount(): Promise<number> {
  if (redis) {
    const val = await redis.get(todayKey());
    return val ? parseInt(val, 10) : 0;
  }
  const provider = getActiveProvider();
  return _memCounts[provider] || 0;
}

/** NORMAL (<80%), THROTTLED (80–95%), or CRITICAL (>95% of daily limit). */
export async function getQuotaLevel(): Promise<QuotaLevel> {
  const count = await getDailyCount();
  if (count >= CRITICAL_AT) return "CRITICAL";
  if (count >= WARN_AT)     return "THROTTLED";
  return "NORMAL";
}
