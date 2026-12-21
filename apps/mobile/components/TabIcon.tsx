import { View, type ColorValue } from "react-native";

/**
 * Dep-free tab icons.
 *
 * NOTE: the brief named `@expo/vector-icons`, but that package is NOT in this
 * repo's lockfile (nor is react-native-svg resolvable from the app), so pulling
 * it in would violate the hard "no new deps" constraint. These are minimal
 * View-composed line icons instead — a proper, consistent, color-aware icon set
 * (no emoji), tinted by the tab bar's active/inactive colour. Swap for
 * @expo/vector-icons in a follow-up once it's added to deps.
 */
export type TabIconName = "home" | "sports" | "bets" | "account";

export function TabIcon({ name, color }: { name: TabIconName; color: ColorValue }) {
  switch (name) {
    case "home":
      return (
        <View style={{ width: 22, height: 20, alignItems: "center" }} testID="tabicon-home">
          {/* roof */}
          <View
            style={{
              width: 0,
              height: 0,
              borderLeftWidth: 11,
              borderRightWidth: 11,
              borderBottomWidth: 9,
              borderLeftColor: "transparent",
              borderRightColor: "transparent",
              borderBottomColor: color,
            }}
          />
          {/* body */}
          <View style={{ width: 15, height: 11, borderWidth: 2, borderTopWidth: 0, borderColor: color }} />
        </View>
      );
    case "sports":
      // Ball: a ring with a centre pip.
      return (
        <View
          testID="tabicon-sports"
          style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: color, alignItems: "center", justifyContent: "center" }}
        >
          <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: color }} />
        </View>
      );
    case "bets":
      // Ticket: rounded outline with a dashed centre divider.
      return (
        <View
          testID="tabicon-bets"
          style={{ width: 22, height: 16, borderRadius: 4, borderWidth: 2, borderColor: color, flexDirection: "row", alignItems: "center", justifyContent: "center" }}
        >
          <View style={{ width: 2, height: 8, borderRadius: 1, backgroundColor: color, opacity: 0.7 }} />
        </View>
      );
    case "account":
      // Person: head + shoulders.
      return (
        <View style={{ width: 22, height: 20, alignItems: "center" }} testID="tabicon-account">
          <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 2, borderColor: color }} />
          <View style={{ marginTop: 2, width: 16, height: 9, borderTopLeftRadius: 8, borderTopRightRadius: 8, borderWidth: 2, borderBottomWidth: 0, borderColor: color }} />
        </View>
      );
    default:
      return null;
  }
}
