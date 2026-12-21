/* ─────────────────────────────────────────────
   Sportsbook Platform — Match-Markets Domain Model

   ADR-0002. The market taxonomy is the spine: the bet engine and UI read
   MarketType only — never raw provider keys. Provider keys map INTO this via
   MARKET_TYPE_MAP at ingest.

   The string values here are kept identical to the Prisma `MarketType` enum
   (@repo/db) so the two unions are structurally interchangeable.
   ───────────────────────────────────────────── */

import type { ProviderEvent, ProviderMarket } from "./odds-provider.js";

// ── Taxonomy ─────────────────────────────────────────────────────────────────

/** Closed, sport-agnostic market taxonomy (mirrors the Prisma MarketType enum). */
export type MarketType =
  | "ONE_X_TWO"           // h2h / h2h_3_way  (1 / X / 2)
  | "DOUBLE_CHANCE"       // 1X / 12 / X2
  | "DRAW_NO_BET"         // draw_no_bet
  | "OVER_UNDER"          // totals + alternate_totals (line-bearing)
  | "TEAM_TOTAL"          // team_totals + alternate_team_totals (line + side)
  | "BTTS"                // both teams to score (Yes / No)
  | "ASIAN_HANDICAP"      // spreads/alternate_spreads, fractional line
  | "EUROPEAN_HANDICAP"   // spreads/alternate_spreads, whole line (3-way)
  | "CORRECT_SCORE"       // reserved — provider-unmapped on the-odds-api soccer
  | "HALF_TIME_FULL_TIME" // reserved
  | "PLAYER_PROP"         // player_* (SPECIALS tier, on-demand)
  | "OUTRIGHT";           // futures / has_outrights sports

/** Normalised, name-independent selection role tokens (ADR-0002 §3). */
export type SelectionRole =
  | "home" | "draw" | "away"
  | "home_or_draw" | "home_or_away" | "draw_or_away"
  | "over" | "under"
  | "home_over" | "home_under" | "away_over" | "away_under"
  | "yes" | "no"
  | `cs_${number}_${number}`; // correct-score, e.g. cs_2_1

/**
 * Maps a raw the-odds-api market key to a MarketType. Unmapped keys are dropped
 * explicitly at ingest (never silently mislabelled). For spreads, Asian vs
 * European is resolved from whether the line is fractional, so spreads is NOT in
 * this table — see resolveHandicapType in the ingest layer.
 */
export const MARKET_TYPE_MAP: Readonly<Record<string, MarketType>> = {
  h2h: "ONE_X_TWO",
  h2h_3_way: "ONE_X_TWO",
  double_chance: "DOUBLE_CHANCE",
  draw_no_bet: "DRAW_NO_BET",
  totals: "OVER_UNDER",
  alternate_totals: "OVER_UNDER",
  team_totals: "TEAM_TOTAL",
  alternate_team_totals: "TEAM_TOTAL",
  btts: "BTTS",
};

/**
 * The market types that are gradeable today and therefore allowed to be OPEN
 * (bettable). A type NOT in this set can never be OPEN — ingest forces it
 * SUSPENDED (ADR-0002 / B3a). Grows as graders land: B3a = {1X2, DC, O/U, BTTS}.
 * Handicaps are deliberately OUT until their grader ships.
 */
export const SETTLEABLE_MARKET_TYPES: ReadonlySet<MarketType> = new Set<MarketType>([
  "ONE_X_TWO",
  "DOUBLE_CHANCE",
  "OVER_UNDER",
  "BTTS",
]);

/** True when a market type is gradeable and may be OPEN/bettable. */
export function isSettleableMarketType(type: MarketType | null | undefined): boolean {
  return type != null && SETTLEABLE_MARKET_TYPES.has(type);
}

/** True when a market type groups its selections under a numeric line. */
export function marketTypeHasLine(type: MarketType): boolean {
  return (
    type === "OVER_UNDER" ||
    type === "TEAM_TOTAL" ||
    type === "ASIAN_HANDICAP" ||
    type === "EUROPEAN_HANDICAP"
  );
}

// ── View types (catalog enrichment; served read-only by B4) ───────────────────

/** A single line/handicap value carried by a Market (null for lineless markets). */
export type MarketLine = number | null;

/** One selection on the match-detail board. */
export interface MatchSelectionView {
  selectionId: string;
  /** Normalised role token (provider-/language-independent). */
  role: SelectionRole;
  /** Human-facing label, e.g. "Over 2.5", "Londrina or Draw". */
  name: string;
  /** Compiled (margined) decimal odds, 2dp string. null when suspended. */
  odds: string | null;
  suspended: boolean;
}

/** One market on the match-detail board. */
export interface MatchMarketView {
  marketId: string;
  type: MarketType;
  /** Display name, e.g. "Over / Under", "Asian Handicap". */
  name: string;
  /** Line/handicap value; null for ONE_X_TWO, BTTS, DOUBLE_CHANCE, DRAW_NO_BET. */
  line: MarketLine;
  suspended: boolean;
  selections: MatchSelectionView[];
}

/** Full market board for the match-detail page (markets grouped by type). */
export interface MatchMarketsView {
  eventId: string;
  homeTeam: string | null;
  awayTeam: string | null;
  startsAt: string;
  markets: MatchMarketView[];
}

// ── OddsProvider additions (rich, per-event — implemented by B4) ──────────────

/** All rich markets for a single event from the provider's event endpoint. */
export interface ProviderEventMarkets {
  eventId: string;
  sportKey: string;
  markets: ProviderMarket[];
}

/**
 * Superset of OddsProvider. getEvents (featured list — used by ingest now) stays;
 * getEventMarkets is the on-demand, per-event additional-markets fetch
 * (quota-expensive — see ADR §quota). Providers that cannot supply rich markets
 * return an empty markets array; never throw.
 */
export interface RichOddsProvider {
  getEvents(sportKey: string): Promise<ProviderEvent[]>;
  getEventMarkets(sportKey: string, eventId: string): Promise<ProviderEventMarkets>;
}

// ── StatsProvider (H2H / form — SEPARATE from odds; ADR §5) ────────────────────

export interface MatchResultRecord {
  sportKey: string;
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  playedAt: string;
}

export interface H2hSummary {
  meetings: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  recent: MatchResultRecord[];
}

/**
 * Sourced first by bootstrap (accumulated /scores), later by an API-Football/
 * SportMonks adapter. Read-only catalog enrichment — must not touch Wagering/PAM.
 */
export interface StatsProvider {
  getHeadToHead(homeName: string, awayName: string, limit: number): Promise<H2hSummary>;
  getRecentForm(teamName: string, limit: number): Promise<MatchResultRecord[]>;
}
