import { Text, View } from "react-native";

interface PausedBannerProps {
  title: string;
  body: string;
  /** Defaults to the deposits banner — withdrawals pass their own. */
  testID?: string;
}

/**
 * The deposits kill switch (DEPOSITS_PAUSED) rendered as a reassuring amber
 * banner — a DESIGNED state, never an error toast (ADR-0008 §3). "Your funds are
 * safe" copy comes from the shared constant via deposit-copy.
 */
export function PausedBanner({ title, body, testID = "deposits-paused-banner" }: PausedBannerProps) {
  return (
    <View className="rounded-md border border-gold/40 bg-gold/10 p-4 gap-1" testID={testID}>
      <Text className="font-heading text-sm text-gold">{title}</Text>
      <Text className="font-body text-xs text-text-secondary">{body}</Text>
    </View>
  );
}
