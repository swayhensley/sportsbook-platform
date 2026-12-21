/* ─────────────────────────────────────────────
   Sportsbook Platform — The Odds API Types
   
   Types for the odds feed integration. These mirror
   The Odds API v4 response shapes, plus our internal
   normalized types used by the frontend.
   ───────────────────────────────────────────── */

// ── Raw API response shapes ──

/** A sport/league from GET /v4/sports */
export type OddsApiSport = {
  key: string;
  group: string;
  title: string;
  description: string;
  active: boolean;
  has_outrights: boolean;
};

/** A single outcome within a market */
export type OddsApiOutcome = {
  name: string;
  price: number;
  point?: number;
};

/** A single market (h2h, spreads, totals) */
export type OddsApiMarket = {
  key: string;
  last_update: string;
  outcomes: OddsApiOutcome[];
};

/** A bookmaker with its markets */
export type OddsApiBookmaker = {
  key: string;
  title: string;
  last_update: string;
  markets: OddsApiMarket[];
};

/** An event from GET /v4/sports/{sport}/odds */
export type OddsApiEvent = {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: OddsApiBookmaker[];
};

/** A score entry from GET /v4/sports/{sport}/scores */
export type OddsApiScore = {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  completed: boolean;
  home_team: string;
  away_team: string;
  scores: { name: string; score: string }[] | null;
  last_update: string | null;
};

// ── Normalized types for frontend consumption ──

/** Normalized sport for the sidebar / sport tabs */
export type OddsSport = {
  key: string;
  group: string;
  title: string;
  description: string;
  active: boolean;
};

/** Normalized match with best odds from all bookmakers */
export type OddsMatch = {
  id: string;
  sportKey: string;
  sportTitle: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  isLive: boolean;
  /** Best available H2H odds (home / draw / away) */
  odds: {
    home: string;
    homeSelectionId?: string;
    draw: string | null;
    drawSelectionId?: string;
    away: string;
    awaySelectionId?: string;
  };
  /** Number of bookmakers offering odds */
  bookmakerCount: number;
  /** Home team score (when live/completed) */
  homeScore: string | null;
  /** Away team score (when live/completed) */
  awayScore: string | null;
};

/** Response envelope for odds endpoints */
export type OddsResponse = {
  matches: OddsMatch[];
  sport: OddsSport | null;
  requestsRemaining: number;
  lastUpdated: string;
};

/** Response for sports list endpoint */
export type OddsSportsResponse = {
  sports: OddsSport[];
  requestsRemaining: number;
};
