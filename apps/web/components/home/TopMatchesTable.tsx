"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useBetSlipStore } from "@/store/betSlip.store";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { OddsMatch } from "@repo/shared";

type OddsResponse = {
  matches: OddsMatch[];
  sport: { key: string; title: string } | null;
};

// Maps home page tab IDs → API sport keys
const TAB_SPORT_KEY: Record<string, string | null> = {
  "in-play":   "soccer",
  "world-cup": "soccer_fifa_world_cup",
  "football":  "soccer",
  "basketball": "basketball",
  "tennis":    "tennis",
  "rugby":     "rugby",
  "cricket":   "cricket",
  "next-races": null,
  "darts":     null,
};

function formatMatchTime(commenceTime: string, isLive: boolean) {
  if (isLive) return { label: "LIVE", sub: null };
  const date = new Date(commenceTime);
  const now = new Date();
  const diffDays = Math.floor((date.getTime() - now.getTime()) / 86_400_000);
  const timeStr = `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`;
  if (diffDays === 0) return { label: "Today", sub: timeStr };
  if (diffDays === 1) return { label: "Tomorrow", sub: timeStr };
  return { label: date.toLocaleDateString("en-US", { month: "short", day: "numeric" }), sub: timeStr };
}

type TopMatchesTableProps = {
  activeTab?: string;
};

