import type { CompiledMarket, MarketType } from "@repo/shared";
import { isSettleableMarketType } from "@repo/shared";

/**
 * Map a compiled market ID or name to the standard MarketType taxonomy.
 * Handles partial objects since some legacy code/tests pass only marketName.
 */
export function getMarketType(market: { marketId?: string; marketName: string }): MarketType | null {
  const id = (market.marketId || "").toLowerCase();
  const name = market.marketName.toLowerCase();

  if (id.startsWith("h2h") || name.includes("match winner") || name.includes("1x2")) {
    return "ONE_X_TWO";
  }
  if (id.startsWith("double_chance") || name.includes("double chance")) {
    return "DOUBLE_CHANCE";
  }
  if (id.startsWith("draw_no_bet") || name.includes("draw no bet")) {
    return "DRAW_NO_BET";
  }
  if (id.startsWith("totals") || name.includes("over / under") || name.includes("over/under") || name.includes("over /under") || name.includes("over/ under")) {
    return "OVER_UNDER";
  }
  if (id.startsWith("team_totals") || name.includes("team total")) {
    return "TEAM_TOTAL";
  }
  if (id.startsWith("btts") || name.includes("both teams to score") || name.includes("btts")) {
    return "BTTS";
  }
  if (id.startsWith("spreads") || name.includes("handicap")) {
    return name.includes("asian") ? "ASIAN_HANDICAP" : "EUROPEAN_HANDICAP";
  }
  return null;
}

/**
 * Frontend mirror of the backend bettable/settleable market rule.
 * 결정 여부는 @repo/shared 의 `isSettleableMarketType` allowlist 를 읽어서 처리합니다.
 */
export function isGradedMarket(market: { marketId?: string; marketName: string }): boolean {
  const type = getMarketType(market);
  return isSettleableMarketType(type);
}
