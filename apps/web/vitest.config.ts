import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  // Match Next.js's automatic JSX runtime so components that don't import React
  // (the App Router default) compile under Vitest without a "React is not
  // defined" error.
  esbuild: {
    jsx: "automatic",
  },
  test: {
    environment: "jsdom",
    globals: true,
    exclude: ["e2e/**", "node_modules/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      thresholds: {
        "store/betSlip.store.ts": {
          branches: 100,
        },
        "components/betting/OddsButton.tsx": {
          branches: 90,
        },
      },
    },
  },
  resolve: {
    alias: {
      // Matches the Next.js "@/*" path alias
      "@": path.resolve(__dirname, "."),
      // Point directly at shared source so Vitest compiles it — avoids needing a dist build
      "@repo/shared": path.resolve(__dirname, "../../packages/shared/src"),
    },
  },
});
