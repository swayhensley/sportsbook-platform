/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — the signed-out state

   ONE designed component behind every "you need an account for this" moment:
   the guest bet-slip prompt, the My Bets / Account tabs, and the wallet money
   screens. Guest browsing means these are now ordinary, expected states — so
   each is a designed destination (icon · one line · log-in CTA), never a
   spinner, never an error, never a redirect bounce.

   Purely presentational + navigational. It gates NOTHING: every money route on
   the API is authed server-side regardless of what this renders (ADR-0008 §3).
   ───────────────────────────────────────────── */

import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { AuthButton } from "./AuthButton";

interface SignedOutStateProps {
  /** Dep-free glyph (the app ships no icon font — see TabIcon). */
  icon: string;
  /** ONE line. Say what signing in unlocks, not what went wrong. */
  message: string;
  /** Runs before navigating away — e.g. the slip holds itself for the round-trip. */
  onBeforeNavigate?: () => void;
  testID?: string;
}

export function SignedOutState({ icon, message, onBeforeNavigate, testID }: SignedOutStateProps) {
  const router = useRouter();

  function go(path: "/(auth)/login" | "/(auth)/register"): void {
    onBeforeNavigate?.();
    router.push(path);
  }

  return (
    <View className="flex-1 items-center justify-center gap-3 p-8" testID={testID}>
      <Text className="text-4xl">{icon}</Text>
      <Text className="font-body text-sm text-text-secondary text-center max-w-[280px]">
        {message}
      </Text>
      <View className="w-full max-w-[280px] gap-2 pt-2">
        <AuthButton label="Log in" onPress={() => go("/(auth)/login")} testID={`${testID}-login`} />
        <AuthButton
          label="Create an account"
          variant="ghost"
          onPress={() => go("/(auth)/register")}
          testID={`${testID}-register`}
        />
      </View>
    </View>
  );
}
