"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import MatchTable from "@/components/sports/MatchTable";
import type { MatchData } from "@/components/sports/MatchTable";
import { useMultiSportOdds } from "@/hooks/use-odds";
import type { OddsMatch } from "@repo/shared";
import { getOddsSportTitle } from "@repo/shared";
import { cn } from "@/lib/utils";

/** All sports to check for live matches */
const LIVE_SPORTS = [
  "soccer_fifa_world_cup",
  "basketball_nba",
  "cricket_international_t20",
  "baseball_mlb",
];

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

export default function LivePage() {
  const { matches: apiMatches, isLoading, error, refetch, requestsRemaining } =
    useMultiSportOdds(LIVE_SPORTS);

  const [filter, setFilter] = useState<string>("All");

  // Only show live + very soon matches
  const liveMatches = useMemo(() => {
    const now = Date.now();
    const soonThreshold = 30 * 60 * 1000; // 30 minutes
    return apiMatches.filter(
      (m) => m.isLive || new Date(m.commenceTime).getTime() - now < soonThreshold
    );
  }, [apiMatches]);

  // Get unique sport groups for filter
  const sportGroups = useMemo(() => {
    const groups = new Set(liveMatches.map((m) => m.sportTitle));
    return ["All", ...Array.from(groups)];
  }, [liveMatches]);

  // Apply sport filter
  const filteredMatches = useMemo(() => {
    if (filter === "All") return liveMatches;
    return liveMatches.filter((m) => m.sportTitle === filter);
  }, [liveMatches, filter]);

  const displayMatches = filteredMatches.map(toMatchData);

  const liveCount = liveMatches.filter((m) => m.isLive).length;

  return (
    <PageShell>
      <div className="mb-8 flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: "#22C55E",
                animation: "live-dot-pulse 1.8s ease-in-out infinite",
              }}
            />
            <h1 className="text-xl font-heading font-semibold text-text">Live</h1>
            <span className="text-[13px] text-text-muted ml-1">
              {isLoading ? "…" : `${liveCount} live · ${filteredMatches.length - liveCount} upcoming`}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refetch}
            className="text-sm text-text-muted hover:text-primary transition-colors flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh
          </button>
          <span className="text-xs text-text-disabled font-mono">
            {requestsRemaining} credits
          </span>
        </div>
      </div>

      {/* Sport filter */}
      <div className="flex gap-1.5 mb-8 overflow-x-auto scrollbar-hidden pb-1">
        {sportGroups.map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={cn(
              "px-4 py-2 rounded-full text-[13px] font-medium whitespace-nowrap transition-all",
              filter === s ? "bg-state-green text-white" : "text-text-muted hover:text-text-secondary"
            )}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Loading */}
      {isLoading && displayMatches.length === 0 && (
        <div className="flex items-center justify-center py-16">
          <div className="flex items-center gap-2 text-text-muted text-sm">
            <span className="w-4 h-4 border-2 border-state-green border-t-transparent rounded-full animate-spin" />
            Scanning for live matches…
          </div>
        </div>
      )}

      {/* Match table */}
      {displayMatches.length > 0 && (
        <MatchTable
          title="Live Now"
          viewAllHref="/sports"
          viewAllLabel="All sports"
          matches={displayMatches}
        />
      )}

      {/* Empty state */}
      {!isLoading && displayMatches.length === 0 && !error && (
        <div className="text-center py-16">
          <p className="text-text-muted text-sm">No live matches right now.</p>
          <p className="text-text-disabled text-[11px] mt-1">
            Check back during game hours or browse upcoming matches.
          </p>
          <Link href="/sports" className="inline-block mt-3 text-primary text-[13px] hover:text-primary-light transition-colors">
            Browse Sports →
          </Link>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="text-center py-16">
          <p className="text-text-muted text-sm">Unable to load live data</p>
          <button
            onClick={refetch}
            className="mt-2 text-primary text-[13px] hover:text-primary-light transition-colors"
          >
            Try again
          </button>
        </div>
      )}


    </PageShell>
  );
}
