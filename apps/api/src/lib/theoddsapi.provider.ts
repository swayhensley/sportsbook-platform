import type { OddsProvider, ResultsProvider, ProviderEvent, ProviderBookmaker, ProviderResult } from "@repo/shared";
import type { OddsApiEvent, OddsApiBookmaker, OddsApiScore } from "@repo/shared";
import { trackRequest, getDailyCount, DAILY_QUOTA_LIMIT } from "./quota-tracker.js";

const DEFAULT_BASE_URL = "https://api.the-odds-api.com/v4";

export class TheOddsApiProvider implements OddsProvider, ResultsProvider {
  private readonly apiKeys: string[];
  private currentKeyIndex: number = 0;
  private readonly baseUrl: string;

  constructor() {
    const rawKeys = process.env.ODDS_API_KEY;
    if (!rawKeys) throw new Error("ODDS_API_KEY is required for TheOddsApiProvider");
    this.apiKeys = rawKeys.split(",").map(k => k.trim()).filter(Boolean);
    this.baseUrl = process.env.ODDS_BASE_URL ?? DEFAULT_BASE_URL;
  }

  private get apiKey(): string {
    return this.apiKeys[this.currentKeyIndex] || "";
  }

  private rotateKey() {
    if (this.apiKeys.length <= 1) return;
    this.currentKeyIndex = (this.currentKeyIndex + 1) % this.apiKeys.length;
    console.log(`[theoddsapi] Rotated to API key index ${this.currentKeyIndex} (${this.apiKey.slice(0, 5)}...)`);
  }

  // Featured markets the the-odds-api LIST endpoint (/sports/{s}/odds) supports:
  // h2h (1X2), spreads (handicaps), totals (Over/Under). Additional families
  // (BTTS, double_chance, alternates, props) are event-endpoint only and are
  // fetched on demand by B4 — NOT background-polled here (ADR-0002 quota budget).
  // regions=eu only (1 region) keeps list-poll cost low.
  private static readonly LIST_MARKETS = "h2h,spreads,totals";

  private isQuotaOrAuthError(err: Error | string | null | undefined): boolean {
    if (!err) return false;
    const msg = typeof err === "string" ? err.toLowerCase() : err.message.toLowerCase();
    return (
      msg.includes("quota") ||
      msg.includes("limit") ||
      msg.includes("usage") ||
      msg.includes("rate") ||
      msg.includes("exhausted") ||
      msg.includes("429") ||
      msg.includes("401") ||
      msg.includes("403") ||
      msg.includes("unauthorized")
    );
  }

  async getEvents(sportKey: string): Promise<ProviderEvent[]> {
    let attempts = 0;
    while (attempts < this.apiKeys.length) {
      try {
        const dailyCount = await getDailyCount();
        if (dailyCount >= DAILY_QUOTA_LIMIT) {
          throw new Error(`Daily quota limit of ${DAILY_QUOTA_LIMIT} requests reached`);
        }
        await trackRequest();

        const url =
          `${this.baseUrl}/sports/${sportKey}/odds` +
          `?apiKey=${this.apiKey}&regions=eu` +
          `&markets=${TheOddsApiProvider.LIST_MARKETS}&oddsFormat=decimal`;

        const response = await fetch(url, { headers: { Accept: "application/json" } });
        if (!response.ok) {
          const text = await response.text().catch(() => "unknown");
          
          // If key is rate limited (429), unauthorized (401/403), or quota exhausted
          if (
            response.status === 429 ||
            response.status === 401 ||
            response.status === 403 ||
            this.isQuotaOrAuthError(text)
          ) {
            console.warn(`[theoddsapi] Key ${this.apiKey.slice(0, 5)}... failed with status ${response.status}. Rotating key...`);
            this.rotateKey();
            attempts++;
            continue;
          }
          throw new Error(`TheOddsApi responded with ${response.status}: ${text}`);
        }

        const events = (await response.json()) as OddsApiEvent[];
        return events.map((e) => this.normalize(e, sportKey));
      } catch (error) {
        if (attempts < this.apiKeys.length - 1 && this.isQuotaOrAuthError(error as Error)) {
          console.warn(`[theoddsapi] Quota limit error encountered. Rotating key...`);
          this.rotateKey();
          attempts++;
          continue;
        }
        throw error;
      }
    }
    throw new Error("All TheOddsApi keys failed or exhausted");
  }

