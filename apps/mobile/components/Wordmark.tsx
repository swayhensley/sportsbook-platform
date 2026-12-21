import { Text, View } from "react-native";

/**
 * Sportsbook Platform wordmark — "Unda" in white, "bet" in brand orange, on the navy header.
 * Uses the Sora heading face.
 */
export function Wordmark() {
  return (
    <View className="flex-row items-center">
      <Text className="font-heading text-2xl text-text-on-navy">Unda</Text>
      <Text className="font-heading text-2xl text-orange">bet</Text>
    </View>
  );
}
