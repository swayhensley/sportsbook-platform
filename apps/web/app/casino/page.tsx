"use client";

import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import PageShell from "@/components/layout/PageShell";
import GameCard from "@/components/shared/GameCard";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth.store";
import type { ApiResponse, GameCategory, GameProvider, CasinoGameItem } from "@repo/shared";

const PROVIDER_ICONS: Record<string, string> = {
  "pragmatic-play": "🎰",
  "pg-soft": "📱",
  "cq9": "🐉",
  "booongo": "🏺",
  "jili": "💥",
  "habanero": "🌶️",
  "hacksaw": "🪓",
  "spribe": "✈️",
  "palace": "🏰",
};

const getProviderIcon = (slug: string) => {
  if (slug.startsWith("palace-")) return "🏰";
  return PROVIDER_ICONS[slug] || "🎮";
};

export default function CasinoPage() {
  const router = useRouter();
  const { isAuthenticated, balance } = useAuthStore();

  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>(" "); // starts with space or empty
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Set search query initially to empty string
  useEffect(() => {
    setSearchQuery("");
  }, []);

  // Debounce search query to prevent excessive api hits
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Fetch categories list
  const { data: categoriesRes } = useQuery({
    queryKey: ["games-categories"],
    queryFn: () => api.get<ApiResponse<GameCategory[]>>("/games/categories"),
  });

  // Fetch providers list
  const { data: providersRes } = useQuery({
    queryKey: ["games-providers"],
    queryFn: () => api.get<ApiResponse<GameProvider[]>>("/games/providers"),
  });

  // Fetch games list matching filters
  const { data: gamesRes, isLoading: gamesLoading } = useQuery({
    queryKey: ["games-catalog", selectedCategory, selectedProvider, debouncedSearch],
    queryFn: () =>
      api.get<ApiResponse<CasinoGameItem[]>>("/games", {
        type: selectedCategory === "ALL" ? undefined : selectedCategory,
        provider: selectedProvider || undefined,
        search: debouncedSearch || undefined,
        limit: 100,
        offset: 0,
      }),
  });

  // Crash & Aviator strip — same /games endpoint, filtered to the CRASH type.
  // Shown only on the unfiltered "All Games" view so it sits above the grid
  // without duplicating an active filter.
  const { data: crashRes } = useQuery({
    queryKey: ["games-catalog-crash-strip"],
    queryFn: () =>
      api.get<ApiResponse<CasinoGameItem[]>>("/games", { type: "CRASH", limit: 8 }),
  });

  const categories = categoriesRes?.data || [];
  const providers = providersRes?.data || [];
  const games = gamesRes?.data || [];
  const crashGames = crashRes?.data || [];
  const showCrashStrip =
    selectedCategory === "ALL" && !selectedProvider && !debouncedSearch && crashGames.length > 0;

  // Reconstruct an "All" option containing total count from categories
  const totalCount = categories.reduce((acc, cat) => acc + cat.count, 0);
  const allCategory: GameCategory = {
    type: "ALL" as any,
    label: "All Games",
    icon: "🎰",
    count: totalCount,
  };
  const categoryTabs = [allCategory, ...categories];

  const parsedBalance = balance ? Number(balance) : 0;
  const isLowBalance = isAuthenticated && parsedBalance < 20;

  return (
    <PageShell>
      <div className="mb-8">
        <h1 className="text-xl font-heading font-semibold text-text mb-1">Casino Lobby</h1>
        <p className="text-[13px] text-text-muted">
          Crash games, slots, live casino, and virtuals from world-class providers.
        </p>
      </div>

      {/* Minimum Balance Warning Notice */}
      {isLowBalance && (
        <div className="mb-6 p-4 rounded-xl bg-yellow-500/10 border border-yellow-500/20 text-yellow-500 flex items-start gap-3 shadow-sm transition-all duration-200">
          <span className="text-base mt-0.5">⚠️</span>
          <div>
            <h4 className="text-xs font-semibold">Low Balance Warning</h4>
            <p className="text-[11px] text-yellow-500/80 mt-0.5">
              Your available balance is KES {parsedBalance.toFixed(2)}. A minimum of KES 20.00 is required to launch casino games. Please top up your wallet to start playing.
            </p>
          </div>
        </div>
      )}

      {/* Category Navigation Tabs */}
      <div className="flex gap-1.5 mb-6 overflow-x-auto scrollbar-hidden pb-1 border-b border-border-subtle">
        {categoryTabs.map((cat) => {
          const isActive = selectedCategory === cat.type;
          return (
            <button
              key={cat.type}
              onClick={() => setSelectedCategory(cat.type)}
              className={cn(
                "flex items-center gap-1.5 px-4 py-2 border-b-2 font-medium text-[13px] whitespace-nowrap transition-all duration-200",
                isActive
                  ? "border-primary text-primary bg-primary/5"
                  : "border-transparent text-text-secondary hover:text-text hover:bg-surface-elevated"
              )}
            >
              <span className="text-sm">{cat.icon}</span>
              {cat.label}
              <span className={cn(
                "text-[11px] font-mono ml-0.5",
                isActive ? "text-primary/70" : "text-text-disabled"
              )}>
                ({cat.count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Search Bar + Provider Filter Pills */}
      <div className="flex flex-col md:flex-row gap-3 mb-8">
        {/* Interactive Search Bar */}
        <div className="relative flex-1">
          <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search games..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 text-xs rounded-lg bg-card border border-border text-text placeholder-text-muted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all duration-200"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-text-disabled hover:text-text-secondary"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* Provider Pills */}
        <div className="flex gap-1.5 overflow-x-auto scrollbar-hidden pb-1 max-w-full md:max-w-[50%]">
          <button
            onClick={() => setSelectedProvider(null)}
            className={cn(
              "flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all duration-200",
              selectedProvider === null
                ? "bg-primary/15 text-primary border border-primary/30"
                : "bg-card border border-border text-text-muted hover:text-text hover:bg-surface-elevated"
            )}
          >
            🎮 All Providers
          </button>
          {providers.map((p) => {
            const isSelected = selectedProvider === p.slug;
            return (
              <button
                key={p.id}
                onClick={() => setSelectedProvider(isSelected ? null : p.slug)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all duration-200",
                  isSelected
                    ? "bg-primary/15 text-primary border border-primary/30"
                    : "bg-card border border-border text-text-muted hover:text-text hover:bg-surface-elevated"
                )}
              >
                <span>{getProviderIcon(p.slug)}</span>
                {p.name} ({p.gameCount})
              </button>
            );
          })}
        </div>
      </div>

      {/* Crash & Aviator strip — one hierarchy layer above the All Games grid */}
      {showCrashStrip && (
        <section className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="text-lg">🚀</span>
              <h2 className="text-base font-heading font-semibold text-text">Crash &amp; Aviator</h2>
              <span className="text-[11px] font-mono tabular-nums text-text-disabled">
                ({crashGames.length})
              </span>
            </div>
            <button
              onClick={() => setSelectedCategory("CRASH")}
              className="text-xs font-medium text-primary hover:text-primary-light transition-colors"
            >
              View all →
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {crashGames.map((game) => (
              <GameCard
                key={game.slug}
                name={game.name}
                slug={game.slug}
                thumbnailUrl={game.thumbnailUrl}
                providerName={game.providerName}
                gameType={game.type}
                providerSlug={game.providerSlug}
                onClick={() => router.push(`/casino/${game.slug}`)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Main Grid Content */}
      {gamesLoading ? (
        /* Loading skeleton grids */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div key={idx} className="aspect-[3/4] rounded-xl bg-card border border-border/40 animate-pulse flex flex-col justify-end p-3 gap-2">
              <div className="h-4 bg-surface-elevated rounded w-3/4" />
              <div className="h-3 bg-surface-elevated rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : games.length > 0 ? (
        /* Game Cards Render */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {games.map((game) => (
            <GameCard
              key={game.slug}
              name={game.name}
              slug={game.slug}
              thumbnailUrl={game.thumbnailUrl}
              providerName={game.providerName}
              gameType={game.type}
              providerSlug={game.providerSlug}
              onClick={() => router.push(`/casino/${game.slug}`)}
            />
          ))}
        </div>
      ) : (
        /* Empty State */
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center bg-card rounded-2xl border border-border-subtle">
          <span className="text-4xl mb-4">🎰</span>
          <h3 className="text-sm font-semibold text-text mb-1">No Games Found</h3>
          <p className="text-xs text-text-muted max-w-xs">
            Try adjusting your search query, selecting another category, or choosing a different provider.
          </p>
        </div>
      )}
    </PageShell>
  );
}
