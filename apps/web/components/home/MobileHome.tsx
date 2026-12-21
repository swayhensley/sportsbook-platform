"use client";

import { useState, useRef, useMemo, useEffect } from "react";
import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import { useBetSlipStore } from "@/store/betSlip.store";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import ShirtIcon from "@/components/shared/ShirtIcon";
import OddsButton from "@/components/betting/OddsButton";
import MatchRow from "@/components/betting/MatchRow";
import {
  SoccerBallIcon,
  TennisBallIcon,
  BasketballIcon,
  CricketIcon,
  RugbyBallIcon,
  LiveSportIcon,
  SPORT_ICON_BY_SLUG,
  DefaultSportIcon,
} from "@/components/shared/SportIcons";
import type { OddsMatch } from "@repo/shared";
import { ODDS_API_SPORTS } from "@repo/shared";
import { useSports } from "@/hooks/use-odds";
import HeroBanner from "@/components/home/HeroBanner";
import FeaturedMatches from "@/components/home/FeaturedMatches";
import {
  Globe,
  ChevronRight,
  Pin,
  X,
} from "lucide-react";

// ── Types ──

type SportItem = {
  id: string;
  label: string;
  icon: React.ElementType;
};

// ── Navigation tabs — no betting, just sets the sport key ──

const SPORTS_LIST: SportItem[] = [
  { id: "in-play",    label: "In-Play",        icon: LiveSportIcon   },
  { id: "football",   label: "Football",        icon: SoccerBallIcon  },
  { id: "world-cup",  label: "World Cup 2026",  icon: Globe           },
  { id: "basketball", label: "Basketball",      icon: BasketballIcon  },
  { id: "tennis",     label: "Tennis",          icon: TennisBallIcon  },
  { id: "cricket",    label: "Cricket",         icon: CricketIcon     },
  { id: "rugby",      label: "Rugby",           icon: RugbyBallIcon   },
  { id: "more",       label: "More →",          icon: ChevronRight    },
];

const TAB_SPORT_KEY: Record<string, string | null> = {
  "in-play":    "soccer",
  "world-cup":  "soccer_fifa_world_cup",
  "football":   "soccer",
  "basketball": "basketball",
  "tennis":     "tennis",
  "cricket":    "cricket",
  "rugby":      "rugby",
  "more":       null,
};

type OddsResponse = {
  matches: OddsMatch[];
  sport: { key: string; title: string } | null;
};

function formatMobileTime(commenceTime: string): string {
  const date = new Date(commenceTime);
  const now = new Date();
  const diffDays = Math.floor((date.getTime() - now.getTime()) / 86_400_000);
  const t = `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`;
  if (diffDays === 0) return t;
  if (diffDays === 1) return "Tmrw";
  return date.toLocaleDateString("en-US", { weekday: "short" });
}

type MobileHomeProps = {
  activeSport?: string;
  setActiveSport?: (sport: string) => void;
};

