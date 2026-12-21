/* ─────────────────────────────────────────────
   Sportsbook Platform — Odds API Sport Key Mapping
   
   Maps our internal sport slugs to The Odds API
   v4 sport keys. Only includes sports we want to
   display in the sportsbook.
   ───────────────────────────────────────────── */

/**
 * Map from Odds API sport_key → display config.
 * Ordered by display priority (top = most prominent).
 */
export const ODDS_API_SPORTS = [
  // ── Soccer ──
  { apiKey: "soccer_fifa_world_cup", group: "Soccer", title: "FIFA World Cup", slug: "soccer", priority: 1 },
  { apiKey: "soccer_conmebol_copa_libertadores", group: "Soccer", title: "Copa Libertadores", slug: "soccer", priority: 2 },
  { apiKey: "soccer_conmebol_copa_sudamericana", group: "Soccer", title: "Copa Sudamericana", slug: "soccer", priority: 3 },
  { apiKey: "soccer_germany_dfb_pokal", group: "Soccer", title: "DFB-Pokal", slug: "soccer", priority: 4 },
  { apiKey: "soccer_brazil_serie_b", group: "Soccer", title: "Brazil Série B", slug: "soccer", priority: 5 },
  { apiKey: "soccer_finland_veikkausliiga", group: "Soccer", title: "Veikkausliiga", slug: "soccer", priority: 6 },
  { apiKey: "soccer_norway_eliteserien", group: "Soccer", title: "Eliteserien", slug: "soccer", priority: 7 },
  { apiKey: "soccer_sweden_allsvenskan", group: "Soccer", title: "Allsvenskan", slug: "soccer", priority: 8 },
  { apiKey: "soccer_china_superleague", group: "Soccer", title: "China Super League", slug: "soccer", priority: 9 },
  { apiKey: "soccer_league_of_ireland", group: "Soccer", title: "League of Ireland", slug: "soccer", priority: 10 },
  { apiKey: "soccer_spain_segunda_division", group: "Soccer", title: "La Liga 2", slug: "soccer", priority: 11 },
  { apiKey: "soccer_sweden_superettan", group: "Soccer", title: "Superettan", slug: "soccer", priority: 12 },

  // ── Basketball ──
  { apiKey: "basketball_nba", group: "Basketball", title: "NBA", slug: "basketball", priority: 1 },
  { apiKey: "basketball_wnba", group: "Basketball", title: "WNBA", slug: "basketball", priority: 2 },

  // ── Cricket ──
  { apiKey: "cricket_international_t20", group: "Cricket", title: "International T20", slug: "cricket", priority: 1 },
  { apiKey: "cricket_odi", group: "Cricket", title: "One Day Internationals", slug: "cricket", priority: 2 },
  { apiKey: "cricket_test_match", group: "Cricket", title: "Test Matches", slug: "cricket", priority: 3 },

  // ── Baseball ──
  { apiKey: "baseball_mlb", group: "Baseball", title: "MLB", slug: "baseball", priority: 1 },
  { apiKey: "baseball_kbo", group: "Baseball", title: "KBO", slug: "baseball", priority: 2 },
  { apiKey: "baseball_npb", group: "Baseball", title: "NPB", slug: "baseball", priority: 3 },

  // ── American Football ──
  { apiKey: "americanfootball_nfl", group: "American Football", title: "NFL", slug: "american-football", priority: 1 },
  { apiKey: "americanfootball_cfl", group: "American Football", title: "CFL", slug: "american-football", priority: 2 },
  { apiKey: "americanfootball_ncaaf", group: "American Football", title: "NCAAF", slug: "american-football", priority: 3 },

  // ── Tennis ──
  { apiKey: "tennis_wta_queens_club_champ", group: "Tennis", title: "WTA Queen's Club", slug: "tennis", priority: 1 },
  { apiKey: "tennis_atp_queens_club_champ", group: "Tennis", title: "ATP Queen's Club Championships", slug: "tennis", priority: 2 },
  { apiKey: "tennis_atp_halle_open", group: "Tennis", title: "ATP Halle Open", slug: "tennis", priority: 3 },
  { apiKey: "tennis_wta_german_open", group: "Tennis", title: "WTA German Open", slug: "tennis", priority: 4 },

  // ── Ice Hockey ──
  { apiKey: "icehockey_nhl", group: "Ice Hockey", title: "NHL", slug: "ice-hockey", priority: 1 },
  { apiKey: "icehockey_ahl", group: "Ice Hockey", title: "AHL", slug: "ice-hockey", priority: 2 },

  // ── Combat ──
  { apiKey: "boxing_boxing", group: "Boxing", title: "Boxing", slug: "boxing", priority: 1 },
  { apiKey: "mma_mixed_martial_arts", group: "MMA", title: "MMA", slug: "mma", priority: 1 },

  // ── Rugby ──
  { apiKey: "rugbyleague_nrl", group: "Rugby League", title: "NRL", slug: "rugby", priority: 1 },

  // ── Aussie Rules ──
  { apiKey: "aussierules_afl", group: "Aussie Rules", title: "AFL", slug: "aussie-rules", priority: 1 },
] as const;

export type OddsApiSportKey = (typeof ODDS_API_SPORTS)[number]["apiKey"];

/**
 * Distinct sport slugs we actually have odds coverage for, each with a display
 * label (the sport group). Derived from ODDS_API_SPORTS so the navigation can
 * never drift from real coverage — there is no second hand-maintained list.
 * Sorted alphabetically by label for stable menu ordering.
 */
export const COVERED_SPORTS: ReadonlyArray<{ slug: string; label: string }> =
  Array.from(
    ODDS_API_SPORTS.reduce((map, s) => {
      if (!map.has(s.slug)) map.set(s.slug, s.group);
      return map;
    }, new Map<string, string>())
  )
    .map(([slug, label]) => ({ slug, label }))
    .sort((a, b) => a.label.localeCompare(b.label));

/**
 * Get the display title for an API sport key.
 * Falls back to the key itself if not mapped.
 */
export function getOddsSportTitle(apiKey: string): string {
  const sport = ODDS_API_SPORTS.find((s) => s.apiKey === apiKey);
  return sport?.title ?? apiKey;
}

/**
 * Get the sport group for a sport key.
 */
export function getOddsSportGroup(apiKey: string): string {
  const sport = ODDS_API_SPORTS.find((s) => s.apiKey === apiKey);
  return sport?.group ?? "Other";
}

/**
 * Preferred bookmakers for odds selection, in priority order.
 * We pick the first available bookmaker's odds.
 */
export const PREFERRED_BOOKMAKERS = [
  "pinnacle",        // Sharpest odds
  "marathonbet",     // Wide coverage
  "sport888",        // Good EU coverage
  "williamhill",     // Legacy reliable
  "betonlineag",     // Americas
  "unibet_se",
  "betclic_fr",
  "leovegas_se",
] as const;
