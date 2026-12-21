import { View } from "react-native";

/** Loading skeleton for the match list — skeletons, never spinners (CLAUDE.md §7). */
export function MatchListSkeleton() {
  return (
    <View testID="match-list-skeleton" className="px-3 pt-3 gap-3">
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} className="bg-card border border-card-border rounded-md p-3 gap-2">
          <View className="h-3 w-1/2 rounded bg-divider" />
          <View className="h-3 w-2/5 rounded bg-divider" />
          <View className="flex-row gap-1.5 pt-1">
            <View className="h-11 flex-1 rounded-md bg-divider" />
            <View className="h-11 flex-1 rounded-md bg-divider" />
            <View className="h-11 flex-1 rounded-md bg-divider" />
          </View>
        </View>
      ))}
    </View>
  );
}
