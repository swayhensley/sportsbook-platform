"use client";

import React, { useEffect, useRef, useState } from "react";
import { useBetSlipStore } from "@/store/betSlip.store";
import { cn } from "@/lib/utils";

export interface OddsButtonProps {
  selectionId?: string;
  marketId?: string;
  marketName?: string;
  eventId?: string;
  eventName?: string;
  label?: string; // "home" | "draw" | "away" | "over" | "under" etc.
  odds: number | string;
  previousOdds?: number;
  startTime?: string | number | Date;
  competition?: string;
  suspended?: boolean;
  disabled?: boolean;
  size?: "sm" | "md";
  isLive?: boolean;
  variant?: "standard" | "compact" | "featured" | "card";
  displayLabel?: string;
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
  "data-testid"?: string;
}

export default function OddsButton({
  selectionId,
  marketId = "",
  marketName = "",
  eventId = "",
  eventName = "",
  label = "",
  odds,
  previousOdds,
  startTime,
  competition = "",
  suspended = false,
  disabled = false,
  size = "md",
  isLive = false,
  variant = "standard",
  displayLabel,
  onClick,
  className,
  "data-testid": testId,
}: OddsButtonProps) {
  const store = useBetSlipStore();
  
  // Parse numeric odds safely
  const numericOdds = typeof odds === "string" ? parseFloat(odds) : odds;
  const isOddsValid = odds !== undefined && odds !== null && odds !== "—" && !isNaN(numericOdds);
  const actualDisabled = disabled || !isOddsValid;

  const isSelected = useBetSlipStore((state) =>
    selectionId ? state.selections.some((s) => s.selectionId === selectionId) : false
  );

  const prevOddsRef = useRef<number>(isOddsValid ? numericOdds : 1.0);
  const [flashType, setFlashType] = useState<"up" | "down" | null>(null);
  const [arrowType, setArrowType] = useState<"up" | "down" | null>(null);

  useEffect(() => {
    if (!isOddsValid) return;
    const prev = previousOdds !== undefined ? previousOdds : prevOddsRef.current;
    if (prev !== undefined && numericOdds !== prev) {
      if (numericOdds > prev) {
        setFlashType("up");
        setArrowType("up");
      } else if (numericOdds < prev) {
        setFlashType("down");
        setArrowType("down");
      }
    }
    prevOddsRef.current = numericOdds;
  }, [numericOdds, previousOdds, isOddsValid]);

  useEffect(() => {
    if (flashType) {
      const timer = setTimeout(() => {
        setFlashType(null);
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [flashType]);

  useEffect(() => {
    if (arrowType) {
      const timer = setTimeout(() => {
        setArrowType(null);
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [arrowType]);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (suspended || actualDisabled) return;

    if (onClick) {
      onClick(e);
      return;
    }

    if (!selectionId) return;

    if (isSelected) {
      store.removeSelection(selectionId);
    } else {
      const parts = eventName.split(/\s+(?:vs|VS|-)\s+/);
      const homeTeam = parts[0]?.trim() || eventName;
      const awayTeam = parts[1]?.trim() || "";
      
      store.addSelection({
        selectionId,
        eventId,
        odds: numericOdds,
        homeTeam,
        awayTeam,
        league: competition,
        market: label as "home" | "draw" | "away",
        marketName,
        isLive,
      });
    }
  };

  const formattedOdds = isOddsValid ? numericOdds.toFixed(2) : "—";

  // standard variant sizing
  const standardSizeClasses = size === "sm" 
    ? "w-[44px] h-[32px] rounded-[6px] text-[13px]" 
    : "w-full py-2.5 px-3 rounded-md text-[15px]";

  // Variant class builders
  const getVariantClasses = () => {
    switch (variant) {
      case "compact":
        return cn(
          "odds-btn-transition w-10 h-7 rounded font-mono text-[11px] font-bold select-none border-0 flex items-center justify-center bg-odds-bg text-odds-text",
          actualDisabled && "opacity-40 cursor-not-allowed",
          !actualDisabled && isSelected && "bg-primary text-white",
          !actualDisabled && !isSelected && "cursor-pointer hover:bg-primary hover:text-white"
        );

      case "featured":
        return cn(
          "flex flex-col items-center justify-center py-2.5 border-0 select-none",
          actualDisabled && "opacity-40 cursor-not-allowed",
          !actualDisabled && isSelected
            ? "bg-primary text-white cursor-pointer"
            : !actualDisabled && "bg-card text-text hover:bg-primary/10 cursor-pointer"
        );

      case "card":
        return cn(
          "odds-btn-transition h-9 flex flex-col items-center justify-center rounded-lg select-none border-0 w-full bg-odds-bg",
          actualDisabled && "opacity-40 cursor-not-allowed",
          !actualDisabled && isSelected
            ? "bg-primary text-white"
            : !actualDisabled && "hover:bg-primary/10 group cursor-pointer"
        );

      case "standard":
      default:
        return cn(
          "flex items-center justify-center font-mono transition-all duration-[120ms] ease-out select-none focus:outline-none border-0",
          standardSizeClasses,
          // Default/Base state (Inactive)
          "bg-odds-bg text-odds-text",
          // Hover state (only if not active/suspended/disabled)
          !suspended && !actualDisabled && !isSelected && "hover:bg-primary hover:text-white cursor-pointer",
          // Selected state
          isSelected && "bg-primary text-white",
          // Suspended state
          suspended && "bg-odds-bg/50 text-text-muted cursor-not-allowed",
          // Disabled state
          actualDisabled && "opacity-40 pointer-events-none"
        );
    }
  };

  const flashClass = flashType === "up" ? "flash-up" : flashType === "down" ? "flash-down" : "";

  // Dynamic inline background style during flash to ensure precision
  const flashStyle = (flashType === "up" || flashType === "down")
    ? { backgroundColor: "rgba(212, 168, 67, 0.4)" }
    : {};

  // Render presentational content for featured/card layouts
  if (variant === "featured") {
    return (
      <button
        onClick={handleClick}
        disabled={actualDisabled}
        className={cn(getVariantClasses(), flashClass, className)}
        style={flashStyle}
        type="button"
        data-testid={testId || (selectionId ? `odds-button-${selectionId}` : undefined)}
      >
        <span className={cn(
          "text-[9px] font-bold tracking-wide transition-colors uppercase",
          isSelected ? "text-white/70" : "text-text-muted"
        )}>
          {displayLabel || label}
        </span>
        <span className={cn(
          "font-mono tabular-nums text-base font-bold mt-1 transition-colors",
          isSelected ? "text-white" : "text-text"
        )}>
          {formattedOdds}
        </span>
      </button>
    );
  }

  if (variant === "card") {
    return (
      <button
        onClick={handleClick}
        disabled={actualDisabled}
        className={cn(getVariantClasses(), flashClass, className)}
        style={flashStyle}
        type="button"
        data-testid={testId || (selectionId ? `odds-button-${selectionId}` : undefined)}
      >
        <span
          className={cn(
            "text-[9px] font-bold tracking-wide uppercase transition-colors duration-120",
            isSelected ? "text-white/80" : "text-text-muted group-hover:text-primary"
          )}
        >
          {displayLabel || label}
        </span>
        <span
          className={cn(
            "font-mono tabular-nums text-[13px] font-bold mt-0.5 transition-colors duration-120",
            isSelected ? "text-white" : "text-text group-hover:text-primary"
          )}
        >
          {formattedOdds}
        </span>
      </button>
    );
  }

  // standard / compact layout
  return (
    <button
      onClick={handleClick}
      disabled={actualDisabled}
      className={cn(getVariantClasses(), flashClass, className)}
      style={flashStyle}
      type="button"
      data-testid={testId || (selectionId ? `odds-button-${selectionId}` : undefined)}
    >
      {suspended ? (
        <span className="font-semibold text-[11px] tracking-wide">SUSP</span>
      ) : (
        <span className="flex items-center justify-center gap-0.5">
          {arrowType === "up" && (
            <span className="text-state-green text-[10px] font-sans" data-testid="arrow-up">▲</span>
          )}
          {arrowType === "down" && (
            <span className="text-state-red text-[10px] font-sans" data-testid="arrow-down">▼</span>
          )}
          <span className="font-semibold tabular-nums">
            {formattedOdds}
          </span>
        </span>
      )}
    </button>
  );
}
