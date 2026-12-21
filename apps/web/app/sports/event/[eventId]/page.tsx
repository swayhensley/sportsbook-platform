"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import { api } from "@/lib/api";
import { useBetSlipStore } from "@/store/betSlip.store";
import type { CompiledEvent, CompiledMarket, CompiledOdds } from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Lock, TrendingUp, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { isGradedMarket, getMarketType } from "@/lib/markets";
import OddsButton from "@/components/betting/OddsButton";

export default function EventDetailsPage() {
  const params = useParams();
  const eventId = params.eventId as string;
  const router = useRouter();

  const betSlipStore = useBetSlipStore();

  // ── [1] TanStack Query Migration ──
  const { data: eventOddsRaw, isLoading: loading, error, refetch } = useQuery<CompiledEvent>({
    queryKey: ["event-odds", eventId],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; odds: CompiledEvent }>(`/events/${eventId}/odds`);
      if (res && res.odds) {
        return res.odds;
      }
      throw new Error("Invalid response payload");
    },
    refetchInterval: 5000, // Poll every 5 seconds for live odds updates
    enabled: !!eventId,
  });

  // ── [2] Odds Movement & previousOdds Calculation ──
  const prevOddsRef = useRef<Record<string, number>>({});

  const eventOdds = useMemo(() => {
    if (!eventOddsRaw) return null;

    const markets = eventOddsRaw.markets.map((m) => {
      const selections = m.selections.map((sel) => {
        const currentPrice = parseFloat(sel.compiledOdds);
        const prevPrice = prevOddsRef.current[sel.selectionId];
        
        return {
          ...sel,
          previousOdds: prevPrice !== undefined && prevPrice !== currentPrice ? prevPrice : undefined,
        };
      });
      return { ...m, selections };
    });

    return { ...eventOddsRaw, markets };
  }, [eventOddsRaw]);

  // Update previous odds cache after render
  useEffect(() => {
    if (eventOddsRaw) {
      const newOddsMap = { ...prevOddsRef.current };
      eventOddsRaw.markets.forEach((m) => {
        m.selections.forEach((sel) => {
          newOddsMap[sel.selectionId] = parseFloat(sel.compiledOdds);
        });
      });
      prevOddsRef.current = newOddsMap;
    }
  }, [eventOddsRaw]);

  // ── [3] Sticky Header Scroll Logic ──
  const [isSticky, setIsSticky] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 220) {
        setIsSticky(true);
      } else {
        setIsSticky(false);
      }
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // ── [4] Accordion Collapsible Markets ──
  const [expandedMarkets, setExpandedMarkets] = useState<Record<string, boolean>>({});
  const [initializedExpand, setInitializedExpand] = useState(false);

  useEffect(() => {
    if (eventOdds?.markets && !initializedExpand) {
      const initial: Record<string, boolean> = {};
      eventOdds.markets.forEach((m) => {
        const type = getMarketType(m);
        // By default, popular/graded ones are expanded, and specialized ones are collapsed
        initial[m.marketId] = type === "ONE_X_TWO" || type === "OVER_UNDER" || type === "BTTS" || type === "DOUBLE_CHANCE";
      });
      setExpandedMarkets(initial);
      setInitializedExpand(true);
    }
  }, [eventOdds?.markets, initializedExpand]);

  const toggleMarket = (marketId: string) => {
    setExpandedMarkets((prev) => ({
      ...prev,
      [marketId]: !prev[marketId],
    }));
  };

  // ── [5] Market Category Tabs ──
  const [activeTab, setActiveTab] = useState<"all" | "popular" | "handicaps">("all");

  const filteredMarkets = useMemo(() => {
    if (!eventOdds?.markets) return [];
    return eventOdds.markets.filter((m) => {
      const type = getMarketType(m);
      if (activeTab === "popular") {
        return type === "ONE_X_TWO" || type === "OVER_UNDER" || type === "BTTS" || type === "DOUBLE_CHANCE";
      }
      if (activeTab === "handicaps") {
        return type === "ASIAN_HANDICAP" || type === "EUROPEAN_HANDICAP";
      }
      return true;
    });
  }, [eventOdds?.markets, activeTab]);

  const gradedMarkets = useMemo(() => filteredMarkets.filter((m) => isGradedMarket(m)), [filteredMarkets]);
  const lockedMarkets = useMemo(() => filteredMarkets.filter((m) => !isGradedMarket(m)), [filteredMarkets]);

  const h2hMarket = useMemo(() => {
    return eventOdds?.markets.find((m) => getMarketType(m) === "ONE_X_TWO");
  }, [eventOdds?.markets]);

  const handleOddsClick = (market: CompiledMarket, selection: CompiledOdds) => {
    if (!isGradedMarket(market)) return;

    const type = getMarketType(market);
    const selectionNameLower = selection.selectionName.toLowerCase();
    
    let marketType: any = "home";
    if (type === "OVER_UNDER") {
      marketType = selectionNameLower.includes("over") ? "over" : "under";
    } else if (type === "BTTS") {
      marketType = selectionNameLower.includes("yes") ? "yes" : "no";
    } else if (type === "DOUBLE_CHANCE") {
      if (selectionNameLower.includes("draw")) {
        marketType = selectionNameLower.includes("home") ? "home_or_draw" : "draw_or_away";
      } else {
        marketType = "home_or_away";
      }
    } else if (type === "ONE_X_TWO") {
      if (selectionNameLower === "draw") {
        marketType = "draw";
      } else if (eventOdds?.awayTeam && selectionNameLower === eventOdds.awayTeam.toLowerCase()) {
        marketType = "away";
      } else {
        marketType = "home";
      }
    } else {
      marketType = selectionNameLower;
    }

    betSlipStore.addSelection({
      selectionId: selection.selectionId,
      eventId: eventOdds?.eventId || "",
      homeTeam: eventOdds?.homeTeam || "Home",
      awayTeam: eventOdds?.awayTeam || "Away",
      league: eventOdds?.competitionName || eventOdds?.sportKey || "League",
      market: marketType,
      marketName: market.marketName,
      odds: parseFloat(selection.compiledOdds),
      isLive: eventOdds?.status === "LIVE",
    });
  };

  const isSelected = (selectionId: string) => {
    return betSlipStore.selections.some((s: any) => s.selectionId === selectionId);
  };

  if (loading) {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center py-32">
          <Loader2 className="w-8 h-8 text-primary animate-spin mb-3" />
          <p className="text-xs text-text-muted">Loading odds catalog...</p>
        </div>
      </PageShell>
    );
  }

  if (error || !eventOdds) {
    const errorMsg = error instanceof Error ? error.message : "Odds feed unavailable.";
    return (
      <PageShell>
        <div className="text-center py-24 px-6">
          <p className="text-red-500 mb-4 font-semibold text-sm">Failed to fetch event odds</p>
          <p className="text-text-muted text-xs mb-6 max-w-sm mx-auto">{errorMsg}</p>
          <div className="flex justify-center gap-3">
            <button onClick={() => refetch()} className="btn-primary px-5 py-2 rounded-full text-xs font-semibold bg-orange text-white">
              Try Again
            </button>
            <Link href="/sports" className="btn-ghost border border-border-subtle px-5 py-2 rounded-full text-xs text-text">
              Back to Sports
            </Link>
          </div>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      {/* Sticky Condensed Header */}
      <div className={cn(
        "fixed top-[56px] left-0 right-0 z-30 bg-card border-b border-border-subtle/80 py-2.5 px-4 flex items-center justify-between transition-all duration-250 shadow-sm",
        isSticky ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0 pointer-events-none"
      )}>
        <div className="flex items-center gap-4 w-full max-w-7xl mx-auto">
          <Link href="/sports" className="p-1.5 rounded-lg bg-page border border-border-subtle text-text hover:text-primary transition-colors">
            <ArrowLeft size={14} />
          </Link>
          <div className="flex-1 flex items-center justify-between min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-text truncate max-w-[120px] sm:max-w-none">{eventOdds.homeTeam}</span>
              <span className="text-[10px] font-bold text-primary font-mono bg-primary/10 px-1.5 py-0.5 rounded leading-none shrink-0">VS</span>
              <span className="text-xs font-bold text-text truncate max-w-[120px] sm:max-w-none">{eventOdds.awayTeam}</span>
            </div>
            <span className="text-[10px] text-text-muted truncate ml-4 font-medium hidden sm:inline">
              {eventOdds.competitionName}
            </span>
          </div>
        </div>
      </div>

      {/* ── Breadcrumb & Title ── */}
      <div className="mb-6 flex items-center gap-3">
        <Link href="/sports" className="p-2 rounded-lg bg-card border border-border-subtle text-text-secondary hover:text-text transition-colors">
          <ArrowLeft size={16} />
        </Link>
        <div>
          <span className="text-[10px] font-semibold text-primary/75 uppercase tracking-wider leading-none block">
            {eventOdds.competitionName || eventOdds.sportKey.replace(/_/g, " ")}
          </span>
          <h1 className="text-base font-heading font-semibold text-text mt-0.5 leading-tight">
            {eventOdds.eventName}
          </h1>
        </div>
      </div>

      {/* ── Match Info Billboard ── */}
      <div className="bg-card border border-border-subtle rounded-xl p-6 mb-6 flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden">
        <div className="flex items-center gap-8 z-10 w-full md:w-auto justify-around md:justify-start">
          <div className="text-right">
            <span className="text-sm font-semibold text-text block">{eventOdds.homeTeam}</span>
            <span className="text-[10px] text-text-muted">Home</span>
          </div>
          <div className="flex flex-col items-center">
            {eventOdds.status === "LIVE" ? (
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-green/10 border border-green/20">
                <span className="w-1.5 h-1.5 rounded-full bg-green animate-pulse" />
                <span className="text-[10px] font-bold text-green uppercase tracking-wider">LIVE</span>
              </div>
            ) : (
              <span className="text-xs font-semibold text-primary">VS</span>
            )}
            <span className="text-[10px] font-mono text-text-muted mt-2">
              {new Date(eventOdds.startsAt).toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", hour12: false })}
            </span>
          </div>
          <div className="text-left">
            <span className="text-sm font-semibold text-text block">{eventOdds.awayTeam}</span>
            <span className="text-[10px] text-text-muted">Away</span>
          </div>
        </div>

        <div className="text-center md:text-right z-10 w-full md:w-auto border-t md:border-t-0 border-border-subtle/40 pt-4 md:pt-0">
          <span className="text-[11px] text-text-muted block">Kickoff Date</span>
          <span className="text-xs font-mono font-medium text-text mt-1 block">
            {new Date(eventOdds.startsAt).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
          </span>
        </div>
      </div>

      {/* ── Sub-tabs / Market Category Filter ── */}
      <div className="flex border-b border-border-subtle mb-6 gap-6">
        {(["all", "popular", "handicaps"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              "pb-3 text-xs font-semibold uppercase tracking-wider transition-all border-b-2 -mb-[2px] capitalize",
              activeTab === tab
                ? "border-primary text-primary"
                : "border-transparent text-text-muted hover:text-text"
            )}
          >
            {tab} markets
          </button>
        ))}
      </div>

      <div className="space-y-4 max-w-4xl mx-auto">
        {/* Markets Catalog */}
        <div className="space-y-4">
          <h2 className="text-[12px] font-heading font-semibold text-white/50 uppercase tracking-widest border-b border-border-subtle pb-2">
            Available Markets
          </h2>

          {gradedMarkets.length === 0 && lockedMarkets.length === 0 && (
            <div className="text-center py-10 bg-card border border-border-subtle rounded-xl">
              <p className="text-xs text-text-muted">No matches found under this tab.</p>
            </div>
          )}

          {gradedMarkets.map((market) => {
            const isExpanded = expandedMarkets[market.marketId] !== false;
            const marketType = getMarketType(market);

            // Determine specialized columns count
            let gridColsClass = "grid-cols-3";
            if (marketType === "OVER_UNDER" || marketType === "BTTS" || marketType === "ASIAN_HANDICAP" || market.selections.length === 2) {
              gridColsClass = "grid-cols-2";
            }

            return (
              <div key={market.marketId} className="bg-card border border-border-subtle rounded-xl overflow-hidden" data-testid={`market-section-${market.marketId}`}>
                {/* Accordion Toggle Header */}
                <button
                  onClick={() => toggleMarket(market.marketId)}
                  className="w-full flex items-center justify-between p-4 hover:bg-page/40 transition-colors text-left focus:outline-none border-0"
                >
                  <span className="text-xs font-bold text-text flex items-center gap-2">
                    <TrendingUp size={14} className="text-primary shrink-0" /> {market.marketName}
                  </span>
                  {isExpanded ? <ChevronUp size={16} className="text-text-muted" /> : <ChevronDown size={16} className="text-text-muted" />}
                </button>

                {/* Collapsible Content */}
                <div className={cn(
                  "p-4 border-t border-border-subtle bg-page/10 transition-all duration-200",
                  isExpanded ? "block" : "hidden"
                )}>
                  <div className={cn("grid gap-3", gridColsClass)}>
                    {market.selections.map((sel) => (
                      <OddsButton
                        key={sel.selectionId}
                        selectionId={sel.selectionId}
                        marketId={market.marketId}
                        marketName={market.marketName}
                        eventId={eventOdds.eventId}
                        eventName={eventOdds.eventName}
                        odds={sel.compiledOdds}
                        previousOdds={sel.previousOdds}
                        label={sel.selectionName}
                        suspended={false}
                        disabled={false}
                        isLive={eventOdds.status === "LIVE"}
                        className="bg-card hover:bg-primary/[0.04]"
                        data-testid={`graded-selection-${sel.selectionId}`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}

          {lockedMarkets.length > 0 && (
            <div className="bg-card border border-border-subtle rounded-xl p-5 space-y-4">
              <h3 className="text-xs font-semibold text-text-body mb-2 flex items-center gap-1.5 select-none">
                <Lock size={14} className="text-text-muted" /> Locked markets
                <span className="text-[10px] font-medium text-text-muted normal-case">
                  (coming soon)
                </span>
              </h3>
              <div className="divide-y divide-border-subtle/30">
                {lockedMarkets.map((market) => (
                  <div key={market.marketId} className="flex items-center justify-between py-4 first:pt-0 last:pb-0">
                    <span className="text-xs font-semibold text-text-muted">
                      {market.marketName}
                    </span>
                    <div className="flex gap-3">
                      {market.selections.map((sel) => (
                        <button
                          key={sel.selectionId}
                          type="button"
                          disabled
                          aria-disabled="true"
                          aria-label={`${sel.selectionName} — locked, not yet available`}
                          data-testid={`locked-selection-${sel.selectionId}`}
                          className="w-28 h-9 rounded-lg border border-border-subtle bg-page/30 flex items-center justify-between px-3 font-mono text-xs text-text-disabled cursor-not-allowed select-none"
                        >
                          <span className="truncate">{sel.selectionName.split(" ")[0]}</span>
                          <Lock size={12} className="text-text-disabled shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
