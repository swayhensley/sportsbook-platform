import { Text, View } from "react-native";
import { AuthField } from "../auth/AuthField";
import { AuthButton } from "../auth/AuthButton";
import { PausedBanner } from "./PausedBanner";
import { Mono } from "../Mono";
import type { WithdrawalCopy } from "../../lib/withdrawal-copy";

interface WithdrawFormProps {
  copy: WithdrawalCopy;
  amount: string;
  onAmountChange: (value: string) => void;
  /** The account's REGISTERED M-Pesa number — the payout destination. */
  phone: string;
  onSubmit: () => void;
  submitting: boolean;
  paused: boolean;
  errorMsg: string | null;
}

/**
 * The withdrawal intake form. The destination is READ-ONLY: it is the account's
 * registered M-Pesa number, rendered as text rather than an editable field.
 *
 * (The API's RequestWithdrawalSchema would technically accept any Kenyan number,
 * and web exposes an editable field — but the step-up OTP is delivered to the
 * SUBMITTED number, so a free-entry payout destination lets a stolen session both
 * redirect the money and receive its own approval code. The app declines to offer
 * that affordance; it sends the number the server already knows.)
 *
 * When withdrawals are paused the banner shows and submit is disabled — a designed
 * state, not an error.
 */
export function WithdrawForm(props: WithdrawFormProps) {
  const { copy, amount, onAmountChange, phone, onSubmit, submitting, paused, errorMsg } = props;
  return (
    <View className="gap-4">
      {paused ? (
        <PausedBanner title={copy.pausedTitle} body={copy.pausedBody} testID="withdrawals-paused-banner" />
      ) : null}

      <AuthField
        label={copy.amountLabel}
        mono
        keyboardType="number-pad"
        placeholder={copy.amountPlaceholder}
        value={amount}
        onChangeText={onAmountChange}
        editable={!paused}
        testID="withdraw-amount"
      />

      <View className="gap-1">
        <Text className="font-body text-xs text-text-muted">{copy.destinationLabel}</Text>
        <View className="min-h-[48px] justify-center rounded-md border border-card-border bg-card px-3">
          <Mono className="text-text text-sm" testID="withdraw-destination">
            {phone}
          </Mono>
        </View>
        <Text className="font-body text-[11px] text-text-muted">{copy.destinationHint}</Text>
      </View>

      {errorMsg ? (
        <Text className="font-body text-sm text-state-red" testID="withdraw-error">
          {errorMsg}
        </Text>
      ) : null}

      <AuthButton
        label={submitting ? copy.submitting : copy.submit}
        onPress={onSubmit}
        loading={submitting}
        disabled={paused}
        testID="withdraw-submit"
      />
    </View>
  );
}
