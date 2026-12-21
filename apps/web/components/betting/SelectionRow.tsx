"use client";

import React from "react";
import type { Selection } from "@repo/shared";
import { useBetSlipStore } from "@/store/betSlip.store";
import { cn } from "@/lib/utils";

export interface SelectionRowProps {
  selection: Selection;
  currentOdds?: number;
}

export default function SelectionRow({ selection, currentOdds }: SelectionRowProps) {
  const store = useBetSlipStore();

  const handleRemove = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    store.removeSelection(selection.selectionId);
  };

  // Check if there is an active odds warning in the store
  const warning = store.oddsWarnings[selection.selectionId];
  const hasOddsWarning = warning && !warning.accepted;
  const effectiveCurrentOdds = hasOddsWarning ? warning.currentOdds : currentOdds;

  const hasOddsDrift = effectiveCurrentOdds !== undefined && effectiveCurrentOdds !== selection.odds;
  const isHigher = effectiveCurrentOdds !== undefined && effectiveCurrentOdds > selection.odds;

  const isSuspended = !!store.suspendedSelections[selection.selectionId];

  return (
    <div
      className={cn(
        "flex flex-col bg-white border-b border-[#F5F7FA] p-3 select-none transition-all duration-150",
        isSuspended && "bg-red-50/20 border-red-100/50"
      )}
      data-testid={`selection-row-${selection.selectionId}`}
    >
      <div className="flex items-center justify-between w-full">
        {/* Left: event name 13px 500 #0D1117 + market+label 11px #4A5568 */}
        <div className="flex flex-col text-left min-w-0 pr-2">
          <span className="text-[13px] font-semibold text-[#0D1117] truncate leading-tight">
            {selection.homeTeam} vs {selection.awayTeam}
          </span>
          <span className="text-[11px] text-[#4A5568] truncate mt-0.5 font-medium leading-none">
            {selection.marketName} - {selection.market.charAt(0).toUpperCase() + selection.market.slice(1)}
          </span>
        </div>

        {/* Right: odds 15px JetBrains Mono 600 #0255F8 + X remove (16px #94A3B8, 32px tap area) */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <div className="flex items-center gap-0.5">
            {hasOddsDrift && !hasOddsWarning && (
              <span
                className={cn(
                  "text-[10px] font-sans select-none",
                  isHigher ? "text-[#16A34A]" : "text-[#DC2626]"
                )}
                data-testid={isHigher ? "odds-drift-up" : "odds-drift-down"}
              >
                {isHigher ? "▲" : "▼"}
              </span>
            )}
            <span
              className={cn(
                "text-[15px] font-bold font-mono tabular-nums",
                isSuspended ? "text-[#94A3B8] line-through" : "text-[#0255F8]"
              )}
            >
              {selection.odds.toFixed(2)}
            </span>
          </div>
          
          <button
            type="button"
            onClick={handleRemove}
            className="w-8 h-8 flex items-center justify-center text-[16px] text-[#94A3B8] hover:text-[#4A5568] transition-colors focus:outline-none"
            aria-label="Remove selection"
            data-testid={`remove-selection-${selection.selectionId}`}
          >
            ×
          </button>
        </div>
      </div>

      {/* Inline Warning for Odds Drift / Changed */}
      {hasOddsWarning && (
        <div
          className="mt-2 flex items-center justify-between bg-yellow-50/80 border border-yellow-100 rounded px-2.5 py-1.5"
          data-testid={`odds-warning-${selection.selectionId}`}
        >
          <span className="text-[10px] text-yellow-800 font-bold leading-normal flex items-center gap-1">
            ⚠️ Odds changed: {selection.odds.toFixed(2)} → {warning.currentOdds.toFixed(2)}
          </span>
          <button
            type="button"
            onClick={() => store.acceptOddsWarning(selection.selectionId)}
            className="text-[10px] font-bold text-[#0255F8] hover:underline focus:outline-none bg-[#F0F4FF] px-2 py-0.5 rounded"
            data-testid={`accept-odds-${selection.selectionId}`}
          >
            Accept
          </button>
        </div>
      )}

      {/* Inline Warning for Suspended market */}
      {isSuspended && (
        <div
          className="mt-2 bg-red-50 border border-red-100 text-[#DC2626] rounded px-2.5 py-1 text-[10px] font-bold flex items-center gap-1"
          data-testid={`suspended-warning-${selection.selectionId}`}
        >
          🚫 Market suspended — removed
        </div>
      )}
    </div>
  );
}
