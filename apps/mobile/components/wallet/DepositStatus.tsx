import { ActivityIndicator, Text, View } from "react-native";
import { AuthButton } from "../auth/AuthButton";
import { Mono } from "../Mono";
import { formatKes } from "../../lib/format";
import { tokens } from "../../theme/tokens";
import type { DepositCopy } from "../../lib/deposit-copy";

interface PendingProps {
  copy: DepositCopy;
  secondsLeft: number;
}

/**
 * The heart of the flow while the M-Pesa prompt is OUTSIDE our app: guidance to
 * check the phone + a live countdown to the timeout horizon (JetBrains Mono).
 */
export function DepositPending({ copy, secondsLeft }: PendingProps) {
  return (
    <View className="items-center gap-4 py-6" testID="deposit-pending">
      <ActivityIndicator color={tokens.color.primaryCta} />
      <Text className="font-heading text-base text-text text-center">{copy.pendingTitle}</Text>
      <Text className="font-body text-sm text-text-secondary text-center">{copy.pendingBody}</Text>
      <View className="items-center gap-1 pt-2">
        <Text className="font-body text-[11px] text-text-muted">{copy.countdownLabel}</Text>
        <Mono className="text-text text-2xl" testID="deposit-countdown">
          {secondsLeft}s
        </Mono>
      </View>
    </View>
  );
}

interface ResultProps {
  copy: DepositCopy;
  phase: "completed" | "failed" | "timeout";
  creditedAmount: number;
  onReset: () => void;
  /** timeout only — single reconciliation refetch against server truth. */
  onCheckStatus: () => void;
  checking: boolean;
}

/**
 * Terminal-ish outcome. completed/failed are done; `timeout` is RECONCILABLE —
 * it leads with "check status" (one server-truth refetch that can still promote
 * it to completed) and keeps "try again" as the secondary, indeterminate copy.
 */
export function DepositResult({ copy, phase, creditedAmount, onReset, onCheckStatus, checking }: ResultProps) {
  const view =
    phase === "completed"
      ? { glyph: "✅", title: copy.completedTitle, body: copy.completedBody(formatKes(creditedAmount)) }
      : phase === "failed"
        ? { glyph: "⚠️", title: copy.failedTitle, body: copy.failedBody }
        : { glyph: "⏳", title: copy.timeoutTitle, body: copy.timeoutBody };

  return (
    <View className="items-center gap-4 py-6" testID={`deposit-${phase}`}>
      <Text className="text-4xl">{view.glyph}</Text>
      <Text className="font-heading text-base text-text text-center">{view.title}</Text>
      <Text className="font-body text-sm text-text-secondary text-center">{view.body}</Text>
      {phase === "timeout" ? (
        <View className="w-full gap-2 pt-2">
          <AuthButton
            label={copy.checkStatus}
            onPress={onCheckStatus}
            loading={checking}
            testID="deposit-check-status"
          />
          <AuthButton label={copy.tryAgain} onPress={onReset} variant="ghost" testID="deposit-reset" />
        </View>
      ) : (
        <View className="w-full pt-2">
          <AuthButton label={phase === "completed" ? copy.done : copy.tryAgain} onPress={onReset} testID="deposit-reset" />
        </View>
      )}
    </View>
  );
}
