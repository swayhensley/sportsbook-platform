import { Text, View } from "react-native";
import { Mono } from "./Mono";

export interface OddsRowProps {
  home: string;
  away: string;
  /** 1 / X / 2 market prices. Mock/static in the scaffold — NO api calls yet. */
  odds: { home: number; draw: number; away: number };
}

function OddsCell({ label, value }: { label: string; value: number }) {
  return (
    <View className="flex-1 items-center rounded-md bg-odds-bg py-2 mx-0.5">
      <Text className="font-body text-[11px] text-text-muted">{label}</Text>
      {/* Odds render in JetBrains Mono, 2 dp — CLAUDE.md §7. */}
      <Mono className="text-odds-text text-base">{value.toFixed(2)}</Mono>
    </View>
  );
}

/**
 * A single match with a 1X2 odds market. Presentational only — mock data in,
 * odds out. The real client will feed this from the API via packages/api-client
 * (extraction is a later PR; ADR-0008 §4).
 */
export function OddsRow({ home, away, odds }: OddsRowProps) {
  return (
    <View className="rounded-lg bg-card border border-card-border p-3">
      <View className="mb-2">
        <Text className="font-body text-sm text-text">{home}</Text>
        <Text className="font-body text-sm text-text-secondary">{away}</Text>
      </View>
      <View className="flex-row">
        <OddsCell label="1" value={odds.home} />
        <OddsCell label="X" value={odds.draw} />
        <OddsCell label="2" value={odds.away} />
      </View>
    </View>
  );
}
