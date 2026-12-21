import { defineConfig } from "vitest/config";

// Transport + schema tests are pure logic — no DOM rendering needed.
// A global fetch is stubbed per-test, so the node environment is sufficient.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
