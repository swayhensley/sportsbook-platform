/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — KYC status card (display-only)

   Renders the server's `verificationStatus` verbatim: a toned pill + what it
   means for you + the next action (or that none is needed). The app never grants
   verification — it's admin/manual (ADR-0008 §3). The withdrawal gate is made
   visible here (unverified/pending → "unlocks after verification"; verified →
   "available") without any withdrawal UI.
   ───────────────────────────────────────────── */

import { Text, View } from "react-native";
import type { VerificationStatus } from "@repo/shared";
import type { AccountCopy } from "../../lib/account-copy";

type Tone = "positive" | "pending" | "negative";

/** Map a KYC state to a display tone. Verified = go; pending/not-started = wait; rejected = stop. */
export function kycTone(status: VerificationStatus): Tone {
  switch (status) {
    case "VERIFIED":
      return "positive";
    case "REJECTED":
      return "negative";
    case "PENDING":
    case "NOT_STARTED":
    default:
      return "pending";
  }
}

const TONE_BOX: Record<Tone, string> = {
  positive: "bg-state-green/10 border-state-green/30",
  pending: "bg-gold/10 border-gold/30",
  negative: "bg-state-red/10 border-state-red/30",
};

const TONE_TEXT: Record<Tone, string> = {
  positive: "text-state-green",
  pending: "text-gold",
  negative: "text-state-red",
};

export function KycStatusCard({ status, copy }: { status: VerificationStatus; copy: AccountCopy }) {
  const tone = kycTone(status);
  const c = copy.kyc[status];
  return (
    <View className="rounded-lg border border-card-border bg-card p-4 gap-2.5" testID={`kyc-card-${status}`}>
      <View className="flex-row items-center justify-between">
        <Text className="font-heading text-sm text-text">{copy.kycTitle}</Text>
        <View className={`self-start rounded-full border px-2.5 py-0.5 ${TONE_BOX[tone]}`}>
          <Text className={`font-heading text-[10px] uppercase ${TONE_TEXT[tone]}`} testID="kyc-status-label">
            {c.label}
          </Text>
        </View>
      </View>
      <Text className="font-body text-xs text-text-secondary" testID="kyc-meaning">
        {c.meaning}
      </Text>
      <Text className="font-body text-xs text-text-muted" testID="kyc-next-action">
        {c.nextAction}
      </Text>
    </View>
  );
}
