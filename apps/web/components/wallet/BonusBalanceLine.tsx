"use client";

import { cn } from "@/lib/utils";
import { Gift } from "lucide-react";

/**
 * Whether the bonus balance line should render at all. Hidden only when the
 * bucket is 0 AND there is no live grant (item 1) — a funded-but-drained grant
 * mid-wagering still surfaces so the user always knows a bonus is in play.
 */
export function hasVisibleBonus(
  bonusAmount: string | null | undefined,
  hasLiveGrant = false
): boolean {
  return Number(bonusAmount ?? 0) > 0 || hasLiveGrant;
}

/**
 * The bonus bucket shown as a SEPARATE line beside cash — never summed into one
 * number (a user must always know withdrawable vs bonus). Orange (promos) brand
 * accent; JetBrains Mono for the amount.
 */
export default function BonusBalanceLine({
  bonusAmount,
  hasLiveGrant = false,
  className,
}: {
  bonusAmount: string;
  hasLiveGrant?: boolean;
  className?: string;
}) {
  if (!hasVisibleBonus(bonusAmount, hasLiveGrant)) return null;

  const formatted = Number(bonusAmount).toLocaleString("en-KE", {
    minimumFractionDigits: 2,
  });

  return (
    <div
      data-testid="bonus-balance-line"
      className={cn("flex items-center justify-between", className)}
    >
      <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-orange">
        <Gift size={12} className="text-orange" />
        Bonus
      </span>
      <span className="font-mono text-sm font-bold tabular-nums text-orange">
        KES {formatted}
      </span>
    </div>
  );
}
