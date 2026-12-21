import type { OddsProvider, ProviderEvent, ProviderOutcome } from "@repo/shared";
import { trackRequest, getDailyCount, DAILY_QUOTA_LIMIT } from "./quota-tracker.js";

const DEFAULT_BASE_URL = "https://api.oddspapi.io/v4";
const DEFAULT_BOOKMAKER = "pinnacle";

// ── Sport key → OddsPapi config ──────────────────────────────────────────────
//
// Maps the-odds-api.com style sport keys (used throughout our codebase) to
// OddsPapi tournament IDs and the 1X2 fulltime market ID for that sport.
//
// Market ID pattern:  sportId * 10 + 3  (soccer is a special case: 101)
// Outcome IDs:        marketId (home / "1"), marketId+1 (draw / "X"), marketId+2 (away / "2")
// Pinnacle outcome IDs are mapped via bookmakerOutcomeId ("home"/"draw"/"away") —
// so we never need to track numeric outcome IDs at all.
//
// Tournament IDs verified via live OddsPapi /v4/tournaments calls 2026-06-14.
// ─────────────────────────────────────────────────────────────────────────────

interface SportConfig {
  tournamentIds: number[];
  /** OddsPapi numeric market ID for the 1X2 / Match Winner market */
  h2hMarketId: number;
  /** Display title used in ProviderEvent.sport_title */
  sportTitle: string;
}

const SPORT_KEY_MAP: Record<string, SportConfig> = {
  // ── Soccer (sportId=10, market 101) ───────────────────────────────────────
  soccer_fifa_world_cup:               { tournamentIds: [16],  h2hMarketId: 101, sportTitle: "FIFA World Cup" },
  soccer_conmebol_copa_libertadores:   { tournamentIds: [384], h2hMarketId: 101, sportTitle: "Copa Libertadores" },
  soccer_conmebol_copa_sudamericana:   { tournamentIds: [480], h2hMarketId: 101, sportTitle: "Copa Sudamericana" },
  soccer_germany_dfb_pokal:            { tournamentIds: [217], h2hMarketId: 101, sportTitle: "DFB-Pokal" },
  soccer_brazil_serie_b:               { tournamentIds: [390], h2hMarketId: 101, sportTitle: "Brazil Série B" },
  soccer_finland_veikkausliiga:        { tournamentIds: [41],  h2hMarketId: 101, sportTitle: "Veikkausliiga" },
  soccer_norway_eliteserien:           { tournamentIds: [20],  h2hMarketId: 101, sportTitle: "Eliteserien" },
  soccer_sweden_allsvenskan:           { tournamentIds: [40],  h2hMarketId: 101, sportTitle: "Allsvenskan" },
  soccer_china_superleague:            { tournamentIds: [649], h2hMarketId: 101, sportTitle: "Chinese Super League" },
  soccer_league_of_ireland:            { tournamentIds: [192], h2hMarketId: 101, sportTitle: "League of Ireland" },
  soccer_spain_segunda_division:       { tournamentIds: [544], h2hMarketId: 101, sportTitle: "La Liga 2" },
  soccer_sweden_superettan:            { tournamentIds: [46],  h2hMarketId: 101, sportTitle: "Superettan" },

  // ── Basketball (sportId=11, market 113) ───────────────────────────────────
  basketball_nba:   { tournamentIds: [132], h2hMarketId: 113, sportTitle: "NBA" },
  basketball_wnba:  { tournamentIds: [486], h2hMarketId: 113, sportTitle: "WNBA" },

  // ── American Football (sportId=14, market 143) ────────────────────────────
  americanfootball_nfl:   { tournamentIds: [31],  h2hMarketId: 143, sportTitle: "NFL" },
  americanfootball_cfl:   { tournamentIds: [790], h2hMarketId: 143, sportTitle: "CFL" },
  americanfootball_ncaaf: { tournamentIds: [850], h2hMarketId: 143, sportTitle: "NCAAF" },

  // ── Ice Hockey (sportId=15, market 153) ───────────────────────────────────
  icehockey_nhl: { tournamentIds: [234], h2hMarketId: 153, sportTitle: "NHL" },
  icehockey_ahl: { tournamentIds: [],    h2hMarketId: 153, sportTitle: "AHL" },

  // ── Combat Sports ─────────────────────────────────────────────────────────
  boxing_boxing:          { tournamentIds: [], h2hMarketId: 213, sportTitle: "Boxing" },
  mma_mixed_martial_arts: { tournamentIds: [], h2hMarketId: 203, sportTitle: "MMA" },

  // ── Rugby (sportId=26, market 263) ────────────────────────────────────────
  rugbyleague_nrl: { tournamentIds: [], h2hMarketId: 263, sportTitle: "NRL" },

  // ── Tennis (sportId=12, market 123) ───────────────────────────────────────
  tennis_wta_queens_club_champ: { tournamentIds: [], h2hMarketId: 123, sportTitle: "WTA Queen's Club" },

  // ── Cricket (sportId discovered at runtime) ───────────────────────────────
  cricket_international_t20: { tournamentIds: [], h2hMarketId: 293, sportTitle: "International T20" },
  cricket_odi:               { tournamentIds: [], h2hMarketId: 293, sportTitle: "One Day Internationals" },
  cricket_test_match:        { tournamentIds: [], h2hMarketId: 293, sportTitle: "Test Matches" },

  // ── Baseball (sportId=13, market 133) ─────────────────────────────────────
  baseball_mlb: { tournamentIds: [], h2hMarketId: 133, sportTitle: "MLB" },
  baseball_kbo: { tournamentIds: [], h2hMarketId: 133, sportTitle: "KBO" },
  baseball_npb: { tournamentIds: [], h2hMarketId: 133, sportTitle: "NPB" },

  // ── Aussie Rules (sportId TBD) ────────────────────────────────────────────
  aussierules_afl: { tournamentIds: [], h2hMarketId: 0, sportTitle: "AFL" },
};

