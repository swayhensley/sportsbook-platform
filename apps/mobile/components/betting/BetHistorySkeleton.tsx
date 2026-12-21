import { View } from "react-native";

/** Loading skeleton for the My Bets list — skeletons, never spinners (CLAUDE.md §7). */
export function BetHistorySkeleton() {
  return (
    <View testID="bet-history-skeleton" className="px-4 pt-3 gap-3">
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} className="bg-card border border-card-border rounded-md p-3 gap-2">
          <View className="flex-row justify-between">
            <View className="h-3 w-1/3 rounded bg-divider" />
            <View className="h-4 w-14 rounded-full bg-divider" />
          </View>
          <View className="flex-row justify-between pt-1">
            <View className="h-4 w-2/5 rounded bg-divider" />
            <View className="h-5 w-1/4 rounded bg-divider" />
          </View>
        </View>
      ))}
    </View>
  );
}
