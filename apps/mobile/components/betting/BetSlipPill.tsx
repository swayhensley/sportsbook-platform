import { Pressable, Text, View } from "react-native";
import { Mono } from "../Mono";
import { useBetSlip } from "../../lib/betslip";

/**
 * Floating bet-slip pill — the scaffold's static pill made real. Shows the live
 * selection count and opens the slip sheet. Hidden when the slip is empty or the
 * sheet is already open.
 */
export function BetSlipPill() {
  const slip = useBetSlip();
  if (slip.count === 0 || slip.isOpen) return null;

  return (
    <View className="absolute bottom-4 left-0 right-0 items-center" pointerEvents="box-none">
      <Pressable
        onPress={slip.open}
        accessibilityRole="button"
        testID="betslip-pill"
        className="flex-row items-center gap-2 rounded-pill bg-orange px-5 h-12 shadow-lg"
      >
        <View className="h-6 w-6 items-center justify-center rounded-full bg-white/25">
          <Mono className="text-text-on-navy text-xs" testID="betslip-pill-count">
            {slip.count}
          </Mono>
        </View>
        <Text className="font-heading text-sm text-text-on-navy">Bet slip</Text>
      </Pressable>
    </View>
  );
}
