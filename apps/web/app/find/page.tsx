"use client";

import React, { useState, useEffect, useRef } from "react";
import PageShell from "@/components/layout/PageShell";
import { Search, Trophy, TrendingUp } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { useSports, useOdds } from "@/hooks/use-odds";
import MatchRow from "@/components/betting/MatchRow";
import type { OddsMatch } from "@repo/shared";

export default function FindPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-focus on mobile mount
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  // Fetch Soccer matches for trending/popular listing
  const { matches: soccerMatches, isLoading: matchesLoading } = useOdds("soccer");
  const { sports: activeSports } = useSports();

  // Filter soccer matches by search query if present, otherwise show upcoming
  const filteredMatches = React.useMemo(() => {
    if (!soccerMatches) return [];
    if (!searchQuery.trim()) {
      return soccerMatches.slice(0, 4); // Show top 4 upcoming
    }
    const q = searchQuery.toLowerCase();
    return soccerMatches.filter(
      (m) =>
        m.homeTeam.toLowerCase().includes(q) ||
        m.awayTeam.toLowerCase().includes(q) ||
        (m.sportTitle && m.sportTitle.toLowerCase().includes(q))
    );
  }, [soccerMatches, searchQuery]);

  // Handle enter key submit
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && searchQuery.trim()) {
      window.location.href = `/sports?q=${encodeURIComponent(searchQuery.trim())}`;
    }
  };

  // Popular sports map with emoji/icon representations
  const popularSports = [
    { key: "soccer", title: "Soccer", emoji: "⚽" },
    { key: "soccer_fifa_world_cup", title: "World Cup", emoji: "🏆" },
    { key: "basketball", title: "Basketball", emoji: "🏀" },
    { key: "tennis", title: "Tennis", emoji: "🎾" },
    { key: "rugby", title: "Rugby", emoji: "🏉" },
    { key: "cricket", title: "Cricket", emoji: "🏏" },
  ];

  return (
    <PageShell>
      <div className="max-w-2xl mx-auto space-y-6 pb-20">
        {/* Search Header */}
        <div className="space-y-2">
          <h1 className="text-xl font-heading font-semibold text-text">Find Matches</h1>
          <p className="text-[13px] text-text-muted">
            Search across teams, leagues, and international sport events.
          </p>
        </div>

        {/* Input Field */}
        <div className="relative flex items-center">
          <Search size={18} className="absolute left-4 text-text-muted pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search team, league or sport..."
            className="w-full h-12 pl-12 pr-4 rounded-xl bg-card border border-border-subtle text-text placeholder-text-muted text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all font-sans"
          />
        </div>

        {/* Popular / Trending categories grid */}
        <div className="space-y-3">
          <h2 className="text-xs font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5 select-none">
            <Trophy size={14} className="text-primary" /> Popular Sports
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {popularSports.map((sport) => (
              <Link
                key={sport.key}
                href={`/sports`}
                onClick={() => {
                  if (typeof window !== "undefined") {
                    localStorage.setItem("selected_sport_key", sport.key);
                  }
                }}
                className="flex items-center gap-2.5 p-3 rounded-xl bg-card border border-border-subtle hover:bg-card-hover transition-colors text-left"
              >
                <span className="text-lg">{sport.emoji}</span>
                <span className="text-xs font-semibold text-text truncate">{sport.title}</span>
              </Link>
            ))}
          </div>
        </div>

        {/* Search results / Upcoming hot matches */}
        <div className="space-y-3">
          <h2 className="text-xs font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5 select-none">
            <TrendingUp size={14} className="text-state-green" />{" "}
            {searchQuery.trim() ? "Search Results" : "Upcoming Matches"}
          </h2>

          {matchesLoading ? (
            <div className="space-y-2.5">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-20 bg-card border border-border-subtle rounded-xl animate-pulse" />
              ))}
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="text-center py-10 bg-card border border-border-subtle rounded-xl">
              <p className="text-xs text-text-muted">No matching events found.</p>
            </div>
          ) : (
            <div className="bg-card border border-border-subtle rounded-xl overflow-hidden divide-y divide-border-subtle/50">
              {filteredMatches.map((match: OddsMatch) => {
                const homeDetail = {
                  selectionId: match.odds.homeSelectionId,
                  odds: match.odds.home,
                };
                const drawDetail = match.odds.draw ? {
                  selectionId: match.odds.drawSelectionId,
                  odds: match.odds.draw,
                } : null;
                const awayDetail = {
                  selectionId: match.odds.awaySelectionId,
                  odds: match.odds.away,
                };

                return (
                  <MatchRow
                    key={match.id}
                    eventId={match.id}
                    competition={match.sportTitle}
                    homeTeam={match.homeTeam}
                    awayTeam={match.awayTeam}
                    startTime={match.commenceTime}
                    isLive={match.isLive}
                    score={match.homeScore !== null && match.awayScore !== null ? `${match.homeScore} - ${match.awayScore}` : undefined}
                    odds={{
                      home: homeDetail,
                      draw: drawDetail,
                      away: awayDetail,
                    }}
                    marketsCount={match.bookmakerCount}
                    variant="list"
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
