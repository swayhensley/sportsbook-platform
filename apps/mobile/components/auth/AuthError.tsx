/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — auth error banner

   A designed component, not a bare red string: bordered, tinted, with a glyph and
   an accessibility role, so a failure reads as a considered state rather than raw
   validator output. Mirrors the bet-slip rejection panel, so a rejection looks the
   same wherever the user meets one.

   It renders whatever copy it is given — the mapping from a typed API error to
   human text is lib/auth-errors' job (mapLoginError / mapAuthError), never this
   component's.
   ───────────────────────────────────────────── */

import { Text, View } from "react-native";

export function AuthError({ message, testID }: { message: string; testID?: string }) {
  return (
    <View
      accessibilityRole="alert"
      testID={testID}
      className="flex-row items-start gap-2 rounded-md border border-state-red/30 bg-state-red/10 p-3"
    >
      <Text className="text-state-red text-sm">⚠</Text>
      <Text className="font-body text-[13px] leading-5 text-state-red flex-1">{message}</Text>
    </View>
  );
}
