import { ActivityIndicator, Text, View } from "react-native";
import { AuthButton } from "../auth/AuthButton";
import { OtpInput } from "../auth/OtpInput";
import { Mono } from "../Mono";
import { formatKes } from "../../lib/format";
import { tokens } from "../../theme/tokens";
import type { WithdrawalCopy } from "../../lib/withdrawal-copy";

interface OtpStepProps {
  copy: WithdrawalCopy;
  phone: string;
  expiresIn: number | null;
  onSubmit: (code: string) => void;
  onResend: () => void;
  submitting: boolean;
  errorMsg: string | null;
}

/**
 * The server's step-up challenge (401 OTP_REQUIRED). Reached ONLY because the
 * server asked — the app never inspects the amount to decide a code is needed. The
 * code has already been sent by the time this renders; "send a new code" re-submits
 * the same intent without a code, which makes the server re-challenge.
 */
export function WithdrawOtpStep({ copy, phone, expiresIn, onSubmit, onResend, submitting, errorMsg }: OtpStepProps) {
  return (
    <View className="gap-4 py-2" testID="withdraw-otp">
      <Text className="font-heading text-base text-text">{copy.otpTitle}</Text>
      <Text className="font-body text-sm text-text-secondary">{copy.otpBody(phone)}</Text>

      <OtpInput onComplete={onSubmit} disabled={submitting} autoFocus />

      {expiresIn !== null ? (
        <Mono className="text-text-muted text-xs" testID="withdraw-otp-expiry">
          {copy.otpExpiresIn(expiresIn)}
        </Mono>
      ) : null}

      {errorMsg ? (
        <Text className="font-body text-sm text-state-red" testID="withdraw-otp-error">
          {errorMsg}
        </Text>
      ) : null}

      <AuthButton label={copy.otpResend} onPress={onResend} variant="ghost" testID="withdraw-otp-resend" />
    </View>
  );
}

interface PendingProps {
  copy: WithdrawalCopy;
  secondsLeft: number;
}

/**
 * The wait. Unlike the STK deposit there is NO PIN prompt — B2C pushes the money —
 * so the copy tells the user there is nothing to do, and the countdown runs to the
 * timeout horizon (JetBrains Mono).
 */
export function WithdrawPending({ copy, secondsLeft }: PendingProps) {
  return (
    <View className="items-center gap-4 py-6" testID="withdraw-pending">
      <ActivityIndicator color={tokens.color.primaryCta} />
      <Text className="font-heading text-base text-text text-center">{copy.pendingTitle}</Text>
      <Text className="font-body text-sm text-text-secondary text-center">{copy.pendingBody}</Text>
      <View className="items-center gap-1 pt-2">
        <Text className="font-body text-[11px] text-text-muted">{copy.countdownLabel}</Text>
        <Mono className="text-text text-2xl" testID="withdraw-countdown">
          {secondsLeft}s
        </Mono>
      </View>
    </View>
  );
}

interface ResultProps {
  copy: WithdrawalCopy;
  phase: "completed" | "failed" | "timeout";
  paidAmount: number;
  onReset: () => void;
  /** timeout only — single reconciliation refetch against server truth. */
  onCheckStatus: () => void;
  checking: boolean;
}

/**
 * Terminal-ish outcome, each rendered distinctly. completed/failed are done
 * (failed states plainly that the money is back in the wallet — the server
 * reversed the hold); `timeout` is RECONCILABLE and makes no determinate claim:
 * it leads with "check status" (one server-truth refetch that can still promote it)
 * and points at the balance, which is ground truth.
 */
export function WithdrawResult({ copy, phase, paidAmount, onReset, onCheckStatus, checking }: ResultProps) {
  const view =
    phase === "completed"
      ? { glyph: "✅", title: copy.completedTitle, body: copy.completedBody(formatKes(paidAmount)) }
      : phase === "failed"
        ? { glyph: "⚠️", title: copy.failedTitle, body: copy.failedBody }
        : { glyph: "⏳", title: copy.timeoutTitle, body: copy.timeoutBody };

  return (
    <View className="items-center gap-4 py-6" testID={`withdraw-${phase}`}>
      <Text className="text-4xl">{view.glyph}</Text>
      <Text className="font-heading text-base text-text text-center">{view.title}</Text>
      <Text className="font-body text-sm text-text-secondary text-center">{view.body}</Text>
      {phase === "timeout" ? (
        <View className="w-full gap-2 pt-2">
          <AuthButton
            label={copy.checkStatus}
            onPress={onCheckStatus}
            loading={checking}
            testID="withdraw-check-status"
          />
          <AuthButton label={copy.tryAgain} onPress={onReset} variant="ghost" testID="withdraw-reset" />
        </View>
      ) : (
        <View className="w-full pt-2">
          <AuthButton
            label={phase === "completed" ? copy.done : copy.tryAgain}
            onPress={onReset}
            testID="withdraw-reset"
          />
        </View>
      )}
    </View>
  );
}
