import { Text, View } from "react-native";
import type { OddsMatchParsed } from "@repo/shared";
import { Mono } from "../Mono";
import { OddsButton } from "./OddsButton";
import { useBetSlip, type SlipSelection } from "../../lib/betslip";

/** HH:MM kickoff (local), or LIVE. Display-only. */
function kickoff(match: OddsMatchParsed): string {
  if (match.isLive) return "LIVE";
  const d = new Date(match.commenceTime);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-KE", { hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

type Outcome = "home" | "draw" | "away";

export function MatchRow({ match }: { match: OddsMatchParsed }) {
  const slip = useBetSlip();

  // Build the shared Selection for one 1X2 outcome, or null if not bettable
  // (no odds or no selectionId — the outcome can't be placed).
  function outcome(kind: Outcome, label: string, oddsStr: string | null, selectionId?: string) {
    const bettable = oddsStr !== null && oddsStr !== "—" && Boolean(selectionId);
    const selection: Omit<SlipSelection, "addedAt"> | null = bettable
      ? {
          selectionId: selectionId as string,
          eventId: match.id,
          odds: parseFloat(oddsStr as string),
          homeTeam: match.homeTeam,
          awayTeam: match.awayTeam,
          league: match.sportTitle,
          market: kind,
          marketName: "Match Winner",
          isLive: match.isLive,
        }
      : null;
    return {
      label,
      odds: bettable ? oddsStr : null,
      selected: selection ? slip.has(selection.selectionId) : false,
      onPress: () => selection && slip.addSelection(selection),
    };
  }

  const home = outcome("home", "1", match.odds.home, match.odds.homeSelectionId);
  const draw = outcome("draw", "X", match.odds.draw, match.odds.drawSelectionId);
  const away = outcome("away", "2", match.odds.away, match.odds.awaySelectionId);

  return (
    <View className="bg-card border-b border-card-border px-3 py-2.5" testID={`match-${match.id}`}>
      <View className="flex-row items-center justify-between mb-2">
        <View className="flex-1 pr-2">
          <Text className="font-body text-sm text-text" numberOfLines={1}>
            {match.homeTeam}
          </Text>
          <Text className="font-body text-sm text-text" numberOfLines={1}>
            {match.awayTeam}
          </Text>
        </View>
        <Mono className={`text-[11px] ${match.isLive ? "text-state-green" : "text-text-muted"}`}>{kickoff(match)}</Mono>
      </View>
      <View className="flex-row gap-1.5">
        <OddsButton {...home} testID={`odds-${match.id}-home`} />
        <OddsButton {...draw} testID={`odds-${match.id}-draw`} />
        <OddsButton {...away} testID={`odds-${match.id}-away`} />
      </View>
    </View>
  );
}
