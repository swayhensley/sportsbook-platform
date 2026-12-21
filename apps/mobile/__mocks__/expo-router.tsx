/* Manual mock — the screens under test need Link + useRouter + the focus/segment
   hooks (auto-applied for node modules).

   NOTE on Link: the previous mock rendered `<Text>{children}</Text>`, silently
   DROPPING every prop — including `className`. That made it impossible for any
   test to observe that NativeWind does not style expo-router's Link (it is not
   registered with NativeWind's interop, so a className there is an inert unknown
   prop and the text renders in the system font). The bug shipped to a device
   behind this mock. The mock now forwards props, so a styled Link is at least
   observable; app code navigates with useRouter + Pressable instead
   (components/auth/AuthFooterLink). */

import { useEffect, type ComponentProps, type ReactNode } from "react";
import { Text } from "react-native";

export function Link({ children, ...rest }: { children: ReactNode } & ComponentProps<typeof Text>) {
  return <Text {...rest}>{children}</Text>;
}

export const useRouter = () => ({
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
});

export const useSegments = (): string[] => [];

export const useLocalSearchParams = (): Record<string, string> => ({});

// Simulate a single screen focus on mount so refetch-on-focus wiring runs.
export const useFocusEffect = (cb: () => void | (() => void)): void => {
  useEffect(() => cb(), [cb]);
};

export function Stack({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
