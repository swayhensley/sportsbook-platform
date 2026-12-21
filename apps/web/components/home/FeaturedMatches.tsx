"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pin } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import ShirtIcon from "@/components/shared/ShirtIcon";
import OddsButton from "@/components/betting/OddsButton";
import GameCard from "@/components/shared/GameCard";
import Image from "next/image";
import { useBetSlipStore } from "@/store/betSlip.store";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { OddsMatch } from "@repo/shared";

type OddsResponse = {
  matches: OddsMatch[];
  sport: { key: string; title: string } | null;
  requestsRemaining: number;
  lastUpdated: string;
};

const FEATURED_SPORT_KEYS = [
  "soccer_fifa_world_cup",
  "soccer_conmebol_copa_libertadores",
  "soccer_epl",
  "soccer_spain_la_liga",
];

const FEATURED_GAMES = [
  { name: "Aviator", slug: "aviator", providerName: "Spribe", gameType: "CRASH", thumbnailUrl: "/assets/games/aviator.png" },
  { name: "100 Super Hot", slug: "100-super-hot", providerName: "Amusnet", gameType: "SLOT", thumbnailUrl: "/assets/games/100-super-hot.png" },
  { name: "3 Carts of Gold", slug: "3-carts-of-gold", providerName: "Playson", gameType: "SLOT", thumbnailUrl: "/assets/games/3-carts-of-gold.png" },
  { name: "10 Burning Heart", slug: "p24-533", providerName: "Amusnet", gameType: "SLOT", thumbnailUrl: "https://cdn.aesgamingasia.com/game_pic/amusnet/main/533.jpg" },
  { name: "100 Golden Coins: Reel", slug: "p24-5170", providerName: "Amusnet", gameType: "SLOT", thumbnailUrl: "https://cdn.aesgamingasia.com/game_pic/amusnet/main/5170.jpg" },
  { name: "3 Buzzing Wilds", slug: "p1-vs20wildparty", providerName: "Pragmatic Play", gameType: "SLOT", thumbnailUrl: "https://cdn.aesgamingasia.com/game_pic/pp/en/main/vs20wildparty/vs20wildparty_584x438_NB.jpg" },
];


const AUTO_ADVANCE_MS = 6000;
function formatTime(commenceTime: string): { dateText: string; timeText: string; startsInText: string } {
  const date = new Date(commenceTime);
  const now = new Date();
  const diffMs = date.getTime() - now.getTime();
  const hours = date.getHours().toString().padStart(2, "0");
  const mins = date.getMinutes().toString().padStart(2, "0");
  const timeText = `${hours}:${mins}`;

  if (diffMs <= 0) return { dateText: "LIVE", timeText, startsInText: "LIVE NOW" };

  const diffMins = Math.floor(diffMs / 60_000);
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffDays === 0) {
    const h = Math.floor(diffMins / 60);
    const m = diffMins % 60;
    return {
      dateText: "Today",
      timeText,
      startsInText: h === 0 ? `Starting in ${m} min` : `Starting in ${h}h ${m}m`,
    };
  }
  if (diffDays === 1) return { dateText: "Tomorrow", timeText, startsInText: "Tomorrow" };
  const dateStr = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return { dateText: dateStr, timeText, startsInText: dateStr };
}

function isMoroccoMatch(match: OddsMatch) {
  return /morocco/i.test(match.homeTeam) || /morocco/i.test(match.awayTeam);
}

const HOME_COLOR = { primary: "#2B3990", secondary: "#FFFFFF" };
const AWAY_COLOR = { primary: "#DC2626", secondary: "#FFFFFF" };

