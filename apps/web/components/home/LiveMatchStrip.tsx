"use client";

import { useState } from "react";
import MatchTable from "@/components/sports/MatchTable";
import type { MatchData } from "@/components/sports/MatchTable";
import { useMultiSportOdds } from "@/hooks/use-odds";
import type { OddsMatch } from "@repo/shared";
import { getOddsSportTitle } from "@repo/shared";

/** Sports to show on the homepage — World Cup first */
const HOMEPAGE_SPORTS = [
  "soccer_fifa_world_cup",
  "basketball_nba",
  "cricket_international_t20",
];

/** Convert OddsMatch → MatchData (what MatchTable expects) */
function toMatchData(match: OddsMatch): MatchData {
  return {
    id: match.id,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    league: getOddsSportTitle(match.sportKey),
    startsAt: match.commenceTime,
    isLive: match.isLive,
    score:
      match.homeScore && match.awayScore
        ? `${match.homeScore} - ${match.awayScore}`
        : undefined,
    odds: {
      home: match.odds.home,
      homeSelectionId: match.odds.homeSelectionId,
      draw: match.odds.draw ?? "—",
      drawSelectionId: match.odds.drawSelectionId,
      away: match.odds.away,
      awaySelectionId: match.odds.awaySelectionId,
    },
    markets: match.bookmakerCount,
  };
}

export default function LiveMatchStrip() {
  const { matches: apiMatches, isLoading, error, refetch, requestsRemaining } =
    useMultiSportOdds(HOMEPAGE_SPORTS);

  const displayMatches: MatchData[] = apiMatches.slice(0, 8).map(toMatchData);

  return (
    <div className="relative">
      <MatchTable
        title="Top Matches"
        viewAllHref="/sports"
        viewAllLabel="All sports"
        matches={displayMatches}
      />

      {/* Loading skeleton overlay */}
      {isLoading && apiMatches.length === 0 && (
        <div className="absolute inset-0 bg-[#0C0E14]/80 rounded-xl flex items-center justify-center">
          <div className="flex items-center gap-2 text-text-muted text-sm">
            <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            Loading live odds…
          </div>
        </div>
      )}

      {/* Refresh button + quota indicator */}
      {!isLoading && apiMatches.length > 0 && (
        <div className="flex items-center justify-between mt-3 px-1">
          <button
            onClick={refetch}
            className="text-[11px] text-text-muted hover:text-primary transition-colors flex items-center gap-1"
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh odds
          </button>
          <span className="text-[10px] text-text-disabled font-mono">
            {requestsRemaining} API credits left
          </span>
        </div>
      )}

      {/* Error state */}
      {error && apiMatches.length === 0 && !isLoading && (
        <p className="text-[11px] text-text-disabled text-center mt-2">
          Live odds unavailable — try refreshing
        </p>
      )}
    </div>
  );
}
