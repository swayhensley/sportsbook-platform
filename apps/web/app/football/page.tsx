"use client";

import React, { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import PageShell from "@/components/layout/PageShell";
import OddsButton from "@/components/betting/OddsButton";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { OddsMatch, OddsResponse } from "@repo/shared";
import { getOddsSportTitle } from "@repo/shared";

// ── Translation System (next-intl compatible wrapper) ──

const TRANSLATIONS: Record<string, Record<string, string>> = {
  en: {
    title: "Football",
    subtitle: "Premium high-density soccer catalog — powered by live odds.",
    colMatch: "Match",
    colTime: "Time",
    colHome: "1",
    colDraw: "X",
    colAway: "2",
    colMarkets: "Markets",
    loading: "Loading football matches...",
    empty: "No football matches available at the moment.",
    refresh: "Refresh",
    live: "LIVE",
    today: "Today",
    tomorrow: "Tomorrow",
    error: "Unable to load football matches",
    tryAgain: "Try again",
    filterAll: "All",
    filterLive: "Live",
    filterToday: "Today",
    filterTomorrow: "Tomorrow",
  },
  sw: {
    title: "Kandanda",
    subtitle: "Katalogi ya kiwango cha juu ya soka — inayotumiwa na uwezekano wa moja kwa moja.",
    colMatch: "Mechi",
    colTime: "Muda",
    colHome: "1",
    colDraw: "X",
    colAway: "2",
    colMarkets: "Masoko",
    loading: "Inapakia mechi...",
    empty: "Hakuna mechi za kandanda zinazopatikana kwa sasa.",
    refresh: "Pakia upya",
    live: "LIVE",
    today: "Leo",
    tomorrow: "Kesho",
    error: "Imeshindwa kupakia mechi",
    tryAgain: "Jaribu tena",
    filterAll: "Zote",
    filterLive: "Moja kwa Moja",
    filterToday: "Leo",
    filterTomorrow: "Kesho",
  },
};

function useTranslations(namespace?: string) {
  const locale = (typeof window !== "undefined" && localStorage.getItem("sportsbook_platform_locale")) || "en";
  const dict = TRANSLATIONS[locale] || TRANSLATIONS.en;
  return (key: string) => {
    const fullKey = namespace ? `${namespace}.${key}` : key;
    return (dict && dict[fullKey]) || fullKey;
  };
}

// ── Soccer League keys ──
const SOCCER_SPORTS = [
  "soccer_fifa_world_cup",
  "soccer_conmebol_copa_libertadores",
  "soccer_conmebol_copa_sudamericana",
  "soccer_germany_dfb_pokal",
  "soccer_brazil_serie_b",
  "soccer_finland_veikkausliiga",
  "soccer_norway_eliteserien",
  "soccer_sweden_allsvenskan",
  "soccer_china_superleague",
  "soccer_league_of_ireland",
  "soccer_spain_segunda_division",
  "soccer_sweden_superettan",
];

const GRID_COLUMNS = "1fr 90px 52px 52px 52px 54px";

export default function FootballPage() {
  const t = useTranslations();
  const [filter, setFilter] = useState<"all" | "live" | "today" | "tomorrow">("all");

  // Parallel data fetching for all soccer leagues via TanStack Query
  const queryResults = useQueries({
    queries: SOCCER_SPORTS.map((sportKey) => ({
      queryKey: ["odds", sportKey],
      queryFn: async (): Promise<OddsResponse> => {
        const res = await fetch(`/api/odds/${sportKey}`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} for ${sportKey}`);
        }
        return res.json() as Promise<OddsResponse>;
      },
      staleTime: 10 * 1000, // Revalidate every 10 seconds to sync stale odds prompts
    })),
  });

  const isLoading = queryResults.some((q) => q.isLoading);
  const isError = queryResults.some((q) => q.isError);

  // Combine and process match rows
  const allMatches = useMemo(() => {
    const combined: OddsMatch[] = [];
    queryResults.forEach((q) => {
      if (q.data && Array.isArray(q.data.matches)) {
        combined.push(...q.data.matches);
      }
    });

    // Remove duplicates by event ID
    const uniqueMap = new Map<string, OddsMatch>();
    combined.forEach((m) => uniqueMap.set(m.id, m));
    const unique = Array.from(uniqueMap.values());

    // Sort: Live first, then by start date/time
    return unique.sort((a, b) => {
      if (a.isLive && !b.isLive) return -1;
      if (!a.isLive && b.isLive) return 1;
      return new Date(a.commenceTime).getTime() - new Date(b.commenceTime).getTime();
    });
  }, [queryResults]);

  // Apply filters
  const filteredMatches = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfTomorrow = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);
    const startOfDayAfter = new Date(startOfTomorrow.getTime() + 24 * 60 * 60 * 1000);

    return allMatches.filter((match) => {
      if (filter === "live") return match.isLive;

      const matchTime = new Date(match.commenceTime);
      if (filter === "today") {
        return matchTime >= startOfToday && matchTime < startOfTomorrow && !match.isLive;
      }
      if (filter === "tomorrow") {
        return matchTime >= startOfTomorrow && matchTime < startOfDayAfter && !match.isLive;
      }
      return true;
    });
  }, [allMatches, filter]);

  const handleRefetch = () => {
    queryResults.forEach((q) => q.refetch());
  };

  return (
    <PageShell>
      {/* Page Title & Subtitle */}
      <div className="mb-6 px-4 lg:px-0">
        <h1 className="text-2xl font-heading font-semibold text-text-primary tracking-tight">
          {t("title")}
        </h1>
        <p className="text-[13px] text-text-secondary mt-1">
          {t("subtitle")}
        </p>
      </div>

      {/* Horizontal pill navigation tabs */}
      <div className="flex gap-2 mb-6 px-4 lg:px-0 overflow-x-auto scrollbar-hidden">
        {(["all", "live", "today", "tomorrow"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setFilter(tab)}
            type="button"
            className={cn(
              "px-4 py-1.5 text-xs font-medium rounded-full cursor-pointer whitespace-nowrap transition-all duration-150 select-none border-0",
              filter === tab
                ? "bg-[#F36B21] text-white"
                : "bg-white/5 text-text-secondary hover:bg-white/10"
            )}
          >
            {tab === "all" && t("filterAll")}
            {tab === "live" && t("filterLive")}
            {tab === "today" && t("filterToday")}
            {tab === "tomorrow" && t("filterTomorrow")}
          </button>
        ))}
      </div>

      {/* High-density grid container */}
      <div className="bg-[#131720] rounded-xl border border-white/5 overflow-hidden shadow-lg select-none mb-6">
        {/* Table Column Headers */}
        <div
          style={{ display: "grid", gridTemplateColumns: GRID_COLUMNS }}
          className="px-5 py-3 items-center bg-[#0F1219]/60 border-b border-white/5 text-[10px] uppercase font-medium tracking-[0.08em] text-white/28 select-none"
        >
          <span>{t("colMatch")}</span>
          <span className="text-center">{t("colTime")}</span>
          <span className="text-center">{t("colHome")}</span>
          <span className="text-center">{t("colDraw")}</span>
          <span className="text-center">{t("colAway")}</span>
          <span className="text-center">{t("colMarkets")}</span>
        </div>

        {/* Loading Spinner */}
        {isLoading && filteredMatches.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <span className="w-6 h-6 border-2 border-[#F36B21] border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-text-secondary font-mono">{t("loading")}</span>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && filteredMatches.length === 0 && !isError && (
          <div className="text-center py-20 px-6">
            <p className="text-text-secondary text-xs">{t("empty")}</p>
          </div>
        )}

        {/* Error State */}
        {isError && filteredMatches.length === 0 && (
          <div className="text-center py-20 px-6">
            <p className="text-red-500 text-xs font-semibold">{t("error")}</p>
            <button
              onClick={handleRefetch}
              type="button"
              className="mt-4 text-xs font-semibold text-[#F36B21] hover:underline"
            >
              {t("tryAgain")}
            </button>
          </div>
        )}

        {/* Match Row Grid Items */}
        <div className="divide-y divide-white/5">
          {filteredMatches.map((match) => {
            const commenceDate = new Date(match.commenceTime);
            const timeStr = commenceDate.toLocaleTimeString("en-GB", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            });

            // Stacked Time displays
            const now = new Date();
            const isToday =
              commenceDate.getFullYear() === now.getFullYear() &&
              commenceDate.getMonth() === now.getMonth() &&
              commenceDate.getDate() === now.getDate();

            const tomorrow = new Date(now);
            tomorrow.setDate(tomorrow.getDate() + 1);
            const isTomorrow =
              commenceDate.getFullYear() === tomorrow.getFullYear() &&
              commenceDate.getMonth() === tomorrow.getMonth() &&
              commenceDate.getDate() === tomorrow.getDate();

            const dateLabel = isToday
              ? t("today")
              : isTomorrow
              ? t("tomorrow")
              : commenceDate.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

            return (
              <div
                key={match.id}
                style={{ display: "grid", gridTemplateColumns: GRID_COLUMNS }}
                className={cn(
                  "px-5 items-center min-h-[64px] transition-colors duration-100 bg-[#131720] hover:bg-white/[0.02]",
                  match.isLive
                    ? "border-l-2 border-[#22C55E]"
                    : "border-l-2 border-transparent"
                )}
                data-testid={`match-row-${match.id}`}
              >
                {/* Match Cell: Team Names stacked with 3px gap, League label with pulsing dot */}
                <div className="py-2.5 min-w-0 flex flex-col justify-center text-left select-none">
                  <div className="flex items-center gap-1.5 mb-1 text-[10px] uppercase font-medium tracking-[0.06em] text-white/35">
                    {match.isLive && (
                      <span className="w-1.25 h-1.25 rounded-full bg-[#22C55E] flex-shrink-0 animate-[live-dot-pulse_1.8s_ease-in-out_infinite]" />
                    )}
                    <span className="truncate">
                      {getOddsSportTitle(match.sportKey)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-[3px]">
                    <span className="text-sm font-medium text-[#E8EAF0] leading-tight truncate">
                      {match.homeTeam}
                    </span>
                    <span className="text-sm font-medium text-[#E8EAF0] leading-tight truncate">
                      {match.awayTeam}
                    </span>
                  </div>
                </div>

                {/* Time Cell */}
                <div className="text-center flex flex-col items-center justify-center font-mono select-none">
                  {match.isLive ? (
                    <span className="text-[11px] font-bold text-[#22C55E] tracking-[0.06em] uppercase">
                      {t("live")}
                    </span>
                  ) : (
                    <>
                      <span
                        className="text-xs text-text-secondary leading-tight opacity-[0.38]"
                        style={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        {dateLabel}
                      </span>
                      <span
                        className="text-[11px] text-text-muted leading-tight opacity-[0.22] mt-0.5"
                        style={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        {timeStr}
                      </span>
                    </>
                  )}
                </div>

                {/* Home Odds */}
                <div className="flex justify-center w-full">
                  <OddsButton
                    selectionId={match.odds.homeSelectionId}
                    marketId=""
                    marketName={match.homeTeam}
                    eventId={match.id}
                    eventName={`${match.homeTeam} vs ${match.awayTeam}`}
                    label="home"
                    odds={match.odds.home}
                    startTime={match.commenceTime}
                    competition={match.sportTitle}
                    size="sm"
                    isLive={match.isLive}
                  />
                </div>

                {/* Draw Odds */}
                <div className="flex justify-center w-full">
                  {match.odds.draw ? (
                    <OddsButton
                      selectionId={match.odds.drawSelectionId}
                      marketId=""
                      marketName="Draw"
                      eventId={match.id}
                      eventName={`${match.homeTeam} vs ${match.awayTeam}`}
                      label="draw"
                      odds={match.odds.draw}
                      startTime={match.commenceTime}
                      competition={match.sportTitle}
                      size="sm"
                      isLive={match.isLive}
                    />
                  ) : (
                    <div className="w-[44px] h-[32px]" />
                  )}
                </div>

                {/* Away Odds */}
                <div className="flex justify-center w-full">
                  <OddsButton
                    selectionId={match.odds.awaySelectionId}
                    marketId=""
                    marketName={match.awayTeam}
                    eventId={match.id}
                    eventName={`${match.homeTeam} vs ${match.awayTeam}`}
                    label="away"
                    odds={match.odds.away}
                    startTime={match.commenceTime}
                    competition={match.sportTitle}
                    size="sm"
                    isLive={match.isLive}
                  />
                </div>

                {/* Markets Count: render '+88' raw text, font size 11px, color #2E3192, 0.8 opacity */}
                <div className="flex justify-center w-full select-none font-mono">
                  <Link
                    href={`/sports/event/${match.id}`}
                    className="text-[11px] font-bold text-[#2E3192] opacity-80 hover:opacity-100 hover:underline transition-all duration-100 text-center"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    +88
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </PageShell>
  );
}
