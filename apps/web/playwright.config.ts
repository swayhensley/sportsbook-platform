import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: "html",
  /* CI runners are slower — give each test 120s (default 30s is too tight
     for the full register → deposit → bet → confirm funnel). */
  timeout: process.env.CI ? 120_000 : 60_000,
  expect: {
    /* toHaveURL / toBeVisible default 5s is too short on cold CI runners.
       15s gives Next.js hydration + API round-trip enough room. */
    timeout: process.env.CI ? 30_000 : 5_000,
  },
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    /* Per-action timeout (click, fill, etc.) — CI needs headroom. */
    actionTimeout: process.env.CI ? 30_000 : 10_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
  },
});
