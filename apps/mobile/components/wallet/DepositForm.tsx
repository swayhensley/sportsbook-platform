import { Text, View } from "react-native";
import { AuthField } from "../auth/AuthField";
import { AuthButton } from "../auth/AuthButton";
import { AmountPresets } from "./AmountPresets";
import { PausedBanner } from "./PausedBanner";
import type { DepositCopy } from "../../lib/deposit-copy";

interface DepositFormProps {
  copy: DepositCopy;
  amount: string;
  onAmountChange: (value: string) => void;
  phone: string;
  onPhoneChange: (value: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  paused: boolean;
  errorMsg: string | null;
}

/**
 * The deposit intake form: preset pills, KES amount, editable M-Pesa number
 * (prefilled from the session profile upstream). When deposits are paused the
 * banner shows and submit is disabled — a designed state, not an error.
 */
export function DepositForm(props: DepositFormProps) {
  const { copy, amount, onAmountChange, phone, onPhoneChange, onSubmit, submitting, paused, errorMsg } = props;
  return (
    <View className="gap-4">
      {paused ? <PausedBanner title={copy.pausedTitle} body={copy.pausedBody} /> : null}

      <View className="gap-2">
        <Text className="font-body text-[13px] text-text-secondary">{copy.selectAmount}</Text>
        <AmountPresets value={amount} onSelect={(a) => onAmountChange(String(a))} disabled={paused} />
      </View>

      <AuthField
        label={copy.customAmount}
        mono
        keyboardType="number-pad"
        placeholder={copy.amountPlaceholder}
        value={amount}
        onChangeText={onAmountChange}
        editable={!paused}
        testID="deposit-amount"
      />

      <View className="gap-1">
        <AuthField
          label={copy.phoneLabel}
          mono
          keyboardType="phone-pad"
          autoComplete="tel"
          value={phone}
          onChangeText={onPhoneChange}
          editable={!paused}
          testID="deposit-phone"
        />
        <Text className="font-body text-[11px] text-text-muted">{copy.phoneHint}</Text>
      </View>

      {errorMsg ? (
        <Text className="font-body text-sm text-state-red" testID="deposit-error">
          {errorMsg}
        </Text>
      ) : null}

      <AuthButton
        label={submitting ? copy.submitting : copy.submit}
        onPress={onSubmit}
        loading={submitting}
        disabled={paused}
        testID="deposit-submit"
      />
    </View>
  );
}
