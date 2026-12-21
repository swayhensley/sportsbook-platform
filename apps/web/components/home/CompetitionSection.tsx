"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Globe } from "lucide-react";
import { api } from "@/lib/api";
import MatchRow from "@/components/betting/MatchRow";
import type { OddsMatch } from "@repo/shared";

type OddsResponse = {
  matches: OddsMatch[];
  sport: { key: string; title: string } | null;
};

const TAB_SPORT_KEY: Record<string, string | null> = {
  "in-play":    "soccer",
  "world-cup":  "soccer_fifa_world_cup",
  "football":   "soccer",
  "basketball": "basketball",
  "tennis":     "tennis",
  "rugby":      "rugby",
  "cricket":    "cricket",
  "next-races": null,
  "darts":      null,
};

function formatMatchTime(commenceTime: string, isLive: boolean): string {
  if (isLive) return "LIVE";
  const date = new Date(commenceTime);
  const now = new Date();
  const diffDays = Math.floor((date.getTime() - now.getTime()) / 86_400_000);
  const t = `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`;
  if (diffDays === 0) return `Today ${t}`;
  if (diffDays === 1) return `Tomorrow ${t}`;
  return `${date.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${t}`;
}

type CompetitionSectionProps = {
  activeTab?: string;
};

export default function CompetitionSection({ activeTab = "football" }: CompetitionSectionProps) {
  const sportKey = TAB_SPORT_KEY[activeTab] ?? null;

  const { data, isLoading } = useQuery<OddsResponse>({
    queryKey: ["competition", sportKey],
    queryFn: () => api.get<OddsResponse>(`/odds/${sportKey}`),
    enabled: sportKey !== null,
    staleTime: 3 * 60 * 1_000,
    refetchInterval: 3 * 60 * 1_000,
  });

  const allMatches = data?.matches ?? [];
  const filtered = activeTab === "in-play"
    ? allMatches.filter((m) => m.isLive)
    : allMatches;



  // Group matches by sportTitle (which is the competition name)
  const grouped: Record<string, OddsMatch[]> = {};
  for (const m of filtered) {
    const title = m.sportTitle || "Other Matches";
    if (!grouped[title]) {
      grouped[title] = [];
    }
    grouped[title].push(m);
  }

  const activeLeagues = Object.entries(grouped).slice(0, 5); // Display up to 5 leagues

  return (
    <div className="space-y-6">
      {/* Loading skeleton */}
      {isLoading && (
        <section className="mb-6 animate-pulse">
          <div className="h-6 bg-[#F0F4FF] rounded w-40 mb-4" />
          <div className="bg-white border border-[#E8ECF0] rounded-xl overflow-hidden shadow-sm divide-y divide-[#E8ECF0]">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="flex items-center justify-between p-4">
                <div className="flex flex-col gap-2 w-40">
                  <div className="h-4 bg-[#F0F4FF] rounded w-28" />
                  <div className="h-4 bg-[#F0F4FF] rounded w-24" />
                  <div className="h-3 bg-[#F0F4FF] rounded w-16 mt-1" />
                </div>
                <div className="flex gap-1.5">
                  {[0, 1, 2].map((j) => (
                    <div key={j} className="w-11 h-8 bg-[#F0F4FF] rounded-md" />
                  ))}
                  <div className="w-10 h-8 bg-[#F0F4FF] rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* No sport supported yet */}
      {!isLoading && sportKey === null && (
        <div className="py-10 text-center text-sm text-[#94A3B8] bg-white border border-[#E8ECF0] rounded-xl shadow-sm">
          No matches available for this sport yet.
        </div>
      )}

      {/* Sport supported but no events */}
      {!isLoading && sportKey !== null && filtered.length === 0 && (
        <div className="py-10 text-center text-sm text-[#94A3B8] bg-white border border-[#E8ECF0] rounded-xl shadow-sm">
          No matches available right now.
        </div>
      )}

      {/* Grouped Match blocks */}
      {!isLoading && activeLeagues.map(([leagueName, leagueMatches]) => {
        const matchesToRender = leagueMatches.slice(0, 4); // Limit to 4 matches per league
        return (
          <section key={leagueName} className="mb-6">
            {/* ── Section Header ── */}
            <div className="flex items-center justify-between mt-6 mb-4">
              <div className="flex items-center gap-2">
                <Globe size={18} className="text-[#2B3990]" />
                <h2 className="text-[16px] font-heading font-bold text-[#0D1117]">
                  {leagueName}
                </h2>
              </div>

              <Link
                href="/sports"
                className="text-xs font-semibold text-[#0255F8] flex items-center gap-0.5 hover:text-[#0244D4] transition-colors"
              >
                <span>View all</span>
                <ChevronRight size={14} />
              </Link>
            </div>

            <div className="bg-white border border-[#E8ECF0] rounded-xl overflow-hidden shadow-sm divide-y divide-[#E8ECF0]">
              {matchesToRender.map((match) => (
                <MatchRow
                  key={match.id}
                  eventId={match.id}
                  competition={match.sportTitle}
                  homeTeam={match.homeTeam}
                  awayTeam={match.awayTeam}
                  startTime={match.commenceTime}
                  isLive={match.isLive}
                  score={match.homeScore != null && match.awayScore != null ? `${match.homeScore}-${match.awayScore}` : undefined}
                  marketsCount={match.bookmakerCount}
                  odds={{
                    home: { selectionId: match.odds.homeSelectionId, odds: match.odds.home, marketName: match.homeTeam, marketId: "" },
                    draw: match.odds.draw ? { selectionId: match.odds.drawSelectionId, odds: match.odds.draw, marketName: "Draw", marketId: "" } : null,
                    away: { selectionId: match.odds.awaySelectionId, odds: match.odds.away, marketName: match.awayTeam, marketId: "" },
                  }}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