  private normalize(event: OddsApiEvent, sportKey: string): ProviderEvent {
    return {
      id: event.id,
      sport_key: sportKey,
      sport_title: event.sport_title,
      commence_time: event.commence_time,
      home_team: event.home_team,
      away_team: event.away_team,
      bookmakers: event.bookmakers.map((b: OddsApiBookmaker): ProviderBookmaker => ({
        key: b.key,
        // Keep every featured market key; the ingest maps each to a MarketType
        // and applies the line-split. `point` is carried through for line markets.
        markets: b.markets.map((m) => ({
          key: m.key,
          outcomes: m.outcomes.map((o) => ({
            name: o.name,
            price: o.price,
            ...(o.point !== undefined ? { point: o.point } : {}),
          })),
        })),
      })),
    };
  }

  /**
   * Final results for recently-completed events (the-odds-api /scores).
   * daysFrom=3 is the plan ceiling. Only fully-completed games with a parseable
   * 2-team score are returned; everything else is skipped (never throws).
   */
  async getScores(sportKey: string): Promise<ProviderResult[]> {
    let attempts = 0;
    while (attempts < this.apiKeys.length) {
      try {
        const dailyCount = await getDailyCount();
        if (dailyCount >= DAILY_QUOTA_LIMIT) {
          throw new Error(`Daily quota limit of ${DAILY_QUOTA_LIMIT} requests reached`);
        }
        await trackRequest();

        const url =
          `${this.baseUrl}/sports/${sportKey}/scores` +
          `?apiKey=${this.apiKey}&daysFrom=3`;

        const response = await fetch(url, { headers: { Accept: "application/json" } });
        if (!response.ok) {
          const text = await response.text().catch(() => "unknown");
          
          // If key is rate limited (429), unauthorized (401/403), or quota exhausted
          if (
            response.status === 429 ||
            response.status === 401 ||
            response.status === 403 ||
            this.isQuotaOrAuthError(text)
          ) {
            console.warn(`[theoddsapi] Key ${this.apiKey.slice(0, 5)}... failed with status ${response.status}. Rotating key...`);
            this.rotateKey();
            attempts++;
            continue;
          }
          throw new Error(`TheOddsApi scores responded with ${response.status}: ${text}`);
        }

        const rows = (await response.json()) as OddsApiScore[];
        if (!Array.isArray(rows)) return [];

        const results: ProviderResult[] = [];
        for (const row of rows) {
          if (!row.completed || !row.scores) continue;
          const home = row.scores.find((s) => s.name === row.home_team);
          const away = row.scores.find((s) => s.name === row.away_team);
          const homeScore = home ? Number(home.score) : NaN;
          const awayScore = away ? Number(away.score) : NaN;
          if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) continue;
          results.push({
            id: row.id,
            sport_key: sportKey,
            home_team: row.home_team,
            away_team: row.away_team,
            home_score: homeScore,
            away_score: awayScore,
            completed: true,
            commence_time: row.commence_time,
          });
        }
        return results;
      } catch (error) {
        if (attempts < this.apiKeys.length - 1 && this.isQuotaOrAuthError(error as Error)) {
          console.warn(`[theoddsapi] Quota limit error encountered in scores. Rotating key...`);
          this.rotateKey();
          attempts++;
          continue;
        }
        throw error;
      }
    }
    throw new Error("All TheOddsApi keys failed or exhausted in getScores");
  }
}
