/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — bet slip detail (render-only)

   Per-selection breakdown with each leg's outcome AS THE SERVER STATES IT. No
   client-side outcome inference, no payout recompute — every number and every
   leg status is the server's, rendered verbatim (ADR-0008 §3). Exported as a
   view that takes `betId` so it is testable without a navigation container; the
   route wrapper (app/bets/[id]) supplies the id from the URL.
   ───────────────────────────────────────────── */

import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { useBetDetail } from "@repo/api-client";
import type { BetLegItem, BetSlipItem } from "@repo/shared";
import { apiClient } from "../../lib/api-client";
import { betCopy } from "../../lib/bet-copy";
import { Mono } from "../Mono";
import { BetStatusBadge } from "./BetStatusBadge";
import { BetHistorySkeleton } from "./BetHistorySkeleton";
import { formatKes, formatTxDate } from "../../lib/format";

export function BetDetail({ betId }: { betId: string | null }) {
  const router = useRouter();
  const copy = betCopy();
  const query = useBetDetail(apiClient, betId);

  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="flex-row items-center gap-3 px-4 py-3">
          <Pressable onPress={() => router.back()} testID="bet-detail-back" hitSlop={8}>
            <Text className="text-text-on-navy text-lg">←</Text>
          </Pressable>
          <Text className="font-heading text-base text-text-on-navy">{copy.detailTitle}</Text>
        </View>
      </SafeAreaView>

      {query.isLoading ? (
        <BetHistorySkeleton />
      ) : query.isError || !query.data ? (
        <View className="items-center gap-2 px-6 py-16" testID="bet-detail-error">
          <Text className="font-heading text-sm text-text">{copy.notFound}</Text>
        </View>
      ) : (
        <DetailBody slip={query.data} />
      )}
    </View>
  );
}

function DetailBody({ slip }: { slip: BetSlipItem }) {
  const copy = betCopy();
  const showsSettled = slip.status === "WON" && slip.settledPayout !== null;
  const placedAt = slip.acceptedAt ?? slip.createdAt;

  return (
    <ScrollView contentContainerClassName="p-4 gap-4 pb-16" testID="bet-detail">
      {/* Summary */}
      <View className="rounded-xl border border-card-border bg-card p-4 gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="font-heading text-sm text-text">{copy.betType[slip.type]}</Text>
          <BetStatusBadge status={slip.status} label={copy.status[slip.status]} testID="bet-detail-status" />
        </View>
        <View className="h-px bg-divider" />
        <SummaryRow label={copy.stake} value={formatKes(slip.stakeAmount)} />
        <SummaryRow label={copy.odds} value={Number(slip.totalOdds).toFixed(2)} />
        <SummaryRow
          label={showsSettled ? copy.payout : copy.potentialReturn}
          value={formatKes(showsSettled ? (slip.settledPayout as string) : slip.potentialPayout)}
          valueClassName={showsSettled ? "text-state-green" : "text-gold"}
          testID="bet-detail-return"
        />
        <View className="h-px bg-divider" />
        <SummaryRow label={copy.placed} value={formatTxDate(placedAt)} mono={false} />
        {slip.settledAt ? <SummaryRow label={copy.settled} value={formatTxDate(slip.settledAt)} mono={false} /> : null}
      </View>

      {/* Per-selection breakdown */}
      <View className="gap-2">
        <Text className="font-heading text-xs uppercase text-text-secondary">{copy.selections}</Text>
        {slip.legs.map((leg) => (
          <LegCard key={leg.id} leg={leg} />
        ))}
      </View>
    </ScrollView>
  );
}

function LegCard({ leg }: { leg: BetLegItem }) {
  const copy = betCopy();
  return (
    <View className="rounded-md border border-card-border bg-card p-3 gap-1.5" testID={`bet-leg-${leg.id}`}>
      <View className="flex-row items-start justify-between gap-2">
        <Text className="flex-1 font-body text-xs text-text" numberOfLines={2}>
          {leg.eventName}
        </Text>
        <BetStatusBadge status={leg.status} label={copy.legStatus[leg.status]} testID={`bet-leg-status-${leg.id}`} />
      </View>
      <View className="flex-row items-center justify-between">
        <Text className="font-body text-[11px] text-text-secondary" numberOfLines={1}>
          {copy.pick}: <Text className="text-text">{leg.selectionName}</Text> · {leg.marketName}
        </Text>
        <Mono className="text-odds-text text-sm">{Number(leg.odds).toFixed(2)}</Mono>
      </View>
      {leg.result ? (
        <Text className="font-body text-[11px] text-text-muted" testID={`bet-leg-result-${leg.id}`}>
          {copy.outcome}: <Text className="font-mono text-text-secondary">{leg.result}</Text>
        </Text>
      ) : null}
    </View>
  );
}

function SummaryRow({
  label,
  value,
  valueClassName,
  mono = true,
  testID,
}: {
  label: string;
  value: string;
  valueClassName?: string;
  mono?: boolean;
  testID?: string;
}) {
  return (
    <View className="flex-row items-center justify-between">
      <Text className="font-body text-xs text-text-muted">{label}</Text>
      {mono ? (
        <Mono className={`text-sm text-text ${valueClassName ?? ""}`} testID={testID}>
          {value}
        </Mono>
      ) : (
        <Text className="font-body text-sm text-text" testID={testID}>
          {value}
        </Text>
      )}
    </View>
  );
}
