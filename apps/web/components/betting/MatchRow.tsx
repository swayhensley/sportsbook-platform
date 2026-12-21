"use client";

import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import OddsButton from "./OddsButton";

export interface MatchRowOddsDetail {
  selectionId?: string;
  marketId?: string;
  marketName?: string;
  odds: number | string;
  previousOdds?: number;
  suspended?: boolean;
  disabled?: boolean;
}

export interface MatchRowProps {
  eventId: string;
  competition: string;
  subLabel?: string;
  homeTeam: string;
  awayTeam: string;
  startTime: string | number | Date;
  isLive: boolean;
  minute?: string;
  score?: string;
  odds: {
    home: MatchRowOddsDetail;
    draw?: MatchRowOddsDetail | null;
    away: MatchRowOddsDetail;
  };
  marketsCount?: number;
  /** @deprecated variant is no longer used — component is always the unified responsive row */
  variant?: string;
  isPinned?: boolean;
  onPinToggle?: () => void;
  homeShirtColor?: string;
  awayShirtColor?: string;
  className?: string;
}

export default function MatchRow({
  eventId,
  competition,
  homeTeam,
  awayTeam,
  startTime,
  isLive,
  minute,
  score,
  odds,
  marketsCount = 0,
  className,
}: MatchRowProps) {
  const start = new Date(startTime);
  const now = new Date();

  const timeStr = start.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const isToday =
    start.getFullYear() === now.getFullYear() &&
    start.getMonth() === now.getMonth() &&
    start.getDate() === now.getDate();

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    start.getFullYear() === tomorrow.getFullYear() &&
    start.getMonth() === tomorrow.getMonth() &&
    start.getDate() === tomorrow.getDate();

  const timeLabel = isLive
    ? null
    : isToday
    ? `Today ${timeStr}`
    : isTomorrow
    ? `Tmrw ${timeStr}`
    : `${start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${timeStr}`;

  return (
    <div
      className={cn(
        "bg-white border-b border-[#E8ECF0] transition-colors duration-100 hover:bg-[#0255F8]/[0.02]",
        isLive && "border-l-[3px] border-l-[#16A34A]",
        className
      )}
      data-testid={`match-row-${eventId}`}
    >
      {/*
       * Unified responsive layout:
       *   Mobile (default): stacked — teams on top, odds below
       *   Desktop (md+): single flex row — teams left, time centre, odds right
       */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between px-4 py-3 gap-2 md:gap-4">

        {/* ── Left: Competition + Teams ── */}
        <div className="flex flex-col min-w-0 md:flex-1">
          {/* Competition label + live / time badge */}
          <div className="flex items-center justify-between mb-1.5 md:mb-1">
            <span className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-wider truncate">
              {competition}
            </span>

            {/* Time / Live — visible on mobile inline, hidden on desktop (desktop has a dedicated column below) */}
            <span className="md:hidden flex items-center gap-1 shrink-0 ml-2">
              {isLive ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] animate-pulse" />
                  <span className="text-[10px] font-bold text-[#16A34A] uppercase">LIVE</span>
                  {score && (
                    <span className="text-[10px] font-mono font-bold text-[#0D1117] ml-0.5">{score}</span>
                  )}
                </>
              ) : (
                <span className="text-[10px] font-bold text-[#F26522]">{timeLabel}</span>
              )}
            </span>
          </div>

          {/* Team names — stacked, wrapping so long names never truncate */}
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-[#0D1117] break-words whitespace-normal leading-snug">
              {homeTeam}
            </span>
            <span className="text-sm font-semibold text-[#0D1117] break-words whitespace-normal leading-snug">
              {awayTeam}
            </span>
          </div>
        </div>

        {/* ── Centre: Time (desktop only) ── */}
        <div className="hidden md:flex md:flex-col md:items-center md:justify-center md:w-[90px] shrink-0 select-none">
          {isLive ? (
            <>
              <span className="flex items-center gap-1 text-[11px] font-bold text-[#16A34A] uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] animate-pulse" />
                {minute ? `${minute}'` : "LIVE"}
              </span>
              {score && (
                <span className="text-xs font-mono font-bold text-[#0D1117] mt-0.5">{score}</span>
              )}
            </>
          ) : (
            <>
              <span className="text-xs font-semibold text-[#0D1117] font-mono leading-none">{timeStr}</span>
              <span className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-wider leading-none mt-0.5">
                {isToday ? "Today" : isTomorrow ? "Tmrw" : start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
              </span>
            </>
          )}
        </div>

        {/* ── Right: Odds 1 / X / 2 + Markets link ── */}
        <div className="flex items-center gap-2 md:shrink-0">
          {/* Label headers (mobile only) */}
          <div className="flex flex-col items-center md:hidden w-full">
            <div className="grid grid-cols-3 w-full gap-2 mb-1">
              <span className="text-[10px] font-bold text-[#94A3B8] uppercase text-center">Home Win</span>
              <span className="text-[10px] font-bold text-[#94A3B8] uppercase text-center">Draw</span>
              <span className="text-[10px] font-bold text-[#94A3B8] uppercase text-center">Away Win</span>
            </div>
            <div className="grid grid-cols-3 w-full gap-2">
              <OddsButton
                variant="compact"
                selectionId={odds.home.selectionId}
                marketId={odds.home.marketId}
                marketName={odds.home.marketName}
                eventId={eventId}
                eventName={`${homeTeam} vs ${awayTeam}`}
                label="home"
                odds={odds.home.odds}
                previousOdds={odds.home.previousOdds}
                startTime={startTime}
                competition={competition}
                suspended={odds.home.suspended}
                disabled={odds.home.disabled}
                isLive={isLive}
                className="w-full py-2"
              />

              {odds.draw ? (
                <OddsButton
                  variant="compact"
                  selectionId={odds.draw.selectionId}
                  marketId={odds.draw.marketId}
                  marketName={odds.draw.marketName}
                  eventId={eventId}
                  eventName={`${homeTeam} vs ${awayTeam}`}
                  label="draw"
                  odds={odds.draw.odds}
                  previousOdds={odds.draw.previousOdds}
                  startTime={startTime}
                  competition={competition}
                  suspended={odds.draw.suspended}
                  disabled={odds.draw.disabled}
                  isLive={isLive}
                  className="w-full py-2"
                />
              ) : (
                <div className="w-full h-9 bg-[#F0F4FF] rounded-lg opacity-40" />
              )}

              <OddsButton
                variant="compact"
                selectionId={odds.away.selectionId}
                marketId={odds.away.marketId}
                marketName={odds.away.marketName}
                eventId={eventId}
                eventName={`${homeTeam} vs ${awayTeam}`}
                label="away"
                odds={odds.away.odds}
                previousOdds={odds.away.previousOdds}
                startTime={startTime}
                competition={competition}
                suspended={odds.away.suspended}
                disabled={odds.away.disabled}
                isLive={isLive}
                className="w-full py-2"
              />
            </div>
          </div>

          {/* Desktop: compact inline odds buttons */}
          <div className="hidden md:flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-[#94A3B8] uppercase mr-1 hidden lg:block">1</span>
            <OddsButton
              size="sm"
              selectionId={odds.home.selectionId}
              marketId={odds.home.marketId}
              marketName={odds.home.marketName}
              eventId={eventId}
              eventName={`${homeTeam} vs ${awayTeam}`}
              label="home"
              odds={odds.home.odds}
              previousOdds={odds.home.previousOdds}
              startTime={startTime}
              competition={competition}
              suspended={odds.home.suspended}
              disabled={odds.home.disabled}
              isLive={isLive}
            />

            {odds.draw ? (
              <OddsButton
                size="sm"
                selectionId={odds.draw.selectionId}
                marketId={odds.draw.marketId}
                marketName={odds.draw.marketName}
                eventId={eventId}
                eventName={`${homeTeam} vs ${awayTeam}`}
                label="draw"
                odds={odds.draw.odds}
                previousOdds={odds.draw.previousOdds}
                startTime={startTime}
                competition={competition}
                suspended={odds.draw.suspended}
                disabled={odds.draw.disabled}
                isLive={isLive}
              />
            ) : (
              <div className="w-[44px] h-[32px]" />
            )}

            <OddsButton
              size="sm"
              selectionId={odds.away.selectionId}
              marketId={odds.away.marketId}
              marketName={odds.away.marketName}
              eventId={eventId}
              eventName={`${homeTeam} vs ${awayTeam}`}
              label="away"
              odds={odds.away.odds}
              previousOdds={odds.away.previousOdds}
              startTime={startTime}
              competition={competition}
              suspended={odds.away.suspended}
              disabled={odds.away.disabled}
              isLive={isLive}
            />
          </div>

          {/* Markets link */}
          {marketsCount > 0 && (
            <Link
              href={`/sports/event/${eventId}`}
              className="text-[11px] font-bold text-[#0255F8] opacity-80 hover:opacity-100 hover:underline transition-all duration-100 font-mono tabular-nums shrink-0 ml-1"
            >
              +{marketsCount}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
