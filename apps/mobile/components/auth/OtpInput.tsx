import { useRef, useState } from "react";
import { TextInput, View, type NativeSyntheticEvent, type TextInputKeyPressEventData } from "react-native";

interface OtpInputProps {
  length?: number;
  onComplete: (code: string) => void;
  onChange?: (code: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}

/**
 * 6-digit OTP entry: one box per digit, auto-advance on type, backspace to the
 * previous box, and paste support (a multi-digit paste into any box distributes
 * across the remaining boxes). Digits render in JetBrains Mono (CLAUDE.md §7);
 * every box is a 48×56 touch target (>44px).
 */
export function OtpInput({ length = 6, onComplete, onChange, disabled, autoFocus }: OtpInputProps) {
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length }, () => ""));
  const inputs = useRef<(TextInput | null)[]>([]);

  function commit(next: string[]): void {
    setDigits(next);
    const code = next.join("");
    onChange?.(code);
    if (code.length === length && next.every((d) => d !== "")) {
      onComplete(code);
    }
  }

  function handleChange(index: number, value: string): void {
    const chars = value.replace(/\D/g, "").split("");
    const next = [...digits];

    if (chars.length === 0) {
      next[index] = "";
      commit(next);
      return;
    }

    // Distribute typed/pasted characters across boxes starting at `index`.
    let cursor = index;
    for (const ch of chars) {
      if (cursor >= length) break;
      next[cursor] = ch;
      cursor += 1;
    }
    commit(next);
    inputs.current[Math.min(cursor, length - 1)]?.focus();
  }

  function handleKeyPress(
    index: number,
    event: NativeSyntheticEvent<TextInputKeyPressEventData>
  ): void {
    if (event.nativeEvent.key === "Backspace" && digits[index] === "" && index > 0) {
      const next = [...digits];
      next[index - 1] = "";
      commit(next);
      inputs.current[index - 1]?.focus();
    }
  }

  return (
    <View className="flex-row justify-between">
      {digits.map((digit, index) => (
        <TextInput
          key={index}
          ref={(el) => {
            inputs.current[index] = el;
          }}
          value={digit}
          onChangeText={(value) => handleChange(index, value)}
          onKeyPress={(event) => handleKeyPress(index, event)}
          keyboardType="number-pad"
          // First box accepts a full paste; the rest hold a single digit.
          maxLength={index === 0 ? length : 1}
          editable={!disabled}
          autoFocus={autoFocus && index === 0}
          className="w-12 h-14 rounded-md border border-card-border bg-card text-center font-mono text-xl text-text"
          accessibilityLabel={`Verification code digit ${index + 1}`}
          testID={`otp-input-${index}`}
        />
      ))}
    </View>
  );
}
