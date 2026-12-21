/* ─────────────────────────────────────────────
   Sportsbook Platform — Featured-market normalisation (ADR-0002, B2)

   Pure functions that turn a provider event's raw markets into a plan of
   Sportsbook Platform markets: one Market per (type, line), with normalised role tokens.
   No I/O — the ingest service persists the plan.

   DATA LAYER ONLY: these markets are catalog data and are NOT bet-placeable
   until grading lands in B3. Nothing here exposes them for placement.
   ───────────────────────────────────────────── */

import type {
  MarketType,
  ProviderEvent,
  ProviderOutcome,
  SelectionRole,
} from "@repo/shared";
import { MARKET_TYPE_MAP, providerMarketSchema } from "@repo/shared";

/** A planned selection (created once per market/role). */
export interface PlannedSelection {
  role: SelectionRole;
  name: string;
}

/** A planned market keyed by providerMarketId (encodes the line). */
export interface PlannedMarket {
  providerMarketId: string;
  marketType: MarketType;
  name: string;
  line: number | null;
  selections: Map<SelectionRole, PlannedSelection>;
  snapshots: { role: SelectionRole; odds: number; source: string }[];
}

/** Result of planning one event: markets to persist + any boundary errors. */
export interface MarketPlan {
  markets: Map<string, PlannedMarket>;
  errors: string[];
}

const MARKET_DISPLAY_NAME: Record<MarketType, string> = {
  ONE_X_TWO: "Match Winner (1X2)",
  DOUBLE_CHANCE: "Double Chance",
  DRAW_NO_BET: "Draw No Bet",
  OVER_UNDER: "Over/Under",
  TEAM_TOTAL: "Team Total",
  BTTS: "Both Teams To Score",
  ASIAN_HANDICAP: "Asian Handicap",
  EUROPEAN_HANDICAP: "Handicap",
  CORRECT_SCORE: "Correct Score",
  HALF_TIME_FULL_TIME: "Half Time / Full Time",
  PLAYER_PROP: "Player Prop",
  OUTRIGHT: "Outright",
};

/** Format a signed line for display, e.g. -1, +1.5, 2.5. */
function fmtLine(line: number): string {
  return line > 0 ? `+${line}` : `${line}`;
}

interface OutcomeMapping {
  providerMarketId: string;
  marketType: MarketType;
  marketName: string;
  line: number | null;
  role: SelectionRole;
  selectionName: string;
}

function mapH2h(o: ProviderOutcome, home: string, away: string): OutcomeMapping | null {
  const lower = o.name.toLowerCase();
  let role: SelectionRole | null = null;
  let name = o.name;
  if (lower === "draw") { role = "draw"; name = "Draw"; }
  else if (o.name === home) { role = "home"; }
  else if (o.name === away) { role = "away"; }
  if (!role) return null;
  return { providerMarketId: "h2h", marketType: "ONE_X_TWO", marketName: MARKET_DISPLAY_NAME.ONE_X_TWO, line: null, role, selectionName: name };
}

function mapTotals(o: ProviderOutcome): OutcomeMapping | null {
  if (o.point === undefined) return null;
  const lower = o.name.toLowerCase();
  const role: SelectionRole | null = lower === "over" ? "over" : lower === "under" ? "under" : null;
  if (!role) return null;
  return {
    providerMarketId: `totals:${o.point}`,
    marketType: "OVER_UNDER",
    marketName: MARKET_DISPLAY_NAME.OVER_UNDER,
    line: o.point,
    role,
    selectionName: `${role === "over" ? "Over" : "Under"} ${o.point}`,
  };
}

function mapBtts(o: ProviderOutcome): OutcomeMapping | null {
  const lower = o.name.toLowerCase();
  const role: SelectionRole | null = lower === "yes" ? "yes" : lower === "no" ? "no" : null;
  if (!role) return null;
  return { providerMarketId: "btts", marketType: "BTTS", marketName: MARKET_DISPLAY_NAME.BTTS, line: null, role, selectionName: role === "yes" ? "Yes" : "No" };
}

