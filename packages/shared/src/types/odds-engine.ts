/* ─────────────────────────────────────────────
   Sportsbook Platform — Odds Engine Types
   
   Types for the odds compilation pipeline.
   Bounded context: Odds Engine
   Owns: OddsSnapshot, MarketOdds (Redis)
   ───────────────────────────────────────────── */

// ── Margin Configuration ──

/** Event tier determines the margin applied */
export type EventTier =
  | "TIER_1"    // World Cup, EPL, UCL — competitive margin
  | "TIER_2"    // La Liga, Bundesliga — standard
  | "TIER_3"    // Lower leagues, friendlies — wider margin
  | "LIVE"      // In-play — highest margin
  | "SPECIALS"; // Props, outrights — widest margin

/** Margin configuration per tier */
export type MarginConfig = {
  tier: EventTier;
  /** Overround as a multiplier, e.g. 1.08 = 108% */
  overround: number;
  /** Human-readable label */
  label: string;
};

/** Full margin configuration table */
export type MarginConfigTable = Record<EventTier, number>;

// ── Compilation ──

/** The source of odds data for a selection */
export type OddsSource = {
  bookmaker: string;
  odds: number;
  lastUpdated: string;
};

/** Compiled odds for a single selection (e.g. "Home Win") */
export type CompiledOdds = {
  selectionId: string;
  selectionName: string;
  /** The Sportsbook Platform odds — what the punter sees */
  compiledOdds: string;
  /** True probability extracted from the sharpest source */
  trueProbability: string;
  /** Implied probability after margin is applied */
  impliedProbability: string;
  /** The margin applied (e.g. 1.08) */
  marginApplied: number;
  /** The source bookmaker used for true probability */
  sharpSource: string;
  /** Raw odds from all sources */
  sources: OddsSource[];
  /** Best available raw odds across all bookmakers */
  bestSourceOdds: string;
  /** Timestamp of compilation */
  compiledAt: string;
};

/** Compiled market — all selections for one market (e.g. "Match Winner") */
export type CompiledMarket = {
  marketId: string;
  marketName: string;
  eventId: string;
  /** Total overround of the compiled market (should match tier target) */
  overround: string;
  /** Whether this is a live market */
  isLive: boolean;
  /** Tier used for margin */
  tier: EventTier;
  selections: CompiledOdds[];
};

/** Full compilation result for an event */
export type CompiledEvent = {
  eventId: string;
  eventName: string;
  homeTeam: string | null;
  awayTeam: string | null;
  sportKey: string;
  competitionName: string | null;
  startsAt: string;
  status: string;
  markets: CompiledMarket[];
  compiledAt: string;
};

// ── Ingestion ──

/** Result of an odds ingestion run */
export type OddsIngestionResult = {
  sportKey: string;
  eventsProcessed: number;
  selectionsUpdated: number;
  snapshotsCreated: number;
  errors: string[];
  durationMs: number;
};

// ── Redis Cache Shapes ──

/** What gets stored in Redis at odds:selection:{id} */
export type CachedSelectionOdds = {
  selectionId: string;
  compiledOdds: string;
  trueProbability: string;
  marginApplied: number;
  sharpSource: string;
  bestSourceOdds: string;
  compiledAt: string;
  /** TTL in seconds */
  ttl: number;
};
