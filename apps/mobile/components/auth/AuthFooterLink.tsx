/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — auth footer link ("New to Sportsbook Platform? Create an account")

   Deliberately NOT expo-router's <Link>. `<Link className="font-body …">` was the
   off-brand-font bug: NativeWind styles `className` only on components registered
   with its interop (all RN core components are; expo-router's Link is NOT — neither
   package registers the other). So the class string was passed to Link as an
   unknown prop and never compiled to a style: the text rendered with no font, no
   colour and no size, falling back to the Android system typeface. It was the only
   place in the app that styled a non-core component, which is why it was the only
   text rendering off-brand.

   Fix: navigate with useRouter + a core Pressable/Text pair — the idiom every other
   screen already uses — so brand type is guaranteed and the tap target is a real
   44px (Pressable + hitSlop), not a bare inline text run.
   ───────────────────────────────────────────── */

import { Pressable, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";

interface AuthFooterLinkProps {
  /** Static lead-in, e.g. "New to Sportsbook Platform?" */
  prompt: string;
  /** The actionable label, e.g. "Create an account". */
  label: string;
  href: Href;
  testID?: string;
}

export function AuthFooterLink({ prompt, label, href, testID }: AuthFooterLinkProps) {
  const router = useRouter();

  return (
    <View className="flex-row items-center justify-center gap-1.5">
      <Text className="font-body text-sm text-text-secondary">{prompt}</Text>
      <Pressable
        onPress={() => router.push(href)}
        accessibilityRole="link"
        hitSlop={12}
        testID={testID}
        className="min-h-[44px] justify-center px-1"
      >
        <Text className="font-heading text-sm text-primary">{label}</Text>
      </Pressable>
    </View>
  );
}