// ── Raw OddsPapi response shapes ─────────────────────────────────────────────

interface PapiPlayer {
  active: boolean;
  price: number;
  bookmakerOutcomeId: string; // "home" | "draw" | "away"
}

interface PapiOutcome {
  players: Record<string, PapiPlayer>;
}

interface PapiMarket {
  marketActive: boolean;
  outcomes: Record<string, PapiOutcome>;
}

interface PapiBookmakerOdds {
  bookmakerIsActive: boolean;
  suspended: boolean;
  markets: Record<string, PapiMarket>;
}

interface PapiFixture {
  fixtureId: string;
  statusId: number; // 0=pre-game, 1=live, 2=finished
  hasOdds: boolean;
  startTime: string;
  participant1Name: string;
  participant2Name: string;
  tournamentName: string;
  bookmakerOdds?: Record<string, PapiBookmakerOdds>;
}

// ─────────────────────────────────────────────────────────────────────────────

export class OddsPapiProvider implements OddsProvider {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly bookmaker: string;

  constructor() {
    const key = process.env.ODDS_PAPI_API_KEY;
    if (!key) throw new Error("ODDS_PAPI_API_KEY is required for OddsPapiProvider");
    this.apiKey = key;
    this.baseUrl = process.env.ODDS_PAPI_BASE_URL ?? DEFAULT_BASE_URL;
    this.bookmaker = process.env.ODDS_PAPI_BOOKMAKER ?? DEFAULT_BOOKMAKER;
  }

  async getEvents(sportKey: string): Promise<ProviderEvent[]> {
    const dailyCount = await getDailyCount();
    if (dailyCount >= DAILY_QUOTA_LIMIT) {
      throw new Error(`Daily quota limit of ${DAILY_QUOTA_LIMIT} requests reached`);
    }
    await trackRequest();

    const config = SPORT_KEY_MAP[sportKey];
    if (!config) {
      console.warn(`[oddspapi] Unknown sport key "${sportKey}" — skipping`);
      return [];
    }
    if (config.tournamentIds.length === 0) {
      console.warn(`[oddspapi] No tournament IDs mapped for "${sportKey}" — skipping`);
      return [];
    }
    if (config.h2hMarketId === 0) {
      console.warn(`[oddspapi] No H2H market ID mapped for "${sportKey}" — skipping`);
      return [];
    }

    const ids = config.tournamentIds.join(",");
    const url =
      `${this.baseUrl}/odds-by-tournaments` +
      `?apiKey=${this.apiKey}` +
      `&tournamentIds=${ids}` +
      `&bookmaker=${this.bookmaker}` +
      `&oddsFormat=decimal`;

    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      const text = await response.text().catch(() => "unknown");
      throw new Error(`OddsPapi responded with ${response.status}: ${text}`);
    }

    const fixtures = (await response.json()) as PapiFixture[];
    if (!Array.isArray(fixtures)) {
      throw new Error(`OddsPapi returned unexpected shape for ${sportKey}`);
    }

    const events: ProviderEvent[] = [];
    for (const fixture of fixtures) {
      // Only ingest upcoming (0) and live (1) events that have odds
      if (fixture.statusId === 2 || !fixture.hasOdds) continue;

      const bookmakerOdds = fixture.bookmakerOdds?.[this.bookmaker];
      if (!bookmakerOdds || !bookmakerOdds.bookmakerIsActive || bookmakerOdds.suspended) continue;

      const h2hMarket = bookmakerOdds.markets[String(config.h2hMarketId)];
      if (!h2hMarket || !h2hMarket.marketActive) continue;

      const outcomes = this.extractOutcomes(
        h2hMarket,
        fixture.participant1Name,
        fixture.participant2Name
      );
      if (outcomes.length === 0) continue;

      events.push({
        id: fixture.fixtureId,
        sport_key: sportKey,
        sport_title: config.sportTitle,
        commence_time: fixture.startTime,
        home_team: fixture.participant1Name,
        away_team: fixture.participant2Name,
        bookmakers: [{ key: this.bookmaker, markets: [{ key: "h2h", outcomes }] }],
      });
    }

