/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — bet status pill

   Renders a slip's server-stated status as a coloured pill. The LABEL is
   localized (betCopy); the TONE is derived from the status here, because a
   colour is presentation, not language. Render-only — the status is whatever the
   server says, never inferred from legs or payouts (ADR-0008 §3).
   ───────────────────────────────────────────── */

import { Text, View } from "react-native";
import type { BetStatus } from "@repo/shared";

type Tone = "positive" | "negative" | "active" | "cashed" | "muted";

/** Map a slip status to a display tone. Neutral fallback keeps unknowns legible. */
export function statusTone(status: BetStatus): Tone {
  switch (status) {
    case "WON":
      return "positive";
    case "LOST":
      return "negative";
    case "CASHED_OUT":
      return "cashed";
    case "PENDING":
    case "ACCEPTED":
    case "OPEN":
      return "active";
    case "REJECTED":
    case "VOID":
      return "muted";
    case "SETTLED":
    default:
      return "muted";
  }
}

const TONE_BOX: Record<Tone, string> = {
  positive: "bg-state-green/10 border-state-green/30",
  negative: "bg-state-red/10 border-state-red/30",
  active: "bg-primary/10 border-primary/30",
  cashed: "bg-gold/10 border-gold/30",
  muted: "bg-card border-card-border",
};

const TONE_TEXT: Record<Tone, string> = {
  positive: "text-state-green",
  negative: "text-state-red",
  active: "text-primary",
  cashed: "text-gold",
  muted: "text-text-muted",
};

export function BetStatusBadge({ status, label, testID }: { status: BetStatus; label: string; testID?: string }) {
  const tone = statusTone(status);
  return (
    <View className={`self-start rounded-full border px-2 py-0.5 ${TONE_BOX[tone]}`} testID={testID}>
      <Text className={`font-heading text-[10px] uppercase ${TONE_TEXT[tone]}`}>{label}</Text>
    </View>
  );
}
