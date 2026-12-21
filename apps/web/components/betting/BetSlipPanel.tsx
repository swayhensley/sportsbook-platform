"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useBetSlipStore, potentialReturn, accaOdds, isValid } from "@/store/betSlip.store";
import { cn } from "@/lib/utils";
import SelectionRow from "./SelectionRow";
import StakeInput from "./StakeInput";
import type { SlipBetType } from "@repo/shared";
import { usePlaceBet } from "@/hooks/usePlaceBet";

function useAnimatedNumber(value: number, duration: number = 150) {
  const [displayValue, setDisplayValue] = useState(value);
  const prevValueRef = useRef(value);

  useEffect(() => {
    const startValue = prevValueRef.current;
    const endValue = value;

    if (endValue <= startValue) {
      setDisplayValue(endValue);
      prevValueRef.current = endValue;
      return;
    }

    const startTime = performance.now();
    let animationFrameId: number;

    const updateNumber = (currentTime: number) => {
      const elapsedTime = currentTime - startTime;
      if (elapsedTime >= duration) {
        setDisplayValue(endValue);
        prevValueRef.current = endValue;
      } else {
        const progress = elapsedTime / duration;
        const currentVal = startValue + (endValue - startValue) * progress;
        setDisplayValue(currentVal);
        animationFrameId = requestAnimationFrame(updateNumber);
      }
    };

    animationFrameId = requestAnimationFrame(updateNumber);
    return () => cancelAnimationFrame(animationFrameId);
  }, [value, duration]);

  return displayValue;
}

function ReceiptIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="#E8ECF0"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-10 h-10 select-none text-[#E8ECF0] mb-3"
      data-testid="receipt-icon"
    >
      <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z" />
      <line x1="8" y1="8" x2="16" y2="8" />
      <line x1="8" y1="12" x2="16" y2="12" />
      <line x1="8" y1="16" x2="15" y2="16" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" data-testid="place-bet-spinner">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
  );
}

export default function BetSlipPanel() {
  const store = useBetSlipStore();
  const selections = store.selections;
  const count = selections.length;

  const placeBetMutation = usePlaceBet();

  const totalReturn = potentialReturn(selections, store.stake, store.betType);
  const animatedReturn = useAnimatedNumber(totalReturn, 150);

  const isBetValid = isValid(selections, store.stake);
  const isPlaceBetDisabled = !isBetValid || store.isSubmitting;

  const tabs: { id: SlipBetType; label: string }[] = [
    { id: "single", label: "Single" },
    { id: "acca", label: "Acca" },
    { id: "multiples", label: "Multiples" },
  ];

  return (
    <div
      className="w-[280px] h-full bg-white border-l border-[#E8ECF0] flex flex-col select-none"
      data-testid="betslip-panel"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#E8ECF0]">
        <h3 className="text-[14px] font-semibold text-[#0D1117]">Bet Slip</h3>
        <span
          className="bg-[#0255F8] text-white text-[11px] font-bold px-2 py-0.5 rounded-full font-mono tabular-nums"
          data-testid="selection-count-badge"
        >
          {count}
        </span>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-[#E8ECF0]" data-testid="betslip-tabs">
        {tabs.map((tab) => {
          const isActive = store.betType === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => store.setBetType(tab.id)}
              className={cn(
                "py-2.5 text-center text-[12px] font-semibold border-b-2 transition-all focus:outline-none",
                isActive
                  ? "border-[#0255F8] text-[#0255F8]"
                  : "border-transparent text-[#4A5568] hover:text-[#0D1117]"
              )}
              data-testid={`betslip-tab-${tab.id}`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {count === 0 ? (
          <div
            className="flex flex-col items-center justify-center h-full px-6 py-12 text-center"
            data-testid="betslip-empty-state"
          >
            <ReceiptIcon />
            <p className="text-[14px] font-semibold text-[#4A5568] mb-1">
              Your bet slip is empty
            </p>
            <p className="text-[12px] text-[#94A3B8] font-medium leading-normal">
              Tap any odds to add a selection
            </p>
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#F5F7FA]" data-testid="betslip-selection-list">
            {selections.map((selection) => (
              <SelectionRow key={selection.selectionId} selection={selection} />
            ))}
          </div>
        )}
      </div>

      {/* Footer / Summary Area */}
      <div className="border-t border-[#E8ECF0] p-4 bg-white flex flex-col">
        {/* Acca Odds Row */}
        {store.betType === "acca" && count > 1 && (
          <div
            className="flex items-center justify-between mb-3.5 select-none animate-fade-in"
            data-testid="acca-odds-row"
          >
            <span className="text-[12px] font-semibold text-[#4A5568]">Total Odds</span>
            <span className="text-[14px] font-bold font-mono text-[#0D1117] tabular-nums">
              {accaOdds(selections).toFixed(2)}
            </span>
          </div>
        )}

        {/* Stake Input */}
        <div className="mb-3.5">
          <StakeInput />
        </div>

        {/* Insufficient Funds Warning */}
        {store.insufficientFundsError && (
          <div
            className="mb-3.5 flex flex-col bg-red-50 border border-red-100 rounded p-2.5 text-center select-none"
            data-testid="insufficient-funds-warning"
          >
            <span className="text-[11px] text-[#DC2626] font-bold leading-tight">
              {store.insufficientFundsError}
            </span>
            <Link
              href="/account/wallet?tab=deposit"
              className="mt-2 inline-flex items-center justify-center h-8 text-[11px] font-bold text-white bg-[#0255F8] hover:bg-[#0244D4] rounded transition-colors text-center w-full focus:outline-none"
            >
              Deposit
            </Link>
          </div>
        )}

        {/* Returns Row */}
        <div className="flex items-center justify-between mb-4 select-none">
          <span className="text-[12px] font-semibold text-[#4A5568]">To return</span>
          <span
            className="text-[16px] font-bold font-mono text-[#D4A843] tabular-nums text-right"
            data-testid="potential-return"
          >
            KES {animatedReturn.toFixed(2)}
          </span>
        </div>

        {/* Place Bet Button */}
        <button
          type="button"
          disabled={isPlaceBetDisabled}
          onClick={() => placeBetMutation.mutate()}
          className={cn(
            "w-full h-11 rounded-[8px] bg-[#0255F8] text-white font-semibold text-[14px] transition-all focus:outline-none flex items-center justify-center",
            isPlaceBetDisabled
              ? "opacity-40 cursor-not-allowed"
              : "hover:bg-[#0244D4] active:scale-[0.98]"
          )}
          data-testid="place-bet-button"
        >
          {store.isSubmitting ? (
            <span className="flex items-center justify-center font-bold">
              <Spinner />
              Placing bet...
            </span>
          ) : (
            "Place Bet"
          )}
        </button>
      </div>
    </div>
  );
}
