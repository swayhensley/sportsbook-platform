/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — bet history row (dense list)

   One tappable slip summary → its detail. Renders the server's numbers verbatim
   (stake, total odds, potential/actual payout) and its stated status. A WON slip
   shows the settledPayout the server posted; anything still open shows the
   server's potentialPayout. No client-side outcome inference, no recompute.
   ───────────────────────────────────────────── */

import { Pressable, Text, View } from "react-native";
import type { BetSlipItem } from "@repo/shared";
import { Mono } from "../Mono";
import { BetStatusBadge } from "./BetStatusBadge";
import { formatKes, formatTxDate } from "../../lib/format";
import { betCopy } from "../../lib/bet-copy";

export function BetHistoryRow({ slip, onPress }: { slip: BetSlipItem; onPress: (id: string) => void }) {
  const copy = betCopy();
  // WON slips carry the server's settledPayout; render it verbatim. Everything
  // else shows the server's potentialPayout — the client decides nothing.
  const showsSettled = slip.status === "WON" && slip.settledPayout !== null;
  const returnLabel = showsSettled ? copy.payout : copy.potentialReturn;
  const returnValue = showsSettled ? (slip.settledPayout as string) : slip.potentialPayout;
  const placedAt = slip.acceptedAt ?? slip.createdAt;

  return (
    <Pressable
      onPress={() => onPress(slip.id)}
      testID={`bet-row-${slip.id}`}
      className="min-h-[44px] border-b border-card-border bg-card px-4 py-3 active:opacity-70"
    >
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <Text className="font-heading text-[11px] uppercase text-text-secondary">
            {copy.betType[slip.type]}
          </Text>
          <Text className="font-body text-[11px] text-text-muted">· {copy.legsCount(slip.legs.length)}</Text>
        </View>
        <BetStatusBadge status={slip.status} label={copy.status[slip.status]} testID={`bet-status-${slip.id}`} />
      </View>

      <View className="mt-2 flex-row items-end justify-between">
        <View className="flex-row gap-4">
          <Labelled label={copy.stake}>
            <Mono className="text-text text-sm">{formatKes(slip.stakeAmount)}</Mono>
          </Labelled>
          <Labelled label={copy.odds}>
            <Mono className="text-text text-sm">{Number(slip.totalOdds).toFixed(2)}</Mono>
          </Labelled>
        </View>
        <Labelled label={returnLabel} alignEnd>
          <Mono className={`text-base ${showsSettled ? "text-state-green" : "text-gold"}`} testID={`bet-return-${slip.id}`}>
            {formatKes(returnValue)}
          </Mono>
        </Labelled>
      </View>

      <Text className="mt-1.5 font-body text-[10px] text-text-muted">
        {copy.placed} {formatTxDate(placedAt)}
      </Text>
    </Pressable>
  );
}

function Labelled({ label, children, alignEnd }: { label: string; children: React.ReactNode; alignEnd?: boolean }) {
  return (
    <View className={alignEnd ? "items-end" : undefined}>
      <Text className="font-body text-[9px] uppercase text-text-muted">{label}</Text>
      {children}
    </View>
  );
}
