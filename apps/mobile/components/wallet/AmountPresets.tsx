import { Pressable, View } from "react-native";
import { Mono } from "../Mono";

// Mirror apps/web's deposit presets (KES). Kept in step with the web deposit page.
export const DEPOSIT_PRESETS = [100, 500, 1000, 5000] as const;

interface AmountPresetsProps {
  /** Current amount string, to highlight a matching pill. */
  value: string;
  onSelect: (amount: number) => void;
  disabled?: boolean;
}

/**
 * Quick-pick deposit amounts. Each pill is a ≥44px touch target (h-12) and its
 * value renders in JetBrains Mono (numeric law).
 */
export function AmountPresets({ value, onSelect, disabled }: AmountPresetsProps) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {DEPOSIT_PRESETS.map((amount) => {
        const active = Number(value) === amount;
        return (
          <Pressable
            key={amount}
            onPress={() => onSelect(amount)}
            disabled={disabled}
            accessibilityRole="button"
            testID={`preset-${amount}`}
            className={`h-12 min-w-[76px] items-center justify-center rounded-md px-4 ${
              active ? "bg-orange" : "bg-card border border-card-border"
            } ${disabled ? "opacity-50" : ""}`}
          >
            <Mono className={active ? "text-text-on-navy text-sm" : "text-text text-sm"}>
              {amount.toLocaleString("en-KE")}
            </Mono>
          </Pressable>
        );
      })}
    </View>
  );
}
