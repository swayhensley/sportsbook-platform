"use client";

import { Gift } from "lucide-react";

/**
 * The slip is bonus-funded when there is a live grant AND the whole stake fits
 * within the bonus balance (D2 no-mix — bonus is spent before cash). The moment
 * the stake exceeds the bonus balance this flips false, so the indicator
 * DISAPPEARING is itself the warning that a BONUS_STAKE_EXCEEDS rejection looms.
 */
export function isBonusFunded(
  stake: number,
  bonusAmount: string,
  hasLiveGrant: boolean
): boolean {
  return hasLiveGrant && stake > 0 && stake <= Number(bonusAmount);
}

/**
 * "Paying with bonus" indicator shown on the slip BEFORE placement so the user
 * knows which money they're spending. Renders nothing when the slip is not
 * bonus-funded.
 */
export default function BonusFundingIndicator({
  stake,
  bonusAmount,
  hasLiveGrant,
}: {
  stake: number;
  bonusAmount: string;
  hasLiveGrant: boolean;
}) {
  if (!isBonusFunded(stake, bonusAmount, hasLiveGrant)) return null;

  return (
    <div
      data-testid="bonus-funding-indicator"
      className="flex items-center gap-1.5 rounded-lg border border-orange/25 bg-orange/10 px-2.5 py-1.5 text-[10px] font-bold text-orange"
    >
      <Gift size={12} className="text-orange" />
      Paying with bonus
    </div>
  );
}