function mapDoubleChance(o: ProviderOutcome, home: string, away: string): OutcomeMapping | null {
  const lower = o.name.toLowerCase();
  const hasHome = lower.includes(home.toLowerCase());
  const hasAway = lower.includes(away.toLowerCase());
  const hasDraw = lower.includes("draw");
  let role: SelectionRole | null = null;
  if (hasHome && hasDraw) role = "home_or_draw";
  else if (hasAway && hasDraw) role = "draw_or_away";
  else if (hasHome && hasAway) role = "home_or_away";
  if (!role) return null;
  return { providerMarketId: "double_chance", marketType: "DOUBLE_CHANCE", marketName: MARKET_DISPLAY_NAME.DOUBLE_CHANCE, line: null, role, selectionName: o.name };
}

function mapDrawNoBet(o: ProviderOutcome, home: string, away: string): OutcomeMapping | null {
  const role: SelectionRole | null = o.name === home ? "home" : o.name === away ? "away" : null;
  if (!role) return null;
  return { providerMarketId: "draw_no_bet", marketType: "DRAW_NO_BET", marketName: MARKET_DISPLAY_NAME.DRAW_NO_BET, line: null, role, selectionName: o.name };
}

function mapSpread(o: ProviderOutcome, home: string, away: string): OutcomeMapping | null {
  if (o.point === undefined) return null;
  // Group home & away under the HOME line: away's line is the negative.
  let role: SelectionRole | null = null;
  let homeLine: number | null = null;
  if (o.name === home) { role = "home"; homeLine = o.point; }
  else if (o.name === away) { role = "away"; homeLine = -o.point; }
  if (!role || homeLine === null) return null;
  const marketType: MarketType = Number.isInteger(homeLine) ? "EUROPEAN_HANDICAP" : "ASIAN_HANDICAP";
  return {
    providerMarketId: `spreads:${homeLine}`,
    marketType,
    marketName: MARKET_DISPLAY_NAME[marketType],
    line: homeLine,
    role,
    selectionName: `${o.name} ${fmtLine(o.point)}`,
  };
}

/** Map a single raw outcome to its (market, line, role); null if unsupported. */
function mapOutcome(marketKey: string, o: ProviderOutcome, home: string, away: string): OutcomeMapping | null {
  if (marketKey === "spreads" || marketKey === "alternate_spreads") return mapSpread(o, home, away);
  const type = MARKET_TYPE_MAP[marketKey];
  if (!type) return null; // unmapped key (h2h_lay, props, …) — dropped explicitly
  switch (type) {
    case "ONE_X_TWO": return mapH2h(o, home, away);
    case "OVER_UNDER": return mapTotals(o);
    case "BTTS": return mapBtts(o);
    case "DOUBLE_CHANCE": return mapDoubleChance(o, home, away);
    case "DRAW_NO_BET": return mapDrawNoBet(o, home, away);
    default: return null; // TEAM_TOTAL etc. arrive via B4 event endpoint
  }
}

/**
 * Build the persist-plan for one provider event. Each provider market is
 * validated at the boundary (Zod) BEFORE any outcome is mapped, so malformed
 * payloads are rejected+recorded and never produce corrupt markets.
 */
export function planFeaturedMarkets(apiEvent: ProviderEvent): MarketPlan {
  const markets = new Map<string, PlannedMarket>();
  const errors: string[] = [];
  const home = apiEvent.home_team;
  const away = apiEvent.away_team;

  for (const bookmaker of apiEvent.bookmakers) {
    for (const rawMarket of bookmaker.markets) {
      const parsed = providerMarketSchema.safeParse(rawMarket);
      if (!parsed.success) {
        errors.push(`event ${apiEvent.id} market "${rawMarket?.key ?? "?"}": ${parsed.error.issues[0]?.message ?? "invalid"}`);
        continue;
      }
      for (const outcome of parsed.data.outcomes) {
        const m = mapOutcome(parsed.data.key, outcome, home, away);
        if (!m) continue;
        let planned = markets.get(m.providerMarketId);
        if (!planned) {
          planned = {
            providerMarketId: m.providerMarketId,
            marketType: m.marketType,
            name: m.marketName,
            line: m.line,
            selections: new Map(),
            snapshots: [],
          };
          markets.set(m.providerMarketId, planned);
        }
        if (!planned.selections.has(m.role)) {
          planned.selections.set(m.role, { role: m.role, name: m.selectionName });
        }
        planned.snapshots.push({ role: m.role, odds: outcome.price, source: bookmaker.key });
      }
    }
  }

  return { markets, errors };
}
