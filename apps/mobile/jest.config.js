/** @type {import('jest').Config} */
// jest-expo drives the RN test environment. The transformIgnorePatterns override
// is pnpm-aware: pnpm nests packages under node_modules/.pnpm/<pkg>@<ver>/..., so
// the default jest-expo pattern (which assumes a flat node_modules) would fail to
// transform RN/Expo ESM packages. This allow-list keeps them transformed.
module.exports = {
  preset: "jest-expo",
  transformIgnorePatterns: [
    "node_modules/.pnpm/(?!(.*(react-native|@react-native|@react-navigation|expo|@expo|@expo-google-fonts|nativewind|react-native-css-interop|react-native-reanimated|react-native-safe-area-context|react-native-screens|react-native-worklets)))",
  ],
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  testMatch: ["<rootDir>/__tests__/**/*.test.tsx"],
};
