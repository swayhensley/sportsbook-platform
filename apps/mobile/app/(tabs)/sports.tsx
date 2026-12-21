import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { ODDS_API_SPORTS, type OddsMatchParsed } from "@repo/shared";
import { useSportOdds } from "@repo/api-client";
import { apiClient } from "../../lib/api-client";
import { Wordmark } from "../../components/Wordmark";
import { SportTabs, type SportTab } from "../../components/betting/SportTabs";
import { MatchRow } from "../../components/betting/MatchRow";
import { MatchListSkeleton } from "../../components/betting/MatchListSkeleton";

// One tab per sport GROUP, keyed by the group's top-priority Odds-API league —
// mirrors apps/web's ODDS_API_SPORTS-driven nav (the DB /sports catalog carries
// no Odds-API key, which is why web sources the lobby from this constant).
const SPORT_TABS: SportTab[] = (() => {
  const byGroup = new Map<string, { apiKey: string; priority: number }>();
  for (const s of ODDS_API_SPORTS) {
    const cur = byGroup.get(s.group);
    if (!cur || s.priority < cur.priority) byGroup.set(s.group, { apiKey: s.apiKey, priority: s.priority });
  }
  return [...byGroup.entries()].map(([group, v]) => ({ group, apiKey: v.apiKey }));
})();

interface LeagueSection {
  league: string;
  data: OddsMatchParsed[];
}

/** Group matches under their league (sportTitle) header. */
function toSections(matches: OddsMatchParsed[]): LeagueSection[] {
  const byLeague = new Map<string, OddsMatchParsed[]>();
  for (const m of matches) {
    const list = byLeague.get(m.sportTitle) ?? [];
    list.push(m);
    byLeague.set(m.sportTitle, list);
  }
  return [...byLeague.entries()].map(([league, data]) => ({ league, data }));
}

export default function SportsScreen() {
  const [activeKey, setActiveKey] = useState<string>(SPORT_TABS[0]?.apiKey ?? "");
  const odds = useSportOdds(apiClient, activeKey);
  const sections = useMemo(() => toSections(odds.data ?? []), [odds.data]);

  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="flex-row items-center justify-between px-4 py-3">
          <Wordmark />
          <Text className="font-heading text-base text-text-on-navy">Sports</Text>
        </View>
        <SportTabs tabs={SPORT_TABS} activeKey={activeKey} onSelect={setActiveKey} />
      </SafeAreaView>

      {odds.isLoading ? (
        <MatchListSkeleton />
      ) : odds.isError ? (
        <View className="items-center py-10 px-6 gap-2" testID="lobby-error">
          <Text className="font-heading text-sm text-text">Unable to load odds</Text>
          <Text className="font-body text-xs text-text-muted text-center">Pull down to retry.</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerClassName="pb-28"
          refreshControl={<RefreshControl refreshing={odds.isFetching} onRefresh={() => void odds.refetch()} />}
        >
          {sections.length === 0 ? (
            <View className="items-center py-10 px-6" testID="lobby-empty">
              <Text className="font-body text-sm text-text-muted text-center">
                No matches available. Pull down to refresh.
              </Text>
            </View>
          ) : (
            sections.map((section) => (
              <View key={section.league}>
                <Text className="bg-page px-3 py-2 font-heading text-[13px] text-text-secondary" testID="league-header">
                  {section.league}
                </Text>
                {section.data.map((m) => (
                  <MatchRow key={m.id} match={m} />
                ))}
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}
