/* ─────────────────────────────────────────────
   Sportsbook Platform — Odds Provider Interface

   All odds providers must implement OddsProvider.
   The ingest poller depends only on this interface —
   never on a concrete provider class.
   ───────────────────────────────────────────── */

/** A single outcome (team name / "Draw" / "Over" … + decimal price) */
export interface ProviderOutcome {
  name: string;
  price: number;
  /**
   * Handicap / total line carried by this outcome (the-odds-api `point`).
   * Present for line-bearing families (spreads, totals); absent for 1X2/BTTS.
   */
  point?: number;
  /** Subject for team/player markets (the-odds-api `description`). */
  description?: string;
}

/**
 * A market from the provider, keyed by its raw provider key
 * (e.g. "h2h", "totals", "spreads"). The ingest maps the key to a MarketType
 * via MARKET_TYPE_MAP — see ADR-0002.
 */
export interface ProviderMarket {
  key: string;
  outcomes: ProviderOutcome[];
}

/** One bookmaker's offering for an event */
export interface ProviderBookmaker {
  key: string;
  markets: ProviderMarket[];
}

/**
 * A normalised sports event from any provider.
 * Structurally compatible with the subset of OddsApiEvent
 * that OddsIngestService consumes.
 */
export interface ProviderEvent {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: ProviderBookmaker[];
}

/**
 * A finished match result from a provider's /scores feed, normalised.
 * Feeds MatchResult population for settlement grading (ADR-0002 §5 / B3a).
 */
export interface ProviderResult {
  id: string;
  sport_key: string;
  home_team: string;
  away_team: string;
  home_score: number;
  away_score: number;
  completed: boolean;
  commence_time: string;
}

/**
 * Every odds provider must implement this interface.
 * The ingest poller imports only this — never a concrete class.
 */
export interface OddsProvider {
  /**
   * Return upcoming + live events with H2H odds for a given sport key.
   * Sport keys follow the the-odds-api.com naming convention
   * (e.g. "soccer_fifa_world_cup", "basketball_nba").
   * Returns an empty array if the sport is not supported; never throws.
   */
  getEvents(sportKey: string): Promise<ProviderEvent[]>;
}

/**
 * Optional capability: providers that expose a results/scores feed implement
 * this so finished matches can populate MatchResult for settlement.
 */
export interface ResultsProvider {
  /** Final results for recently-completed events in a sport. Never throws. */
  getScores(sportKey: string): Promise<ProviderResult[]>;
}
