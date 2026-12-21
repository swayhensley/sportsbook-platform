import type { ExpoConfig } from "expo/config";

/**
 * Expo app config — governed by ADR-0008.
 *
 * Distribution: direct APK from our domain via EAS Build `preview` profile
 * (see eas.json). `expo-updates` is wired from day one because a sideloaded APK
 * has no store update channel — OTA is the only JS patch path (ADR-0008 §2).
 *
 * `runtimeVersion` is the gate between the two update mechanisms: an OTA bundle
 * only reaches clients whose installed binary shares its runtimeVersion, so a
 * JS-only `eas update` can never land on an incompatible native binary. A native
 * / SDK change bumps `version` (policy: "appVersion") and therefore forces a new
 * APK + versioned download link.
 */
/**
 * The API this bundle talks to, resolved ONCE here and surfaced via `extra` so
 * there is a single source of truth for both artifacts: `eas build` (APK) and
 * `eas update` (OTA) each evaluate this file, so an OTA bundle can never drift
 * onto a different base URL than the binary it lands on.
 *
 * The default is the DEPLOYED API, never `localhost`: a release bundle that
 * falls back to localhost cannot reach any server from a phone (localhost is the
 * handset), so every request network-fails. That is precisely how the first
 * preview APK shipped unusable. Point a local build at a local API by exporting
 * EXPO_PUBLIC_API_URL; the fallback must stay reachable.
 */
const DEFAULT_API_URL = "https://lionfish-app-ovbr4.ondigitalocean.app/api/v1";
const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API_URL;

const config: ExpoConfig = {
  name: "Sportsbook Platform",
  slug: "sportsbook-platform",
  version: "0.1.0",
  orientation: "portrait",
  scheme: "sportsbook-platform",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  // Native/SDK changes bump `version` and force a fresh APK; JS-only ships OTA.
  runtimeVersion: { policy: "appVersion" },
  updates: {
    // EAS Update endpoint for this project (u.expo.dev/<projectId>). The build
    // profile's `channel` (eas.json → preview) selects which branch a build
    // pulls OTA updates from (ADR-0008 §2).
    url: "https://u.expo.dev/f31b1f84-ec95-4752-9326-30ed6ddc53f0",
    fallbackToCacheTimeout: 0,
  },
  assetBundlePatterns: ["**/*"],
  android: {
    package: "com.example.sportsbook",
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#2B3990",
    },
  },
  plugins: [
    "expo-router",
    "expo-font",
    "expo-updates",
    "expo-secure-store",
    [
      "expo-splash-screen",
      {
        image: "./assets/splash.png",
        resizeMode: "contain",
        backgroundColor: "#2B3990",
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    apiUrl,
    eas: {
      projectId: "f31b1f84-ec95-4752-9326-30ed6ddc53f0",
    },
  },
};

export default config;
