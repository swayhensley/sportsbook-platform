import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
// PROOF: the mobile app consumes packages/shared — the SAME FE/BE contract the
// web client uses (ADR-0008 §3). These are real exports from @repo/shared.
import { COVERED_SPORTS, DEPOSITS_PAUSED_CODE } from "@repo/shared";
import { useSession } from "../../lib/session";
import { Wordmark } from "../../components/Wordmark";
import { BalancePill } from "../../components/BalancePill";
import { OddsRow } from "../../components/OddsRow";
import { Mono } from "../../components/Mono";
import { LiveSportsProbe } from "../../components/LiveSportsProbe";
import { LIVE_API_PROOF } from "../../lib/dev-flags";

// Static/mock fixtures — NO api calls in the scaffold (ADR-0008 §3; scope item 4).
const MOCK_MATCHES = [
  { home: "Gor Mahia", away: "AFC Leopards", odds: { home: 2.1, draw: 3.25, away: 3.4 } },
  { home: "Tusker FC", away: "Bandari FC", odds: { home: 1.85, draw: 3.1, away: 4.5 } },
] as const;

export default function HomeScreen() {
  const { status } = useSession();

  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      {/* Navy brand header */}
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="flex-row items-center justify-between px-4 py-3">
          <Wordmark />
          {/* A guest has no wallet, so there is no balance to state — the pill is
              ABSENT rather than showing a zero or a dash, which would read as an
              empty account instead of no account. */}
          {status === "signedIn" ? <BalancePill amount={1250} /> : null}
        </View>
      </SafeAreaView>

      <ScrollView contentContainerClassName="p-4 gap-3">
        <Text className="font-heading text-lg text-text">Top Matches</Text>
        {MOCK_MATCHES.map((m) => (
          <OddsRow key={`${m.home}-${m.away}`} home={m.home} away={m.away} odds={m.odds} />
        ))}

        {/* Shared-contract proof card — renders values imported from @repo/shared. */}
        <View className="mt-2 rounded-lg bg-card border border-card-border p-3">
          <Text className="font-body text-xs text-text-muted">
            Shared contract (@repo/shared) loaded:
          </Text>
          <Mono className="text-text text-sm">
            {COVERED_SPORTS.length} sports covered · code {DEPOSITS_PAUSED_CODE}
          </Mono>
        </View>

        {/* Live-API proof (dev flag OFF by default) — one real @repo/api-client hook. */}
        {LIVE_API_PROOF ? <LiveSportsProbe /> : null}
      </ScrollView>
    </View>
  );
}
