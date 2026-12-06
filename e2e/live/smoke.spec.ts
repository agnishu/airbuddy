// Quick read-only checks of the LIVE site (no sign-in, no SMS, nothing saved). Run by hand from
// GitHub → Actions → Tests → Run workflow, and every night. Locally: npm run test:live
import { test as base, expect } from "@playwright/test";

// Any uncaught error in a page fails the check, even if the page looks fine.
const test = base.extend<{ noPageErrors: void }>({
  noPageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

test("landing page loads", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: /Split your airport cab/ })).toBeVisible();
});

test("login page loads with phone and Google sign-in", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByLabel("Mobile number")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send code" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Google/ })).toBeVisible();
});

test("signed-out visitors are sent to login", async ({ page }) => {
  await page.goto("/trips");
  await expect(page).toHaveURL(/\/login/);
});

test("privacy, terms, contact and the app manifest are served", async ({ page, request }) => {
  for (const path of ["/privacy", "/terms", "/contact"]) {
    expect((await page.goto(path))?.status()).toBe(200);
  }
  expect((await request.get("/manifest.webmanifest")).ok()).toBe(true);
  expect((await request.get("/sw.js")).ok()).toBe(true);
});
