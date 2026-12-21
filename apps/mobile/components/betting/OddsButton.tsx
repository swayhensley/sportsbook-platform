import { Pressable, Text } from "react-native";
import { Mono } from "../Mono";

interface OddsButtonProps {
  /** 1 / X / 2 column label. */
  label: string;
  /** Decimal odds string, or null when the outcome is unavailable/suspended. */
  odds: string | null;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}

/**
 * A single 1X2 odds cell. ≥44px tall touch target (the web audit's finding-4
 * mistake is NOT repeated here). Odds render in JetBrains Mono; selected state is
 * brand blue; a null/suspended outcome is disabled and shows "—".
 */
export function OddsButton({ label, odds, selected, onPress, testID }: OddsButtonProps) {
  const disabled = odds === null || odds === "—";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      testID={testID}
      className={`h-11 flex-1 items-center justify-center rounded-md px-1 ${
        selected ? "bg-primary" : "bg-odds-bg"
      } ${disabled ? "opacity-40" : ""}`}
    >
      <Text className={`font-body text-[10px] ${selected ? "text-text-on-navy opacity-80" : "text-text-muted"}`}>
        {label}
      </Text>
      <Mono className={`text-xs ${selected ? "text-text-on-navy" : "text-odds-text"}`}>
        {disabled ? "—" : odds}
      </Mono>
    </Pressable>
  );
}