    return events;
  }

  /**
   * Fetch events for multiple sport keys in the fewest possible HTTP requests.
   *
   * Groups sport keys by H2H market ID so all soccer leagues (market 101) become
   * ONE call carrying all 12 tournament IDs.  Fixtures are mapped back to their
   * sport key via the tournament name returned by OddsPapi.
   *
   * If a tournament name returned by the API doesn't match our SPORT_KEY_MAP
   * a warning is logged and the fixture is still ingested under the first sport
   * key in the batch — update SPORT_KEY_MAP.sportTitle to fix the label.
   */
  async getBatchedEvents(sportKeys: string[]): Promise<ProviderEvent[]> {
    // Reverse map: OddsPapi tournament name (lowercase) → our sport key
    const nameToKey: Record<string, string> = {};
    for (const [key, cfg] of Object.entries(SPORT_KEY_MAP)) {
      nameToKey[cfg.sportTitle.toLowerCase()] = key;
    }

    // Group sport keys by market ID → one HTTP request per market group
    type MarketGroup = {
      marketId: number;
      tournamentIds: number[];
      fallbackSportKey: string;
    };
    const groups = new Map<number, MarketGroup>();

    for (const sportKey of sportKeys) {
      const cfg = SPORT_KEY_MAP[sportKey];
      if (!cfg || cfg.tournamentIds.length === 0 || cfg.h2hMarketId === 0) continue;
      if (!groups.has(cfg.h2hMarketId)) {
        groups.set(cfg.h2hMarketId, {
          marketId: cfg.h2hMarketId,
          tournamentIds: [],
          fallbackSportKey: sportKey,
        });
      }
      const g = groups.get(cfg.h2hMarketId)!;
      g.tournamentIds.push(...cfg.tournamentIds);
    }

    const allEvents: ProviderEvent[] = [];

    for (const group of groups.values()) {
      const dailyCount = await getDailyCount();
      if (dailyCount >= DAILY_QUOTA_LIMIT) {
        console.warn(`[oddspapi] Daily quota limit of ${DAILY_QUOTA_LIMIT} requests reached. Skipping remaining groups.`);
        break;
      }
      await trackRequest();

      const ids = [...new Set(group.tournamentIds)].join(",");
      const url =
        `${this.baseUrl}/odds-by-tournaments` +
        `?apiKey=${this.apiKey}` +
        `&tournamentIds=${ids}` +
        `&bookmaker=${this.bookmaker}` +
        `&oddsFormat=decimal`;

      const response = await fetch(url, { headers: { Accept: "application/json" } });
      if (!response.ok) {
        const text = await response.text().catch(() => "unknown");
        throw new Error(`OddsPapi responded with ${response.status}: ${text}`);
      }

      const fixtures = (await response.json()) as PapiFixture[];
      if (!Array.isArray(fixtures)) {
        throw new Error(`OddsPapi returned unexpected shape (marketId=${group.marketId})`);
      }

      for (const fixture of fixtures) {
        if (fixture.statusId === 2 || !fixture.hasOdds) continue;

        const bookmakerOdds = fixture.bookmakerOdds?.[this.bookmaker];
        if (!bookmakerOdds || !bookmakerOdds.bookmakerIsActive || bookmakerOdds.suspended) continue;

        const h2hMarket = bookmakerOdds.markets[String(group.marketId)];
        if (!h2hMarket || !h2hMarket.marketActive) continue;

        // Resolve sport key from tournament name; fall back with a warning if unmatched
        const resolvedKey = nameToKey[fixture.tournamentName?.toLowerCase()];
        if (!resolvedKey) {
          console.warn(
            `[oddspapi] Unknown tournament "${fixture.tournamentName}" — ` +
            `tagging as ${group.fallbackSportKey}. Update SPORT_KEY_MAP.sportTitle if wrong.`
          );
        }
        const finalKey = resolvedKey ?? group.fallbackSportKey;
        const finalCfg = SPORT_KEY_MAP[finalKey];

        const outcomes = this.extractOutcomes(
          h2hMarket,
          fixture.participant1Name,
          fixture.participant2Name
        );
        if (outcomes.length === 0) continue;

        allEvents.push({
          id: fixture.fixtureId,
          sport_key: finalKey,
          sport_title: finalCfg?.sportTitle ?? fixture.tournamentName,
          commence_time: fixture.startTime,
          home_team: fixture.participant1Name,
          away_team: fixture.participant2Name,
          bookmakers: [{ key: this.bookmaker, markets: [{ key: "h2h", outcomes }] }],
        });
      }
    }

    return allEvents;
  }

  private extractOutcomes(
    market: PapiMarket,
    homeTeam: string,
    awayTeam: string
  ): ProviderOutcome[] {
    const outcomes: ProviderOutcome[] = [];

    for (const outcomeData of Object.values(market.outcomes)) {
      const player = outcomeData.players?.["0"];
      if (!player || !player.active || !player.price) continue;

      const role = player.bookmakerOutcomeId; // Pinnacle uses "home"/"draw"/"away"
      if (role === "home") outcomes.push({ name: homeTeam, price: player.price });
      else if (role === "draw") outcomes.push({ name: "Draw", price: player.price });
      else if (role === "away") outcomes.push({ name: awayTeam, price: player.price });
    }

    return outcomes;
  }
}
