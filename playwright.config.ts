import { defineConfig, devices } from "@playwright/test";
import { APP_PORT, APP_URL, MOCK_PORT, appEnv } from "./e2e/env";

// End-to-end tests: a real browser at phone size, the real app, a local Supabase and stand-ins for
// paid outside services. See TESTING.md for how to run them and read the results.
export default defineConfig({
  testDir: "./e2e",
  // e2e/live checks the real site and has its own config (playwright.live.config.ts).
  testIgnore: "live/**",
  globalSetup: "./e2e/global-setup.ts",
  // Tests share one database, so they run one at a time. Each one uses its own riders and neighbourhood.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: APP_URL,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    // Android phone in Chrome: where the recent chat crash showed up.
    { name: "android-chrome", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "node --experimental-strip-types --no-warnings e2e/mock-server.ts",
      port: MOCK_PORT,
      env: { MOCK_PORT: String(MOCK_PORT) },
      reuseExistingServer: !process.env.CI,
    },
    {
      // A production build, like Vercel serves. Set E2E_SKIP_BUILD=1 to reuse the last build locally.
      command: `${process.env.E2E_SKIP_BUILD ? "" : "npm run build && "}npx next start -H 127.0.0.1 -p ${APP_PORT}`,
      url: APP_URL,
      env: appEnv,
      timeout: 300_000,
      reuseExistingServer: !process.env.CI,
      stdout: "pipe",
    },
  ],
});
