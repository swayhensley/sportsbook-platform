import { Text, TextInput, View, type TextInputProps } from "react-native";
import { tokens } from "../../theme/tokens";

interface AuthFieldProps extends TextInputProps {
  label: string;
  /** Render the value in JetBrains Mono (phone numbers, dates — CLAUDE.md §7). */
  mono?: boolean;
}

/**
 * Labeled text field for the auth screens. The input is a 48px-tall touch
 * target (>44px). Numeric fields (phone, DOB) pass `mono` so their value
 * renders in JetBrains Mono.
 */
export function AuthField({ label, mono, className, ...rest }: AuthFieldProps) {
  return (
    <View className="gap-1.5">
      <Text className="font-body text-[13px] text-text-secondary">{label}</Text>
      <TextInput
        placeholderTextColor={tokens.color.textMuted}
        className={`h-12 rounded-md border border-card-border bg-card px-3 text-text ${
          mono ? "font-mono" : "font-body"
        } ${className ?? ""}`}
        {...rest}
      />
    </View>
  );
}
