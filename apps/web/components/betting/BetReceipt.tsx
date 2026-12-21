"use client";

import React from "react";
import type { BetSlipItem } from "@repo/shared";

interface BetReceiptProps {
  bet: BetSlipItem;
}

const formatCurrency = (val: string | number | undefined) => {
  if (val === undefined) return "0.00";
  const num = typeof val === "string" ? parseFloat(val) : val;
  if (isNaN(num)) return "0.00";
  return num.toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export default function BetReceipt({ bet }: BetReceiptProps) {
  const displayId = bet.id.slice(0, 8).toUpperCase();
  const dateObj = new Date(bet.acceptedAt || bet.createdAt);
  const formattedDate = !isNaN(dateObj.getTime())
    ? dateObj.toLocaleString("en-KE", {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      })
    : "";

  return (
    <div
      data-testid="bet-receipt-card"
      className="w-full bg-white rounded-xl border border-[#E8ECF0] p-5 shadow-sm text-left flex flex-col gap-4"
    >
      {/* Bet ID Header */}
      <div className="flex items-center justify-between border-b border-[#F5F7FA] pb-3">
        <span className="text-[12px] font-semibold text-[#0D1117] font-heading">
          Bet Receipt
        </span>
        <span
          data-testid="receipt-bet-id"
          className="text-[12px] font-mono text-[#94A3B8]"
        >
          #{displayId}
        </span>
      </div>

      {/* Selections List */}
      <div className="flex flex-col gap-3">
        {bet.legs.map((leg) => (
          <div
            key={leg.id}
            data-testid={`receipt-selection-${leg.id}`}
            className="flex flex-col gap-1 border-b border-[#F5F7FA] pb-2 last:border-0 last:pb-0"
          >
            <div className="flex justify-between items-start gap-2">
              <span className="text-sm font-semibold text-[#0D1117] leading-tight font-heading">
                {leg.eventName}
              </span>
              <span className="text-sm font-mono font-semibold text-[#0D1117]">
                {formatCurrency(leg.odds)}
              </span>
            </div>
            <div className="text-xs text-[#4A5568]">
              {leg.marketName} — {leg.selectionName}
            </div>
          </div>
        ))}
      </div>

      {/* Divider */}
      <hr className="border-t border-[#E8ECF0]" />

      {/* Financials */}
      <div className="flex flex-col gap-2">
        {/* Stake */}
        <div className="flex justify-between items-center text-sm">
          <span className="text-[#4A5568]">Stake</span>
          <span data-testid="receipt-stake" className="font-mono text-[#0D1117]">
            KES {formatCurrency(bet.stakeAmount)}
          </span>
        </div>

        {/* Excise Tax */}
        <div className="flex justify-between items-center text-sm">
          <span className="text-[#94A3B8]">Excise Tax (12.5%)</span>
          <span data-testid="receipt-excise-tax" className="font-mono text-[#94A3B8]">
            KES {formatCurrency(bet.metadata?.exciseTax ?? "0.00")}
          </span>
        </div>

        {/* Potential Return */}
        <div className="flex justify-between items-center mt-1">
          <span className="text-sm font-semibold text-[#0D1117]">To Return</span>
          <span
            data-testid="receipt-potential-return"
            className="text-lg font-mono font-semibold text-[#D4A843]"
          >
            KES {formatCurrency(bet.potentialPayout)}
          </span>
        </div>
      </div>

      {/* WHT Note & Placed At */}
      <div className="flex flex-col gap-1 mt-1 border-t border-[#F5F7FA] pt-3 text-[10px] text-[#94A3B8]">
        <div>* 20% WHT applied to net winnings.</div>
        <div data-testid="receipt-placed-at" className="font-mono mt-1 text-[11px]">
          Placed at: {formattedDate}
        </div>
      </div>
    </div>
  );
}
