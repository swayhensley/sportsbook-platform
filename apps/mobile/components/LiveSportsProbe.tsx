import { ActivityIndicator, Text, View } from "react-native";
// PROOF (ADR-0008 §4): the mobile app consumes a REAL @repo/api-client hook —
// the SAME transport + TanStack Query surface the web app uses — hitting the
// public GET /sports endpoint through the Bearer-mode mobile client. Rendered
// only when the LIVE_API_PROOF dev flag is on (see lib/dev-flags.ts).
import { useSportsCatalog } from "@repo/api-client";
import { apiClient } from "../lib/api-client";
import { Mono } from "./Mono";

export function LiveSportsProbe() {
  const { data, isLoading, isError, error } = useSportsCatalog(apiClient);

  return (
    <View className="mt-2 rounded-lg bg-card border border-card-border p-3">
      <Text className="font-body text-xs text-text-muted">
        Live API proof — GET /sports via @repo/api-client:
      </Text>
      {isLoading ? (
        <ActivityIndicator className="mt-2" />
      ) : isError ? (
        <Mono className="text-danger text-sm mt-1">
          unreachable: {error instanceof Error ? error.message : "error"}
        </Mono>
      ) : (
        <Mono className="text-text text-sm mt-1">
          {data?.length ?? 0} sports from API · {data?.map((s) => s.slug).slice(0, 3).join(", ")}
        </Mono>
      )}
    </View>
  );
}
