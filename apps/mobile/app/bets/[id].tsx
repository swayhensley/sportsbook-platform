import { useLocalSearchParams } from "expo-router";
import { BetDetail } from "../../components/betting/BetDetail";

/** Slip detail route — supplies the slip id from the URL to the render-only view. */
export default function BetDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BetDetail betId={id ?? null} />;
}