export default function TopMatchesTable({ activeTab = "football" }: TopMatchesTableProps) {
  const store = useBetSlipStore();
  const prevOddsMapRef = useRef<Record<string, string>>({});

  const sportKey = TAB_SPORT_KEY[activeTab] ?? null;

  const { data, isLoading } = useQuery<OddsResponse>({
    queryKey: ["top-matches", sportKey],
    queryFn: () => api.get<OddsResponse>(`/odds/${sportKey}`),
    enabled: sportKey !== null,
    staleTime: 3 * 60 * 1_000,
    refetchInterval: 3 * 60 * 1_000,
  });

  // For in-play tab, filter to live matches only
  const allMatches = data?.matches ?? [];
  const matches = (activeTab === "in-play"
    ? allMatches.filter((m) => m.isLive)
    : allMatches
  ).slice(0, 8);

  const handleOddsClick = (
    match: OddsMatch,
    market: "home" | "draw" | "away",
    oddsValue: string,
    selectionId: string | undefined
  ) => {
    if (!selectionId || oddsValue === "—") return;
    store.addSelection({
      selectionId,
      eventId: match.id,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      league: match.sportTitle,
      market,
      marketName: market === "draw" ? "Draw" : market === "home" ? match.homeTeam : match.awayTeam,
      odds: parseFloat(oddsValue),
      isLive: match.isLive,
    });
  };

  const isOddsSelected = (matchId: string, market: "home" | "draw" | "away") =>
    store.selections.some((s) => s.eventId === matchId && s.market === market);

  return (
    <section className="mb-8 select-none">
      <div className="flex items-center justify-between mt-8 mb-4">
        <div className="flex items-center gap-2">
          <span className="text-lg">🏆</span>
          <h2 className="text-[16px] font-heading font-bold text-[#0D1117]">Top Matches</h2>
        </div>
        <Link
          href="/sports"
          className="text-xs font-semibold text-[#0255F8] hover:text-[#0244D4] transition-colors"
        >
          All matches →
        </Link>
      </div>

      <div className="bg-white border border-[#E8ECF0] rounded-xl overflow-hidden shadow-sm">
        {/* Column headers */}
        <div
          className="grid items-center px-5 py-2.5 bg-[#F5F7FA]/50 border-b border-[#E8ECF0]"
          style={{ gridTemplateColumns: "1fr 90px 52px 52px 52px 54px" }}
        >
          {["Match", "Time", "1", "X", "2", "Mkts"].map((h) => (
            <span
              key={h}
              className={cn(
                "text-[10px] font-bold uppercase tracking-[0.08em] text-[#0D1117]/30",
                h === "Match" ? "text-left" : "text-center"
              )}
            >
              {h}
            </span>
          ))}
        </div>

        {/* Loading state */}
        {isLoading && (
          <div className="divide-y divide-[#E8ECF0]">
            {[...Array(4)].map((_, i) => (
              <div
                key={i}
                className="grid items-center min-h-[64px] px-5"
                style={{ gridTemplateColumns: "1fr 90px 52px 52px 52px 54px" }}
              >
                <div className="h-8 bg-[#F0F4FF] rounded animate-pulse" />
                <div className="h-6 w-14 bg-[#F0F4FF] rounded animate-pulse mx-auto" />
                {[0, 1, 2].map((j) => (
                  <div key={j} className="flex justify-center px-1">
                    <div className="w-11 h-8 bg-[#F0F4FF] rounded-md animate-pulse" />
                  </div>
                ))}
                <div className="h-5 w-8 bg-[#F0F4FF] rounded animate-pulse mx-auto" />
              </div>
            ))}
          </div>
        )}

        {/* No data / unsupported sport */}
        {!isLoading && sportKey === null && (
          <div className="py-12 text-center text-sm text-[#4A5568]">
            No matches available for this sport yet.
          </div>
        )}

        {!isLoading && sportKey !== null && matches.length === 0 && (
          <div className="py-12 text-center text-sm text-[#4A5568]">
            No matches available right now.
          </div>
        )}

        {/* Match rows */}
        {!isLoading && matches.length > 0 && (
          <div className="divide-y divide-[#E8ECF0]">
            {matches.map((match) => {
              const { label, sub } = formatMatchTime(match.commenceTime, match.isLive);
              return (
                <div
                  key={match.id}
                  className={cn(
                    "grid items-center min-h-[64px] px-5 hover:bg-[#0255F8]/[0.03] transition-colors duration-100",
                    match.isLive ? "border-l-2 border-[#16A34A]" : "border-l-2 border-transparent"
                  )}
                  style={{ gridTemplateColumns: "1fr 90px 52px 52px 52px 54px" }}
                >
                  {/* Match teams & league */}
                  <div className="flex flex-col text-left py-2 min-w-0 pr-2">
                    <div className="flex items-center gap-1.5 mb-1">
                      {match.isLive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] animate-[live-dot-pulse_1.8s_ease-in-out_infinite]" />
                      )}
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#0D1117]/40 truncate">
                        {match.sportTitle}
                      </span>
                    </div>
                    <div className="flex flex-col gap-[3px]">
                      <span className="text-sm font-semibold text-[#0D1117] leading-tight truncate">
                        {match.homeTeam}
                      </span>
                      <span className="text-sm font-semibold text-[#0D1117] leading-tight truncate">
                        {match.awayTeam}
                      </span>
                    </div>
                  </div>

                  {/* Time / Live */}
                  <div className="flex flex-col items-center justify-center text-center">
                    {match.isLive ? (
                      <>
                        <span className="text-[10px] font-bold text-[#16A34A] tracking-wider uppercase">LIVE</span>
                        {match.homeScore !== null && (
                          <span className="font-mono text-xs font-bold text-[#0D1117] mt-0.5">
                            {match.homeScore} - {match.awayScore}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="text-[10px] text-[#0D1117]/40 font-semibold">{label}</span>
                        {sub && <span className="font-mono text-[10px] text-[#0D1117]/25 mt-0.5">{sub}</span>}
                      </>
                    )}
                  </div>

                  {/* Odds: Home (1) */}
                  <OddsTableCell
                    matchId={match.id}
                    market="home"
                    value={match.odds.home}
                    isSelected={isOddsSelected(match.id, "home")}
                    onClick={() => handleOddsClick(match, "home", match.odds.home, match.odds.homeSelectionId)}
                    prevOddsMapRef={prevOddsMapRef}
                  />

                  {/* Odds: Draw (X) */}
                  {match.odds.draw !== null ? (
                    <OddsTableCell
                      matchId={match.id}
                      market="draw"
                      value={match.odds.draw}
                      isSelected={isOddsSelected(match.id, "draw")}
                      onClick={() => handleOddsClick(match, "draw", match.odds.draw!, match.odds.drawSelectionId)}
                      prevOddsMapRef={prevOddsMapRef}
                    />
                  ) : (
                    <div className="w-11 h-8 px-1" />
                  )}

                  {/* Odds: Away (2) */}
                  <OddsTableCell
                    matchId={match.id}
                    market="away"
                    value={match.odds.away}
                    isSelected={isOddsSelected(match.id, "away")}
                    onClick={() => handleOddsClick(match, "away", match.odds.away, match.odds.awaySelectionId)}
                    prevOddsMapRef={prevOddsMapRef}
                  />

                  {/* Markets count */}
                  <div className="flex justify-center">
                    <Link
                      href={`/sports/event/${match.id}`}
                      className="text-xs font-mono font-bold text-[#0255F8]/80 hover:text-[#0255F8] transition-colors"
                    >
                      +{match.bookmakerCount}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

type OddsCellProps = {
  matchId: string;
  market: "home" | "draw" | "away";
  value: string;
  isSelected: boolean;
  onClick: () => void;
  prevOddsMapRef: React.MutableRefObject<Record<string, string>>;
};

function OddsTableCell({ matchId, market, value, isSelected, onClick, prevOddsMapRef }: OddsCellProps) {
  const mapKey = `${matchId}-${market}`;
  const disabled = !value || value === "—";

  return (
    <div className="flex justify-center px-1">
      <button
        onClick={onClick}
        disabled={disabled}
        data-odds-key={mapKey}
        className={cn(
          "odds-btn-transition w-11 h-8 rounded-md font-mono text-[13px] font-bold select-none border-0 flex items-center justify-center bg-[#F0F4FF] text-[#2B3990]",
          disabled && "opacity-40 cursor-not-allowed",
          !disabled && isSelected && "bg-[#0255F8] text-white",
          !disabled && !isSelected && "cursor-pointer hover:bg-[#0255F8] hover:text-white"
        )}
      >
        {value}
      </button>
    </div>
  );
}
