import { Text, View } from "react-native";
import { Mono } from "./Mono";

/**
 * Formats KES as `KES 1,250.00` (CLAUDE.md §7).
 *
 * We format the NUMBER with Intl (grouping + 2dp) and prefix `KES ` explicitly,
 * rather than `style: "currency"`. Two reasons: (1) it pins the documented
 * "KES ..." code prefix regardless of the engine's CLDR symbol (full-ICU renders
 * "KES", but some builds render the "Ksh" symbol); (2) React Native's Hermes has
 * incomplete `Intl` currency support, so number-only formatting is the portable
 * choice on-device.
 */
function formatKes(amount: number): string {
  const num = new Intl.NumberFormat("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `KES ${num}`;
}

/**
 * Header balance pill. Mock/static in the scaffold — the real value is READ from
 * the server (ledger-computed), never accumulated on-device (ADR-0008 §3).
 */
export function BalancePill({ amount }: { amount: number }) {
  return (
    <View className="rounded-pill bg-primary px-3 py-1.5">
      <Text className="font-body text-[10px] text-text-on-navy opacity-80">
        Balance
      </Text>
      {/* Currency amount in JetBrains Mono — numeric law. */}
      <Mono className="text-text-on-navy text-sm">{formatKes(amount)}</Mono>
    </View>
  );
}
