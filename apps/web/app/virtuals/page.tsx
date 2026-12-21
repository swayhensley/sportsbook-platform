"use client";

import { useQuery } from "@tanstack/react-query";
import PageShell from "@/components/layout/PageShell";
import GameCard from "@/components/shared/GameCard";
import { api } from "@/lib/api";
import type { ApiResponse, CasinoGameItem } from "@repo/shared";

export default function VirtualsPage() {
  const { data: gamesRes, isLoading: gamesLoading } = useQuery({
    queryKey: ["games-catalog", "VIRTUAL"],
    queryFn: () =>
      api.get<ApiResponse<CasinoGameItem[]>>("/games", {
        type: "VIRTUAL",
        limit: 100,
        offset: 0,
      }),
  });

  const games = gamesRes?.data || [];

  return (
    <PageShell>
      <div className="mb-8">
        <h1 className="text-xl font-heading font-semibold text-text mb-1">Virtual Sports</h1>
        <p className="text-[13px] text-text-muted">
          Fast-paced virtual sports and simulated leagues with results around the clock.
        </p>
      </div>

      {gamesLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="aspect-[3/4] rounded-xl bg-card border border-border/40 animate-pulse flex flex-col justify-end p-3 gap-2">
              <div className="h-4 bg-surface-elevated rounded w-3/4" />
              <div className="h-3 bg-surface-elevated rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : games.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {games.map((game) => (
            <GameCard
              key={game.slug}
              name={game.name}
              slug={game.slug}
              thumbnailUrl={game.thumbnailUrl}
              providerName={game.providerName}
              gameType={game.type}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center bg-card rounded-2xl border border-border-subtle">
          <span className="text-4xl mb-4">🏇</span>
          <h3 className="text-sm font-semibold text-text mb-1">No Virtual Games Available</h3>
          <p className="text-xs text-text-muted max-w-xs">
            There are currently no virtual sports configured in the database seed.
          </p>
        </div>
      )}
    </PageShell>
  );
}
