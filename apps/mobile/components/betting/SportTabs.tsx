import { Pressable, ScrollView, Text } from "react-native";

export interface SportTab {
  /** Sport group label (Soccer, Basketball, …). */
  group: string;
  /** Odds-API key of the top-priority league in the group (feeds /odds/:key). */
  apiKey: string;
}

interface SportTabsProps {
  tabs: SportTab[];
  activeKey: string;
  onSelect: (apiKey: string) => void;
}

/** Horizontal, scrollable sport-group tabs (mirrors web's ODDS_API_SPORTS nav). */
export function SportTabs({ tabs, activeKey, onSelect }: SportTabsProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="px-3 gap-2 py-2"
      className="bg-topbar"
    >
      {tabs.map((tab) => {
        const active = tab.apiKey === activeKey;
        return (
          <Pressable
            key={tab.apiKey}
            onPress={() => onSelect(tab.apiKey)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            testID={`sport-tab-${tab.group}`}
            className={`h-9 justify-center rounded-full px-4 ${active ? "bg-primary" : "bg-white/10"}`}
          >
            <Text className={`font-body text-[13px] ${active ? "text-text-on-navy" : "text-text-on-navy opacity-70"}`}>
              {tab.group}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
