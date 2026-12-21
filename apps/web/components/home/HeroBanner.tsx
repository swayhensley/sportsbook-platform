"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Trophy, Flame, ChevronRight, ChevronLeft } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type HeroSlide = {
  id: string;
  href: string;
  image: string;
  imageAlt: string;
  gradient: string;
  imageOpacity?: string;
  categoryIcon: LucideIcon;
  categoryLabel: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaClassName: string;
};

const HERO_SLIDES: HeroSlide[] = [
  {
    id: "football-bonus",
    href: ROUTES.REGISTER,
    image: "/assets/hero_sports_bonus.png",
    imageAlt: "100% Football Welcome Bonus",
    gradient: "from-[#2B3990] via-[#1F296D]/95 to-[#0D1117]/85",
    imageOpacity: "opacity-60",
    categoryIcon: Trophy,
    categoryLabel: "Football First Bonus",
    title: "100% Sports Welcome\nup to KES 10,000",
    subtitle: "Double your first deposit instantly. Min KES 100.",
    ctaLabel: "Sign Up Now",
    ctaClassName:
      "bg-[#0255F8] hover:bg-[#0244D4] shadow-md shadow-[#0255F8]/20",
  },
  {
    id: "world-cup-specials",
    // Emit a real ODDS_API_SPORTS slug (soccer) like every other caller — the
    // lobby resolves it to the priority-1 soccer competition (FIFA World Cup).
    href: ROUTES.SPORT_DETAIL("soccer"),
    image: "/assets/hero_sports_bonus.png",
    imageAlt: "FIFA World Cup 2026",
    gradient: "from-[#0D5C34] via-[#064E3B]/95 to-[#022C22]/85",
    imageOpacity: "opacity-45",
    categoryIcon: Trophy,
    categoryLabel: "World Cup 2026",
    title: "FIFA World Cup 2026\nLive Matches & Odds",
    subtitle: "Predict matches, track live scores, and win big.",
    ctaLabel: "Bet Now",
    ctaClassName:
      "bg-[#10B981] hover:bg-[#059669] shadow-md shadow-[#10B981]/20",
  },
  {
    id: "aviator-specials",
    href: `${ROUTES.CASINO}?type=CRASH`,
    image: "/assets/hero_casino_promo.png",
    imageAlt: "Daily Aviator Crash flights",
    gradient: "from-[#1E254A] via-[#111633]/98 to-[#05060D]",
    imageOpacity: "opacity-45",
    categoryIcon: Flame,
    categoryLabel: "Aviator Specials",
    title: "Free Aviator Flights\nEvery Single Day",
    subtitle: "Play KES 500+ daily to claim free flights.",
    ctaLabel: "Fly Now",
    ctaClassName:
      "bg-[#F26522] hover:bg-[#D4561C] shadow-md shadow-[#F26522]/20",
  },
];

const AUTO_ADVANCE_MS = 6000;

export default function HeroBanner() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const slideCount = HERO_SLIDES.length;

  const goTo = useCallback(
    (index: number) => {
      setActiveIndex(((index % slideCount) + slideCount) % slideCount);
    },
    [slideCount]
  );

  const goNext = useCallback(() => goTo(activeIndex + 1), [activeIndex, goTo]);
  const goPrev = useCallback(() => goTo(activeIndex - 1), [activeIndex, goTo]);

  useEffect(() => {
    if (isPaused || slideCount <= 1) return;

    const timer = setInterval(() => {
      setActiveIndex((current) => (current + 1) % slideCount);
    }, AUTO_ADVANCE_MS);

    return () => clearInterval(timer);
  }, [isPaused, slideCount]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const clientX = e.changedTouches[0]?.clientX;
    if (clientX === undefined) return;
    const delta = clientX - touchStartX.current;
    touchStartX.current = null;
    if (delta === undefined) return;
    if (delta > 50) goPrev();
    else if (delta < -50) goNext();
  };

  return (
    <section
      className="mb-6 select-none overflow-hidden rounded-xl border border-[#E8ECF0] relative group"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-roledescription="carousel"
      aria-label="Promotions"
    >
      <div className="relative h-[160px] sm:h-[200px] md:h-[240px] overflow-hidden">
        <div
          className="flex h-full transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {HERO_SLIDES.map((slide) => (
            <HeroSlideCard key={slide.id} slide={slide} />
          ))}
        </div>

        {slideCount > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/30 hover:bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity border-0 cursor-pointer backdrop-blur-sm"
              aria-label="Previous slide"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={goNext}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/30 hover:bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity border-0 cursor-pointer backdrop-blur-sm"
              aria-label="Next slide"
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}
      </div>

      {slideCount > 1 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
          {HERO_SLIDES.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => goTo(index)}
              className={cn(
                "rounded-full transition-all border-0 cursor-pointer p-0",
                index === activeIndex
                  ? "w-6 h-2 bg-white"
                  : "w-2 h-2 bg-white/45 hover:bg-white/70"
              )}
              aria-label={`Go to slide ${index + 1}: ${slide.categoryLabel}`}
              aria-current={index === activeIndex ? "true" : undefined}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function HeroSlideCard({ slide }: { slide: HeroSlide }) {
  const CategoryIcon = slide.categoryIcon;
  const titleLines = slide.title.split("\n");

  return (
    <div className="relative min-w-full h-[160px] sm:h-[200px] md:h-[240px] shrink-0 group/slide cursor-pointer">
      <Link href={slide.href} className="block w-full h-full">
        <div className="absolute inset-0 z-0">
          <Image
            src={slide.image}
            alt={slide.imageAlt}
            fill
            priority={slide.id === HERO_SLIDES[0]?.id}
            className={cn(
              "object-cover object-right group-hover/slide:scale-[1.02] transition-transform duration-300 ease-out",
              slide.imageOpacity ?? "opacity-50"
            )}
            sizes="100vw"
          />
          <div
            className={cn("absolute inset-0 bg-gradient-to-r", slide.gradient)}
          />
        </div>

        <div className="relative z-10 h-full flex flex-col justify-between p-4 sm:p-6 md:p-8 text-left text-white">
          <div className="flex items-center gap-1.5 text-[#F26522] text-[9px] sm:text-[10px] md:text-[11px] font-bold uppercase tracking-wider">
            <CategoryIcon size={12} className="text-[#F26522]" />
            <span>{slide.categoryLabel}</span>
          </div>

          <div className="max-w-[90%] sm:max-w-[70%] md:max-w-[55%]">
            <h2 className="text-sm xs:text-base sm:text-lg md:text-xl lg:text-[23px] font-heading font-extrabold text-white leading-tight">
              {titleLines.map((line, i) => (
                <span key={line}>
                  {line}
                  {i < titleLines.length - 1 && <br />}
                </span>
              ))}
            </h2>
            <p className="hidden xs:line-clamp-2 text-[10px] sm:text-xs md:text-[13px] text-white/70 mt-1 sm:mt-1.5">
              {slide.subtitle}
            </p>

            <div
              className={cn(
                "inline-flex items-center gap-1.5 px-3 h-7 mt-2 xs:px-4 xs:h-8 xs:mt-3 md:px-5 md:h-9 md:mt-4 rounded-full text-white text-[10px] xs:text-xs md:text-[13px] font-semibold transition-all active:scale-[0.98]",
                slide.ctaClassName
              )}
            >
              <span>{slide.ctaLabel}</span>
              <ChevronRight size={12} className="xs:w-3.5 xs:h-3.5" />
            </div>
          </div>
        </div>
      </Link>
    </div>
  );
}