export default function MobileHome({
  activeSport: propActiveSport,
  setActiveSport: propSetActiveSport,
}: MobileHomeProps = {}) {
  const store = useBetSlipStore();
  const [localActiveSport, localSetActiveSport] = useState("football");
  const activeSport = propActiveSport ?? localActiveSport;
  const setActiveSport = propSetActiveSport ?? localSetActiveSport;
  const [showAllLeagues, setShowAllLeagues] = useState(false);
  const [activeFeaturedCard, setActiveFeaturedCard] = useState(0);
  const featuredScrollRef = useRef<HTMLDivElement>(null);

  // New States and API hooks
  const [showAllSportsDrawer, setShowAllSportsDrawer] = useState(false);
  const { sports: apiSports } = useSports();

  const sportKey = TAB_SPORT_KEY[activeSport] ?? activeSport;

  // Base list of sports we always fetch for live counts
  const baseSports = ["soccer", "soccer_fifa_world_cup", "basketball", "tennis", "cricket", "rugby"];

  // Dynamic sportsToFetch includes selected sport from drawer if not in the base list
  const sportsToFetch = useMemo(() => {
    const list = [...baseSports];
    const key = TAB_SPORT_KEY[activeSport] ?? activeSport;
    if (key && !baseSports.includes(key) && activeSport !== "in-play" && activeSport !== "more") {
      list.push(key);
    }
    return list;
  }, [activeSport]);

  const queryResults = useQueries({
    queries: sportsToFetch.map((key) => ({
      queryKey: ["mobile-odds", key],
      queryFn: () => api.get<OddsResponse>(`/odds/${key}`),
      staleTime: 10 * 1000,
      refetchInterval: 10 * 1000, // Poll every 10s for active movement
    })),
  });

  const isLoading = queryResults.some((r) => r.isLoading);

  // Compute live match counts for each sport dynamically
  const liveCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    sportsToFetch.forEach((key, index) => {
      const matches = queryResults[index]?.data?.matches || [];
      counts[key] = matches.filter((m) => m.isLive).length;
    });
    return counts;
  }, [queryResults, sportsToFetch]);

  const totalLiveCount = useMemo(() => {
    const baseKeys = ["soccer", "soccer_fifa_world_cup", "basketball", "tennis", "cricket", "rugby"];
    return baseKeys.reduce((acc, key) => acc + (liveCounts[key] || 0), 0);
  }, [liveCounts]);

  // Aggregate matches based on selected category tab
  const activeSportMatches = useMemo(() => {
    if (activeSport === "in-play") {
      const liveMatches: OddsMatch[] = [];
      sportsToFetch.forEach((key, index) => {
        const matches = queryResults[index]?.data?.matches || [];
        liveMatches.push(...matches.filter((m) => m.isLive));
      });
      return liveMatches;
    }
    const key = TAB_SPORT_KEY[activeSport] ?? activeSport;
    if (!key) return [];
    const index = sportsToFetch.indexOf(key);
    return queryResults[index]?.data?.matches || [];
  }, [queryResults, activeSport, sportsToFetch]);

  // Dynamically compute the chips list displayed in horizontal bar
  const visibleSportsList = useMemo(() => {
    const list = [...SPORTS_LIST];
    
    // Check if activeSport is not one of the pre-defined ones
    const isPredefined = SPORTS_LIST.some(item => item.id === activeSport);
    if (!isPredefined && activeSport !== "more") {
      // Find the sport info from ODDS_API_SPORTS
      const matchedSport = ODDS_API_SPORTS.find(s => s.apiKey === activeSport);
      if (matchedSport) {
        const Icon = SPORT_ICON_BY_SLUG[matchedSport.slug] || DefaultSportIcon;
        // Insert the extra sport right before the "More →" tab
        const moreIndex = list.findIndex(item => item.id === "more");
        if (moreIndex !== -1) {
          list.splice(moreIndex, 0, {
            id: matchedSport.apiKey,
            label: matchedSport.title,
            icon: Icon
          });
        }
      }
    }
    return list;
  }, [activeSport]);

  // Group sports from database or static fallback for the bottom drawer
  const groupedSports = useMemo(() => {
    const groups = new Map<string, { key: string; title: string; slug: string }[]>();
    
    if (apiSports && apiSports.length > 0) {
      const mappedKeys = new Set<string>(ODDS_API_SPORTS.map((s) => s.apiKey));
      for (const sport of apiSports) {
        if (!mappedKeys.has(sport.key)) continue;
        const mapped = ODDS_API_SPORTS.find(s => s.apiKey === sport.key);
        const slug = mapped?.slug || sport.key.split("_")[0] || "soccer";
        
        const group = sport.group;
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group)!.push({ key: sport.key, title: sport.title, slug });
      }
    } else {
      // Fallback to static list
      for (const sport of ODDS_API_SPORTS) {
        const group = sport.group;
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group)!.push({ key: sport.apiKey, title: sport.title, slug: sport.slug });
      }
    }
    return groups;
  }, [apiSports]);

  const handleSportSelectFromDrawer = (key: string) => {
    setActiveSport(key);
    setShowAllSportsDrawer(false);
  };

  // ── [2] Odds Movement & previousOdds Mapping ──
  const prevOddsRef = useRef<Record<string, number>>({});

  const mappedActiveSportMatches = useMemo(() => {
    return activeSportMatches.map((match) => {
      const homePrev = prevOddsRef.current[match.odds.homeSelectionId || ""];
      const drawPrev = prevOddsRef.current[match.odds.drawSelectionId || ""];
      const awayPrev = prevOddsRef.current[match.odds.awaySelectionId || ""];

      const homePrice = parseFloat(match.odds.home);
      const drawPrice = match.odds.draw ? parseFloat(match.odds.draw) : null;
      const awayPrice = parseFloat(match.odds.away);

      const mappedOdds = {
        home: {
          selectionId: match.odds.homeSelectionId,
          odds: match.odds.home,
          previousOdds: homePrev !== undefined && homePrev !== homePrice ? homePrev : undefined,
          marketName: match.homeTeam,
          marketId: "",
        },
        draw: match.odds.draw ? {
          selectionId: match.odds.drawSelectionId,
          odds: match.odds.draw,
          previousOdds: drawPrev !== undefined && drawPrev !== drawPrice ? drawPrev : undefined,
          marketName: "Draw",
          marketId: "",
        } : null,
        away: {
          selectionId: match.odds.awaySelectionId,
          odds: match.odds.away,
          previousOdds: awayPrev !== undefined && awayPrev !== awayPrice ? awayPrev : undefined,
          marketName: match.awayTeam,
          marketId: "",
        },
      };

      return {
        ...match,
        mappedOdds,
      };
    });
  }, [activeSportMatches]);

  // Keep odds ref updated
  useEffect(() => {
    const newMap = { ...prevOddsRef.current };
    activeSportMatches.forEach((match) => {
      if (match.odds.homeSelectionId) {
        newMap[match.odds.homeSelectionId] = parseFloat(match.odds.home);
      }
      if (match.odds.drawSelectionId && match.odds.draw) {
        newMap[match.odds.drawSelectionId] = parseFloat(match.odds.draw);
      }
      if (match.odds.awaySelectionId) {
        newMap[match.odds.awaySelectionId] = parseFloat(match.odds.away);
      }
    });
    prevOddsRef.current = newMap;
  }, [activeSportMatches]);

  const activeSportKey = TAB_SPORT_KEY[activeSport] ?? activeSport;
  const activeSportIndex = sportsToFetch.indexOf(activeSportKey);
  const isSportLoading = activeSportIndex !== -1 ? queryResults[activeSportIndex]?.isLoading : false;

  const groupedMatches = useMemo(() => {
    const groups: Record<string, typeof mappedActiveSportMatches> = {};
    for (const m of mappedActiveSportMatches) {
      const title = m.sportTitle || "Other Matches";
      if (!groups[title]) {
        groups[title] = [];
      }
      groups[title].push(m);
    }
    return Object.entries(groups);
  }, [mappedActiveSportMatches]);

  const liveCount = (activeSport === "in-play" ? totalLiveCount : (TAB_SPORT_KEY[activeSport] ? liveCounts[TAB_SPORT_KEY[activeSport]!] : 0)) || 0;

  const handleFeaturedScroll = () => {
    if (featuredScrollRef.current) {
      const { scrollLeft, clientWidth } = featuredScrollRef.current;
      setActiveFeaturedCard(Math.round(scrollLeft / clientWidth));
    }
  };

  const handleOddsClick = (match: OddsMatch, market: "home" | "draw" | "away") => {
    const selectionId =
      market === "home" ? match.odds.homeSelectionId
      : market === "draw" ? match.odds.drawSelectionId
      : match.odds.awaySelectionId;
    const oddsValue =
      market === "home" ? match.odds.home
      : market === "draw" ? (match.odds.draw ?? "")
      : match.odds.away;
    if (!selectionId || !oddsValue || oddsValue === "—") return;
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
    <div className="bg-[#F5F7FA] min-h-[calc(100vh-112px)] flex flex-col text-[#0D1117] relative">

      {/* ── [1] SPORT QUICK-SELECT CHIPS WITH LIVE COUNTS (Fixed More Button) ── */}
      <div className="fixed top-[56px] left-0 right-0 z-30 h-[88px] bg-white border-b border-[#E8ECF0] flex items-center overflow-hidden">
        {/* Scrollable list of sports */}
        <div className="flex-1 h-full overflow-x-auto scrollbar-hidden flex">
          {visibleSportsList.filter(s => s.id !== "more").map((sport) => {
            const isActive = activeSport === sport.id;
            const key = TAB_SPORT_KEY[sport.id] ?? sport.id;
            const count = (sport.id === "in-play" ? totalLiveCount : (key ? liveCounts[key] : 0)) || 0;

            return (
              <button
                key={sport.id}
                onClick={() => setActiveSport(sport.id)}
                className={cn(
                  "flex flex-col items-center justify-center min-w-[76px] px-2 h-full transition-all border-b-[3px] select-none cursor-pointer relative",
                  isActive
                    ? "border-[#F26522] text-[#F26522]"
                    : "border-transparent text-[#94A3B8]"
                )}
              >
                <div className="relative mb-1.5 flex items-center justify-center">
                  <sport.icon size={26} className={isActive ? "text-[#F26522]" : "text-[#94A3B8]"} />
                  {count > 0 && (
                    <span className="absolute -top-1 -right-3 bg-[#16A34A] text-white text-[9px] font-mono font-bold px-1 rounded-full border border-white leading-none shrink-0 z-10">
                      {count}
                    </span>
                  )}
                </div>
                <span className={cn(
                  "text-[10px] font-semibold leading-none text-center truncate w-full px-0.5",
                  isActive ? "text-[#F26522]" : "text-[#4A5568]"
                )}>
                  {sport.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Fixed More Button on the right */}
        {(() => {
          const moreSport = SPORTS_LIST.find(s => s.id === "more")!;
          const isMoreActive = activeSport === "more" || !SPORTS_LIST.some(item => item.id === activeSport);
          
          return (
            <button
              onClick={() => setShowAllSportsDrawer(true)}
              className={cn(
                "shrink-0 w-[72px] h-full flex flex-col items-center justify-center border-b-[3px] border-l border-[#E8ECF0] select-none cursor-pointer bg-white shadow-[-6px_0_10px_-3px_rgba(0,0,0,0.06)] z-10 transition-all",
                isMoreActive ? "border-[#F26522] text-[#F26522]" : "border-transparent text-[#94A3B8]"
              )}
            >
              <div className="relative mb-1.5 flex items-center justify-center">
                <moreSport.icon size={26} className={isMoreActive ? "text-[#F26522]" : "text-[#94A3B8]"} />
                <span className="absolute -top-1 -right-2 bg-[#DC2626] w-2 h-2 rounded-full border border-white" />
              </div>
              <span className={cn(
                "text-[10px] font-bold leading-none text-center w-full",
                isMoreActive ? "text-[#F26522]" : "text-[#4A5568]"
              )}>
                More
              </span>
            </button>
          );
        })()}
      </div>

      {/* Spacer to prevent content from shifting under the fixed sports selection bar on mobile */}
      <div className="h-[88px] shrink-0" />

      {/* ── [1.5] HERO BANNER (SLIDING CAROUSEL) ── */}
      <div className="px-3 pt-3 shrink-0">
        <HeroBanner />
      </div>

      {/* ── [1.6] FEATURED FOOTBALL MATCHES ── */}
      <div className="px-3 shrink-0">
        <FeaturedMatches />
      </div>

      {/* ── [2] LIVE NOW STRIP ── */}
      {liveCount > 0 && (
        <Link
          href="/live"
          className="h-10 bg-[#16A34A]/[0.08] border-b border-[#E8ECF0] flex items-center justify-between px-4 select-none cursor-pointer shrink-0"
        >
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] animate-pulse" />
            <span className="text-xs font-semibold text-[#16A34A]">
              {liveCount} {liveCount === 1 ? "match" : "matches"} LIVE now
            </span>
          </div>
          <span className="text-xs font-semibold text-[#0255F8]">Watch →</span>
        </Link>
      )}

      {/* ── [3] ACTIVE SPORT LEAGUES & MATCHES ── */}
      <div className="flex-1 px-3 pb-6">
        {/* Loading state */}
        {isSportLoading && (
          <div className="space-y-6 mt-4">
            {[...Array(2)].map((_, idx) => (
              <div key={idx} className="animate-pulse">
                <div className="h-5 bg-[#F0F4FF] rounded w-40 mb-3" />
                <div className="bg-white border border-[#E8ECF0] rounded-xl overflow-hidden shadow-sm divide-y divide-[#E8ECF0]">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="h-14 bg-white p-3" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty state */}
        {!isSportLoading && groupedMatches.length === 0 && (
          <div className="bg-white border border-[#E8ECF0] rounded-xl py-12 text-center shadow-sm mt-4">
            <p className="text-sm text-[#94A3B8]">
              No matches available for this sport right now.
            </p>
          </div>
        )}

        {/* League blocks */}
        {!isSportLoading && groupedMatches.map(([leagueName, leagueMatches]) => {
          return (
            <section key={leagueName} className="mb-6">
              {/* League Header */}
              <div className="flex items-center justify-between mt-6 mb-3">
                <div className="flex items-center gap-2">
                  <Globe size={16} className="text-[#2B3990]" />
                  <h3 className="text-sm font-heading font-extrabold text-[#0D1117] uppercase tracking-wide">
                    {leagueName}
                  </h3>
                </div>
                <Link
                  href={`/sports`}
                  className="text-xs font-semibold text-[#0255F8] flex items-center gap-0.5"
                >
                  View all →
                </Link>
              </div>

              {/* League Matches */}
              <div className="space-y-0">
                {leagueMatches.map((match) => (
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
                    odds={match.mappedOdds}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* ── MOBILE ALL SPORTS DRAWER (BOTTOM SHEET) ── */}
      {showAllSportsDrawer && (
        <div
          className="fixed inset-0 bg-black/60 z-[60] transition-opacity duration-300 cursor-pointer"
          onClick={() => setShowAllSportsDrawer(false)}
        />
      )}
      <div
        className={cn(
          "fixed bottom-0 left-0 right-0 z-[60] bg-white rounded-t-2xl border-t border-[#E8ECF0] overflow-hidden transition-all duration-300 ease-out flex flex-col max-h-[85vh]",
          showAllSportsDrawer ? "translate-y-0" : "translate-y-full"
        )}
      >
        {/* Pull handle indicator */}
        <div className="flex justify-center pt-2 pb-1 cursor-pointer select-none" onClick={() => setShowAllSportsDrawer(false)}>
          <div className="w-10 h-1 bg-slate-300 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#E8ECF0]">
          <h3 className="text-sm font-heading font-extrabold text-[#0D1117]">All Categories</h3>
          <button
            onClick={() => setShowAllSportsDrawer(false)}
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 border-0 bg-transparent cursor-pointer flex items-center justify-center"
          >
            <X size={16} />
          </button>
        </div>

        {/* Sports list scrollable grid */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Custom Crash / Instant Games category at top if mapped */}
          <div className="space-y-2">
            <h4 className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
              ⚡ Popular Games
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/casino?type=CRASH"
                onClick={() => setShowAllSportsDrawer(false)}
                className="flex items-center gap-2.5 p-3 rounded-xl border border-[#E8ECF0] bg-slate-50 text-[#0D1117] active:scale-[0.98] transition-all hover:bg-slate-100"
              >
                <span className="text-lg">✈️</span>
                <span className="text-[11px] font-bold">Aviator</span>
              </Link>
              <Link
                href="/casino"
                onClick={() => setShowAllSportsDrawer(false)}
                className="flex items-center gap-2.5 p-3 rounded-xl border border-[#E8ECF0] bg-slate-50 text-[#0D1117] active:scale-[0.98] transition-all hover:bg-slate-100"
              >
                <span className="text-lg">🎰</span>
                <span className="text-[11px] font-bold">Casino Lobby</span>
              </Link>
            </div>
          </div>

          {/* Grouped sports */}
          {Array.from(groupedSports.entries()).map(([groupName, sports]) => (
            <div key={groupName} className="space-y-2">
              <h4 className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                {groupName}
              </h4>
              <div className="grid grid-cols-2 gap-2">
                {sports.map((sport) => {
                  const Icon = SPORT_ICON_BY_SLUG[sport.slug] || DefaultSportIcon;
                  const isCurrentActive = activeSport === sport.key;

                  return (
                    <button
                      key={sport.key}
                      onClick={() => handleSportSelectFromDrawer(sport.key)}
                      className={cn(
                        "flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all active:scale-[0.98] cursor-pointer",
                        isCurrentActive
                          ? "border-[#F26522] bg-[#F26522]/[0.03] text-[#F26522]"
                          : "border-[#E8ECF0] hover:bg-slate-50 text-slate-700 bg-white"
                      )}
                    >
                      <Icon size={18} className={isCurrentActive ? "text-[#F26522]" : "text-slate-500"} />
                      <span className="text-[11px] font-bold truncate">{sport.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Featured card odds column ── */
function FeaturedOddsColumn({ label, value, isSelected, onClick, previousOdds }: {
  label: string; value: string; isSelected: boolean; onClick: () => void; previousOdds?: number;
}) {
  return (
    <OddsButton
      variant="featured"
      displayLabel={label}
      odds={value}
      onClick={onClick}
      previousOdds={previousOdds}
    />
  );
}
