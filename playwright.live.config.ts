import { defineConfig, devices } from "@playwright/test";

// Read-only smoke checks of the live site. LIVE_URL picks another deployment (e.g. a custom domain).
export default defineConfig({
  testDir: "./e2e/live",
  retries: 1,
  reporter: process.env.CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"]],
  use: { baseURL: process.env.LIVE_URL || "https://airbuddy-theta.vercel.app", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "android-chrome", use: { ...devices["Pixel 7"] } }],
});