function FeaturedSlideCarousel({
  slideKey,
  slideCount,
  ariaLabel,
  children,
}: {
  slideKey: string;
  slideCount: number;
  ariaLabel: string;
  children: React.ReactNode;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const goTo = useCallback(
    (index: number) => {
      if (slideCount <= 0) return;
      setActiveIndex(((index % slideCount) + slideCount) % slideCount);
    },
    [slideCount]
  );

  const goNext = useCallback(() => goTo(activeIndex + 1), [activeIndex, goTo]);
  const goPrev = useCallback(() => goTo(activeIndex - 1), [activeIndex, goTo]);

  useEffect(() => {
    setActiveIndex(0);
  }, [slideKey]);

  useEffect(() => {
    if (activeIndex >= slideCount) {
      setActiveIndex(Math.max(0, slideCount - 1));
    }
  }, [activeIndex, slideCount]);

  useEffect(() => {
    if (isPaused || slideCount <= 1) return;

    const timer = setInterval(() => {
      setActiveIndex((current) => (current + 1) % slideCount);
    }, AUTO_ADVANCE_MS);

    return () => clearInterval(timer);
  }, [isPaused, slideCount, slideKey]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const clientX = e.changedTouches[0]?.clientX;
    const startX = touchStartX.current;
    touchStartX.current = null;
    if (clientX === undefined) return;
    const delta = clientX - startX;
    if (delta > 50) goPrev();
    else if (delta < -50) goNext();
  };

  if (slideCount === 0) return null;

  return (
    <div
      className="relative overflow-hidden rounded-xl select-none group"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-roledescription="carousel"
      aria-label={ariaLabel}
    >
      <div className="overflow-hidden">
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {children}
        </div>
      </div>

      {slideCount > 1 && (
        <div className="flex items-center justify-center gap-2 mt-3">
          {Array.from({ length: slideCount }).map((_, index) => (
            <button
              key={`${slideKey}-dot-${index}`}
              type="button"
              onClick={() => goTo(index)}
              className={cn(
                "rounded-full transition-all border-0 cursor-pointer p-0",
                index === activeIndex
                  ? "w-6 h-2 bg-[#2B3990]"
                  : "w-2 h-2 bg-[#CBD5E1] hover:bg-[#94A3B8]"
              )}
              aria-label={`Go to slide ${index + 1}`}
              aria-current={index === activeIndex ? "true" : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function FeaturedMatches() {
  const store = useBetSlipStore();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"football" | "games">("games");

  const { data, isLoading } = useQuery<OddsResponse>({
    queryKey: ["featured-odds"],
    queryFn: async () => {
      const responses = await Promise.all(
        FEATURED_SPORT_KEYS.map((sportKey) => api.get<OddsResponse>(`/odds/${sportKey}`))
      );

      const mergedMatches = responses.flatMap((res) => res.matches);
      const firstSport = responses.find((res) => res.matches.length > 0)?.sport ?? null;

      return {
        matches: mergedMatches,
        sport: firstSport,
        requestsRemaining: responses[0]?.requestsRemaining ?? 0,
        lastUpdated: new Date().toISOString(),
      };
    },
    staleTime: 5 * 60 * 1_000,
    refetchInterval: 5 * 60 * 1_000,
  });

  const featured = (data?.matches ?? [])
    .filter((match) => !isMoroccoMatch(match))
    .slice(0, 6);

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


  const viewAllHref =
    activeTab === "football"
      ? "/sports"
      : "/casino";

  return (
    <section className="mb-6">

      <div className="flex items-center justify-between mt-8 mb-3">
        <div className="flex items-center gap-2">
          <span className="text-lg">🔥</span>
          <h2 className="text-[16px] font-heading font-extrabold text-[#0D1117]">
            Featured
          </h2>
        </div>
        <Link
          href={viewAllHref}
          className="text-xs font-bold text-[#0255F8] hover:text-[#0244D4] transition-colors"
        >
          View all →
        </Link>
      </div>


      <div className="flex items-center gap-5 border-b border-[#E8ECF0] pb-2 mb-4 overflow-x-auto scrollbar-hidden">
        <button
          onClick={() => setActiveTab("football")}
          className={cn(
            "text-xs font-extrabold flex items-center gap-1 transition-all whitespace-nowrap pb-1 border-b-2 cursor-pointer bg-transparent border-transparent",
            activeTab === "football"
              ? "text-primary border-primary"
              : "text-[#94A3B8] border-transparent hover:text-[#4A5568]"
          )}
        >
          ⚽ Football
        </button>
        <button
          onClick={() => setActiveTab("games")}
          className={cn(
            "text-xs font-extrabold flex items-center gap-1 transition-all whitespace-nowrap pb-1 border-b-2 cursor-pointer bg-transparent border-transparent",
            activeTab === "games"
              ? "text-primary border-primary"
              : "text-[#94A3B8] border-transparent hover:text-[#4A5568]"
          )}
        >
          🎮 Games
        </button>
      </div>

      {activeTab === "football" && (
        <>
          {isLoading ? (
            <div className="bg-white border border-[#E8ECF0] rounded-xl p-4 shadow-sm h-[240px] animate-pulse" />
          ) : featured.length === 0 ? (
            <div className="bg-white border border-[#E8ECF0] rounded-xl p-8 text-center shadow-sm">
              <p className="text-sm text-[#4A5568]">No featured matches available right now.</p>
              <Link href="/sports" className="text-xs font-semibold text-[#0255F8] mt-2 block">
                Browse all matches →
              </Link>
            </div>
          ) : (
            <FeaturedSlideCarousel
              slideKey="football"
              slideCount={featured.length}
              ariaLabel="Featured football matches"
            >
              {featured.map((match) => (
                <div key={match.id} className="w-full min-w-full max-w-full shrink-0 box-border px-1">
                  <FeaturedMatchCard
                    match={match}
                    isOddsSelected={isOddsSelected}
                    onOddsClick={handleOddsClick}
                  />
                </div>
              ))}
            </FeaturedSlideCarousel>
          )}
        </>
      )}

      {activeTab === "games" && (
        <FeaturedSlideCarousel
          slideKey="games"
          slideCount={Math.ceil(FEATURED_GAMES.length / 3)}
          ariaLabel="Featured casino games"
        >
          {Array.from({ length: Math.ceil(FEATURED_GAMES.length / 3) }).map((_, slideIdx) => (
            <div key={`game-slide-${slideIdx}`} className="w-full min-w-full max-w-full shrink-0 flex gap-3 px-1 box-border justify-start">
              {FEATURED_GAMES.slice(slideIdx * 3, (slideIdx + 1) * 3).map((game) => (
                <FeaturedGameCard
                  key={game.slug}
                  game={game}
                  onClick={() => router.push(`/casino/${game.slug}`)}
                />
              ))}
            </div>
          ))}
        </FeaturedSlideCarousel>
      )}
    </section>
  );
}

function FeaturedMatchCard({
  match,
  isOddsSelected,
  onOddsClick,
}: {
  match: OddsMatch;
  isOddsSelected: (matchId: string, market: "home" | "draw" | "away") => boolean;
  onOddsClick: (
    match: OddsMatch,
    market: "home" | "draw" | "away",
    oddsValue: string,
    selectionId: string | undefined
  ) => void;
}) {
  const { dateText, timeText, startsInText } = formatTime(match.commenceTime);

  return (
    <div className="w-full bg-white border border-[#E8ECF0] rounded-xl p-4 shadow-sm flex flex-col justify-between hover:scale-[1.01] transition-transform duration-150 ease-out box-border">
      <div className="flex justify-between items-start mb-4">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#2B3990]/25" />
            <span className="text-xs font-heading font-bold text-[#2B3990] uppercase tracking-wide">
              {match.sportTitle}
            </span>
          </div>
          <span className="text-[9px] font-bold text-[#94A3B8] tracking-widest mt-0.5 block">
            FOOTBALL
          </span>
        </div>
        <button className="text-[#94A3B8] hover:text-[#4A5568] transition-colors p-1 border-0 bg-transparent cursor-pointer" aria-label="Pin match">
          <Pin size={14} className="rotate-45" />
        </button>
      </div>

      <div className="grid grid-cols-3 items-center gap-2 mb-6 w-full min-w-0">
        <div className="flex flex-col items-center text-center min-w-0">
          <ShirtIcon primaryColor={HOME_COLOR.primary} secondaryColor={HOME_COLOR.secondary} size={38} className="mb-2" />
          <span className="text-xs font-semibold text-[#0D1117] line-clamp-2 min-h-[32px] flex items-center justify-center w-full break-words text-center px-0.5">
            {match.homeTeam}
          </span>
        </div>

        <div className="flex flex-col items-center justify-center text-center min-w-0">
          <span className="text-[10px] font-bold text-[#16A34A] tracking-wide bg-[#16A34A]/10 px-2 py-0.5 rounded-full mb-1 max-w-full truncate">
            {startsInText}
          </span>
          <span className="text-xs font-mono font-bold text-[#2B3990] tracking-wide">
            {timeText}
          </span>
          <span className="text-[10px] text-[#4A5568] mt-0.5 font-medium">
            {dateText}
          </span>
        </div>

        <div className="flex flex-col items-center text-center min-w-0">
          <ShirtIcon primaryColor={AWAY_COLOR.primary} secondaryColor={AWAY_COLOR.secondary} size={38} className="mb-2" />
          <span className="text-xs font-semibold text-[#0D1117] line-clamp-2 min-h-[32px] flex items-center justify-center w-full break-words text-center px-0.5">
            {match.awayTeam}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5 mb-3">
        <OddsCardButton
          label="Home"
          value={match.odds.home}
          selectionId={match.odds.homeSelectionId}
          isSelected={isOddsSelected(match.id, "home")}
          onClick={() => onOddsClick(match, "home", match.odds.home, match.odds.homeSelectionId)}
        />
        {match.odds.draw !== null ? (
          <OddsCardButton
            label="Draw"
            value={match.odds.draw}
            selectionId={match.odds.drawSelectionId}
            isSelected={isOddsSelected(match.id, "draw")}
            onClick={() => onOddsClick(match, "draw", match.odds.draw!, match.odds.drawSelectionId)}
          />
        ) : (
          <div />
        )}
        <OddsCardButton
          label="Away"
          value={match.odds.away}
          selectionId={match.odds.awaySelectionId}
          isSelected={isOddsSelected(match.id, "away")}
          onClick={() => onOddsClick(match, "away", match.odds.away, match.odds.awaySelectionId)}
        />
      </div>

      <div className="text-center mt-1">
        <Link
          href={`/sports/event/${match.id}`}
          className="text-[11px] font-semibold text-[#0255F8] hover:text-[#0244D4] transition-colors"
        >
          View all markets →
        </Link>
      </div>
    </div>
  );
}
function OddsCardButton({
  label,
  value,
  selectionId,
  isSelected,
  onClick,
}: {
  label: string;
  value: string;
  selectionId?: string;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <OddsButton
      variant="card"
      selectionId={selectionId}
      displayLabel={label}
      odds={value}
      onClick={onClick}
    />
  );
}

const GAME_GRADIENTS: Record<string, string> = {
  CRASH: "linear-gradient(135deg, #FF5E62 0%, #FF9966 100%)",
  SLOT: "linear-gradient(135deg, #11998e 0%, #38ef7d 100%)",
};

function FeaturedGameCard({
  game,
  onClick,
}: {
  game: typeof FEATURED_GAMES[0];
  onClick: () => void;
}) {
  const [imageError, setImageError] = useState(false);
  const showImage = game.thumbnailUrl && !imageError;
  const fallbackBg = GAME_GRADIENTS[game.gameType] || "linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)";

  return (
    <button
      onClick={onClick}
      className="group relative w-[110px] min-w-[110px] aspect-square rounded-xl overflow-hidden cursor-pointer hover:scale-[1.03] transition-transform duration-150 ease-out border-0 focus-visible:outline-none"
      aria-label={`Play ${game.name}`}
    >
      {/* Artwork or fallback gradient */}
      {showImage ? (
        <Image
          src={game.thumbnailUrl!}
          alt={game.name}
          fill
          className="object-cover"
          sizes="110px"
          onError={() => setImageError(true)}
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{ background: fallbackBg }}
        />
      )}

      {/* Bottom overlay for title readability */}
      <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

      {/* Title */}
      <div className="absolute bottom-2 inset-x-2 text-center">
        <h4 className="text-[10px] font-extrabold text-white leading-tight truncate">
          {game.name}
        </h4>
      </div>
    </button>
  );
}
