import { Text, View } from "react-native";
import { Mono } from "../Mono";
import { formatKes } from "../../lib/format";

interface BalanceCardProps {
  available: string | null;
  bonus: string | null;
  availableLabel: string;
  bonusLabel: string;
  loading?: boolean;
}

/**
 * The two segregated buckets, both READ from the server (ledger-computed), never
 * accumulated on-device. Every amount renders in JetBrains Mono (numeric law).
 */
export function BalanceCard({ available, bonus, availableLabel, bonusLabel, loading }: BalanceCardProps) {
  return (
    <View className="rounded-xl bg-topbar p-5 gap-4">
      <View className="gap-1">
        <Text className="font-body text-xs text-text-on-navy opacity-70">{availableLabel}</Text>
        <Mono className="text-text-on-navy text-3xl" testID="wallet-available">
          {loading ? "…" : formatKes(available ?? "0")}
        </Mono>
      </View>
      <View className="h-px bg-white/15" />
      <View className="flex-row items-center justify-between">
        <Text className="font-body text-xs text-text-on-navy opacity-70">{bonusLabel}</Text>
        <Mono className="text-text-on-navy text-base opacity-90" testID="wallet-bonus">
          {loading ? "…" : formatKes(bonus ?? "0")}
        </Mono>
      </View>
    </View>
  );
}
