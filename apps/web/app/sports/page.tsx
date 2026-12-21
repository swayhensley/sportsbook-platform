"use client";

import { useState, useMemo, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import MatchTable from "@/components/sports/MatchTable";
import type { MatchData } from "@/components/sports/MatchTable";
import { useSports, useOdds } from "@/hooks/use-odds";
import type { OddsMatch, OddsSport } from "@repo/shared";
import { ODDS_API_SPORTS, getOddsSportTitle } from "@repo/shared";
import { cn } from "@/lib/utils";

/** Group sports by their group (Soccer, Basketball, etc.) */
function groupSports(apiSports: OddsSport[]): Map<string, OddsSport[]> {
  const groups = new Map<string, OddsSport[]>();

  // Only show sports that are in our mapping
  const mappedKeys = new Set<string>(ODDS_API_SPORTS.map((s) => s.apiKey));

  for (const sport of apiSports) {
    if (!mappedKeys.has(sport.key)) continue;
    const group = sport.group;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(sport);
  }

  return groups;
}

/** Convert OddsMatch → MatchData */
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

function SportsPageContent() {
  const { sports: apiSports, isLoading: sportsLoading } = useSports();
  const [selectedGroup, setSelectedGroup] = useState<string>("All");
  const [selectedSportKey, setSelectedSportKey] = useState<string>("soccer_fifa_world_cup");
  // True once the user explicitly picks a competition pill — disables the
  // auto-advance below so an intentional choice (even an empty one) is honoured.
  const [userPinnedSport, setUserPinnedSport] = useState<boolean>(false);
  // Set to the requested slug when ?sport= names a sport we have no odds
  // coverage for — drives an explicit "not available yet" state instead of
  // silently falling through to the default sport.
  const [unavailableSport, setUnavailableSport] = useState<string | null>(null);

  const searchParams = useSearchParams();
  const sportParam = searchParams.get("sport");
  const searchTerm = (searchParams.get("q") ?? "").trim();

  useEffect(() => {
    if (sportParam) {
      const matches = ODDS_API_SPORTS.filter((s) => s.slug === sportParam);
      if (matches.length > 0) {
        setUnavailableSport(null);
        // Check if any matching sport has active events in apiSports
        const activeMatches = matches.filter((m) => {
          const apiSport = apiSports.find((as) => as.key === m.apiKey);
          return apiSport?.active;
        });
        const matchToSelect = activeMatches.length > 0 ? activeMatches : matches;
        const bestMatch = matchToSelect.reduce((prev, curr) => (prev.priority < curr.priority ? prev : curr), matchToSelect[0]!);
        setSelectedGroup(bestMatch.group);
        setSelectedSportKey(bestMatch.apiKey);
      } else {
        // Unrecognized or uncovered slug — surface it, never silently default.
        setUnavailableSport(sportParam);
      }
    } else {
      setUnavailableSport(null);
      setSelectedGroup("Soccer");
      setSelectedSportKey("soccer_fifa_world_cup");
    }
  }, [sportParam, apiSports]);

  // Group sports for tabs
  const sportGroups = useMemo(() => groupSports(apiSports), [apiSports]);
  const groupNames = useMemo(
    () => ["All", ...Array.from(sportGroups.keys())],
    [sportGroups]
  );

  // Filter visible sport keys based on selected group
  const visibleSports = useMemo(() => {
    if (selectedGroup === "All") {
      return Array.from(sportGroups.values()).flat();
    }
    return sportGroups.get(selectedGroup) ?? [];
  }, [selectedGroup, sportGroups]);

  // Keep selectedSportKey in sync with selectedGroup
  useEffect(() => {
    if (visibleSports.length > 0) {
      const hasKey = visibleSports.some((s) => s.key === selectedSportKey);
      if (!hasKey) {
        // Try to find the first active sport in the group, otherwise default to the first one
        const firstActive = visibleSports.find((s) => s.active);
        setSelectedSportKey(firstActive ? firstActive.key : visibleSports[0]!.key);
      }
    }
  }, [selectedGroup, visibleSports, selectedSportKey]);

  const { matches: apiMatches, isLoading: oddsLoading, error, refetch, requestsRemaining } =
    useOdds(selectedSportKey);

  const displayMatches = apiMatches.map(toMatchData);

  // Client-side search (?q=) over what the lobby already fetched — filters by
  // team or competition name, case-insensitive. No extra API calls.
  const normalizedQuery = searchTerm.toLowerCase();
  const visibleMatches = normalizedQuery
    ? displayMatches.filter(
        (m) =>
          m.homeTeam.toLowerCase().includes(normalizedQuery) ||
          m.awayTeam.toLowerCase().includes(normalizedQuery) ||
          m.league.toLowerCase().includes(normalizedQuery)
      )
    : displayMatches;

  // Auto-advance off an empty auto-selected competition. The default pick
  // (priority-1, e.g. FIFA World Cup) is often 0 upcoming matches off-season —
  // the only reliable "has matches" signal is the odds feed itself, so step to
  // the next competition in the group once a fetch resolves empty. Bounded by
  // walking forward through visibleSports; stops (shows the empty state) when a
  // populated competition is found, the user has pinned a pill, or none remain.
  useEffect(() => {
    if (userPinnedSport || oddsLoading || error) return;
    if (displayMatches.length > 0) return;
    const idx = visibleSports.findIndex((s) => s.key === selectedSportKey);
    const next = visibleSports[idx + 1];
    if (next) setSelectedSportKey(next.key);
  }, [userPinnedSport, oddsLoading, error, displayMatches.length, visibleSports, selectedSportKey]);

  // Requested a sport we have no odds coverage for — explicit dead-end, not a
  // silent swap to soccer.
  if (unavailableSport) {
    return (
      <PageShell>
        <div className="mb-8">
          <h1 className="text-xl font-heading font-semibold text-text mb-1">Sports</h1>
          <p className="text-[13px] text-text-muted">
            Pre-match and in-play betting — powered by live odds.
          </p>
        </div>
        <div className="text-center py-16">
          <p className="text-text-muted text-sm">
            <span className="capitalize text-text">
              {unavailableSport.replace(/-/g, " ")}
            </span>{" "}
            isn&rsquo;t available yet.
          </p>
          <p className="text-text-disabled text-[11px] mt-1">
            We don&rsquo;t have live odds for this sport right now.
          </p>
          <Link
            href="/sports"
            className="mt-3 inline-block text-primary text-[13px] hover:text-primary-light transition-colors"
          >
            Back to all sports
          </Link>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-xl font-heading font-semibold text-text mb-1">Sports</h1>
          <p className="text-[13px] text-text-muted">
            Pre-match and in-play betting — powered by live odds.
          </p>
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

      {/* Sport group tabs */}
      <div className="flex gap-1.5 mb-6 overflow-x-auto scrollbar-hidden pb-1">
        {groupNames.map((group) => (
          <button
            key={group}
            onClick={() => {
              setSelectedGroup(group);
              setUserPinnedSport(false);
            }}
            className={cn(
              "px-4 py-2 rounded-full text-[13px] font-medium whitespace-nowrap transition-all",
              selectedGroup === group
                ? "bg-primary text-white"
                : "text-text-muted hover:text-text-secondary"
            )}
          >
            {group}
          </button>
        ))}
      </div>

      {/* Competition / League pills */}
      {visibleSports.length > 0 && (
        <div className="flex gap-1.5 mb-8 overflow-x-auto scrollbar-hidden pb-1">
          {visibleSports.map((sport) => (
            <button
              key={sport.key}
              onClick={() => {
                setSelectedSportKey(sport.key);
                setUserPinnedSport(true);
              }}
              className={cn(
                "px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all",
                selectedSportKey === sport.key
                  ? "bg-card border border-primary text-primary"
                  : "text-text-muted hover:text-text-secondary"
              )}
            >
              {sport.title}
            </button>
          ))}
        </div>
      )}

      {/* Loading state */}
      {(sportsLoading || oddsLoading) && displayMatches.length === 0 && (
        <div className="flex items-center justify-center py-16">
          <div className="flex items-center gap-2 text-text-muted text-sm">
            <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            Loading odds…
          </div>
        </div>
      )}

      {/* Match table */}
      {visibleMatches.length > 0 && (
        <div className="relative">
          <MatchTable
            title={getOddsSportTitle(selectedSportKey)}
            viewAllHref="/sports"
            viewAllLabel="All sports"
            matches={visibleMatches}
          />

          {oddsLoading && (
            <div className="absolute inset-0 bg-[#0C0E14]/60 rounded-xl flex items-center justify-center">
              <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {!oddsLoading && visibleMatches.length === 0 && !error && (
        <div className="text-center py-16">
          {searchTerm ? (
            <>
              <p className="text-text-muted text-sm">
                No results for &ldquo;{searchTerm}&rdquo;.
              </p>
              <Link
                href="/sports"
                className="mt-3 inline-block text-primary text-[13px] hover:text-primary-light transition-colors"
              >
                Clear search
              </Link>
            </>
          ) : (
            <>
              <p className="text-text-muted text-sm">No upcoming matches for this sport.</p>
              <p className="text-text-disabled text-[11px] mt-1">
                Try selecting a different competition.
              </p>
            </>
          )}
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="text-center py-16">
          <p className="text-text-muted text-sm">Unable to load odds</p>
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

export default function SportsPage() {
  return (
    <Suspense
      fallback={
        <PageShell>
          <div className="flex items-center justify-center py-16">
            <div className="flex items-center gap-2 text-text-muted text-sm">
              <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              Loading sports lobby…
            </div>
          </div>
        </PageShell>
      }
    >
      <SportsPageContent />
    </Suspense>
  );
}
