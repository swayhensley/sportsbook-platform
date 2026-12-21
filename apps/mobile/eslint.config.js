// Flat ESLint config (ESLint 9) using Expo's shared config.
const expoConfig = require("eslint-config-expo/flat");

module.exports = [
  ...expoConfig,
  {
    ignores: [
      "dist/*",
      ".expo/*",
      "node_modules/*",
      "expo-env.d.ts",
      "nativewind-env.d.ts",
    ],
  },
];
