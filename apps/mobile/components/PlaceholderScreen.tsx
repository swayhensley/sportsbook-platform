import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Wordmark } from "./Wordmark";

/**
 * Shared empty-tab shell for the not-yet-built tabs. Real screens are a later PR
 * (ADR-0008: scaffold only — no real screens, no api calls).
 */
export function PlaceholderScreen({ title }: { title: string }) {
  return (
    <View className="flex-1 bg-page">
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="px-4 py-3">
          <Wordmark />
        </View>
      </SafeAreaView>
      <View className="flex-1 items-center justify-center p-6">
        <Text className="font-heading text-xl text-text">{title}</Text>
        <Text className="mt-1 font-body text-sm text-text-muted">Coming soon</Text>
      </View>
    </View>
  );
}
