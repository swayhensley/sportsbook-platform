import { ActivityIndicator, Pressable, Text } from "react-native";

interface AuthButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "ghost";
  testID?: string;
}

/**
 * Primary CTA for the auth screens — 48px tall (>44px touch target), brand
 * primary blue. `ghost` is a low-emphasis text button (e.g. resend / switch).
 */
export function AuthButton({
  label,
  onPress,
  loading,
  disabled,
  variant = "primary",
  testID,
}: AuthButtonProps) {
  const isDisabled = disabled || loading;
  const base = "h-12 rounded-md items-center justify-center px-4";
  const look =
    variant === "primary"
      ? `bg-primary ${isDisabled ? "opacity-50" : ""}`
      : "bg-transparent";
  const textLook =
    variant === "primary"
      ? "text-text-on-navy"
      : `text-primary ${isDisabled ? "opacity-50" : ""}`;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled }}
      testID={testID}
      className={`${base} ${look}`}
    >
      {loading ? (
        <ActivityIndicator color={variant === "primary" ? "#FFFFFF" : undefined} />
      ) : (
        <Text className={`font-heading text-[15px] ${textLook}`}>{label}</Text>
      )}
    </Pressable>
  );
}
