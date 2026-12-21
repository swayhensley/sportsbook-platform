"use client";

import React, { useState } from "react";
import { useBetSlipStore } from "@/store/betSlip.store";
import { cn } from "@/lib/utils";

export default function StakeInput() {
  const store = useBetSlipStore();
  const [isFocused, setIsFocused] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === "") {
      store.updateStake("");
      return;
    }
    // Allow only digits and at most one decimal point
    const regex = /^\d*\.?\d*$/;
    if (regex.test(val)) {
      store.updateStake(val);
    }
  };

  const handleQuickStake = (amount: number) => {
    const currentVal = store.stake || 0;
    const newVal = currentVal + amount;
    store.updateStake(newVal.toString());
  };

  const pills = [100, 500, 1000, 5000];

  return (
    <div className="flex flex-col w-full select-none" data-testid="stake-input-container">
      {/* Input container: full width 44px radius 8px, #F5F7FA bg, focus border 1.5px #0255F8 */}
      <div
        className={cn(
          "flex items-center w-full h-11 rounded-[8px] bg-[#F5F7FA] border border-transparent transition-all duration-150",
          isFocused && "border-[#0255F8] ring-[0.5px] ring-[#0255F8]"
        )}
        style={{ borderWidth: isFocused ? "1.5px" : "1px" }}
      >
        <span className="text-[13px] font-bold font-mono text-[#94A3B8] pl-3 select-none">
          KES
        </span>
        <input
          type="text"
          value={store.stakeInput}
          onChange={handleChange}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder="0.00"
          className="flex-1 bg-transparent text-right font-mono text-[15px] font-semibold text-[#0D1117] pr-3 focus:outline-none placeholder-[#94A3B8]/60"
          data-testid="stake-amount-input"
        />
      </div>

      {/* Quick-stake pills below: +100 +500 +1,000 +5,000 */}
      {/* #F0F4FF bg #2B3990 text 11px mono; tap adds to current stake */}
      <div className="grid grid-cols-4 gap-1.5 mt-2">
        {pills.map((pill) => (
          <button
            key={pill}
            type="button"
            onClick={() => handleQuickStake(pill)}
            className="flex items-center justify-center py-1.5 rounded-[4px] bg-[#F0F4FF] text-[#2B3990] font-mono text-[11px] font-bold hover:bg-[#0255F8] hover:text-white transition-all focus:outline-none"
            data-testid={`quick-stake-${pill}`}
          >
            +{pill.toLocaleString("en-US")}
          </button>
        ))}
      </div>
    </div>
  );
}
