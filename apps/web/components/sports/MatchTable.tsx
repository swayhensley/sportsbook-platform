"use client";

import Link from "next/link";
import MatchRow from "@/components/betting/MatchRow";

// ── Types ──

export type MatchOdds = {
  home: string;
  homeSelectionId?: string;
  draw: string;
  drawSelectionId?: string;
  away: string;
  awaySelectionId?: string;
};

export type MatchData = {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  startsAt: string;
  isLive: boolean;
  minute?: string;
  score?: string;
  odds: MatchOdds;
  markets: number;
};

type MatchTableProps = {
  title?: string;
  viewAllHref?: string;
  viewAllLabel?: string;
  matches: MatchData[];
  selectedOdds?: Set<string>;
  onOddsClick?: (matchId: string, market: "home" | "draw" | "away", odds: string) => void;
};

export default function MatchTable({
  title = "Top Matches",
  viewAllHref = "/sports",
  viewAllLabel = "All sports",
  matches,
}: MatchTableProps) {
  return (
    <section className="bg-white rounded-xl border border-[#E8ECF0] overflow-hidden shadow-sm mb-6">
      {/* ── Section Header ── */}
      <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-[#E8ECF0]">
        <h2 className="text-[15px] font-heading font-semibold text-[#0D1117]">
          {title}
        </h2>
        <Link
          href={viewAllHref}
          className="text-xs text-[#0255F8] hover:opacity-80 transition-opacity font-medium"
        >
          {viewAllLabel} →
        </Link>
      </div>

      {/* ── Match Rows ── */}
      <div className="divide-y divide-[#E8ECF0]">
        {matches.map((match) => (
          <MatchRow
            key={match.id}
            eventId={match.id}
            competition={match.league}
            homeTeam={match.homeTeam}
            awayTeam={match.awayTeam}
            startTime={match.startsAt}
            isLive={match.isLive}
            minute={match.minute}
            score={match.score}
            marketsCount={match.markets}
            odds={{
              home: {
                selectionId: match.odds.homeSelectionId,
                odds: match.odds.home,
                marketName: match.homeTeam,
                marketId: "",
              },
              draw: match.odds.draw && match.odds.draw !== "—" ? {
                selectionId: match.odds.drawSelectionId,
                odds: match.odds.draw,
                marketName: "Draw",
                marketId: "",
              } : null,
              away: {
                selectionId: match.odds.awaySelectionId,
                odds: match.odds.away,
                marketName: match.awayTeam,
                marketId: "",
              },
            }}
          />
        ))}
      </div>
    </section>
  );
}
