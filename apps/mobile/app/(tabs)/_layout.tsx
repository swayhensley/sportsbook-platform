import { View } from "react-native";
import { Tabs } from "expo-router";
import { tokens } from "../../theme/tokens";
import { TabIcon } from "../../components/TabIcon";
import { BetSlipPill } from "../../components/betting/BetSlipPill";
import { BetSlipSheet } from "../../components/betting/BetSlipSheet";

/**
 * Bottom tab bar — Home / Sports / My Bets / Account. Icons are a dep-free,
 * color-aware line set (see TabIcon). The bet-slip pill + sheet float ABOVE the
 * tab content (siblings of <Tabs>) so a selection made on any tab surfaces the
 * slip without leaving the screen.
 */
export default function TabsLayout() {
  return (
    <View className="flex-1">
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: tokens.color.primaryCta,
          tabBarInactiveTintColor: tokens.color.textMuted,
          tabBarStyle: { backgroundColor: tokens.color.card },
          tabBarLabelStyle: { fontFamily: tokens.font.body, fontSize: 11 },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: "Home", tabBarIcon: ({ color }) => <TabIcon name="home" color={color} /> }}
        />
        <Tabs.Screen
          name="sports"
          options={{ title: "Sports", tabBarIcon: ({ color }) => <TabIcon name="sports" color={color} /> }}
        />
        <Tabs.Screen
          name="my-bets"
          options={{ title: "My Bets", tabBarIcon: ({ color }) => <TabIcon name="bets" color={color} /> }}
        />
        <Tabs.Screen
          name="account"
          options={{ title: "Account", tabBarIcon: ({ color }) => <TabIcon name="account" color={color} /> }}
        />
      </Tabs>

      {/* Global bet-slip surfaces (over the tab content). */}
      <BetSlipPill />
      <BetSlipSheet />
    </View>
  );
}
