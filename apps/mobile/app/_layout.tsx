import "../global.css";

import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { Sora_600SemiBold } from "@expo-google-fonts/sora";
import { DMSans_400Regular } from "@expo-google-fonts/dm-sans";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { SessionProvider, useSession } from "../lib/session";
import { BetSlipProvider } from "../lib/betslip";

// Bridge React Native's AppState to TanStack's focusManager. This is what makes
// the deposit status poll (refetchInterval) PAUSE when the app is backgrounded —
// e.g. while the user is in the M-Pesa app entering their PIN — and resume with an
// immediate refetch on foreground. Without it, refetchInterval treats the app as
// always focused and would keep firing background network calls (zombie polling).
focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener("change", (state) => {
    if (Platform.OS !== "web") handleFocus(state === "active");
  });
  return () => sub.remove();
});

// Hold the native splash until BOTH the brand fonts and the session have
// resolved, so the first frame is already the right screen (tabs vs auth) in
// Sora / DM Sans / JetBrains Mono — no font flash, no auth flicker.
void SplashScreen.preventAutoHideAsync();

function InitialLayout() {
  const { status } = useSession();
  const segments = useSegments();
  const router = useRouter();

  const [fontsLoaded, fontError] = useFonts({
    Sora_600SemiBold,
    DMSans_400Regular,
    JetBrainsMono_500Medium,
  });
  const fontsReady = fontsLoaded || Boolean(fontError);
  const ready = fontsReady && status !== "loading";

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  // GUEST BROWSING: there is no longer an auth wall at app entry. A signed-out
  // user lands on (tabs) and can browse Home + Sports freely — odds are a public
  // endpoint, exactly as on web. The wall now sits at the MONEY ACTIONS (place
  // bet, deposit, withdraw), which prompt for auth at the point of intent.
  //
  // This is a CLIENT-navigation change only: every money route on the API stays
  // authed, and enforcement is unchanged. The client renders fewer locked doors;
  // the server still locks them.
  //
  // The one redirect we keep: a signed-in user has no business sitting on the
  // auth stack, so bounce them back to the tabs. That is also what lands a user
  // back on their bet slip after logging in mid-placement — the slip is root-level
  // state, so it survives the round-trip (see lib/betslip pendingAuth).
  useEffect(() => {
    if (!ready) return;
    const inAuthGroup = segments[0] === "(auth)";
    if (status === "signedIn" && inAuthGroup) {
      router.replace("/(tabs)");
    }
  }, [ready, status, segments, router]);

  // Keep the splash up (render nothing) until fonts + session resolve.
  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="wallet" />
      <Stack.Screen name="deposit" />
      <Stack.Screen name="bets/[id]" />
    </Stack>
  );
}

export default function RootLayout() {
  // One QueryClient for the app's lifetime. SessionProvider lives inside it so
  // logout can flush the cache; the shared @repo/api-client hooks consume it too.
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <BetSlipProvider>
          <InitialLayout />
        </BetSlipProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}
