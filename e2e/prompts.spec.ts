import { expect, newPhoneSession, ready, test } from "./helpers";

test("on a phone, Your trips offers the Home Screen and alerts once, and remembers Not now", async ({ rider }) => {
  const { page, errors } = await rider({ name: "Pooja Singh", gender: "Woman", showPrompts: true });
  // Right after sign-up: the Home Screen sheet.
  const sheet = page.getByRole("dialog", { name: "Add Airbuddy to your Home Screen" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: /later/i }).click();
  await expect(sheet).toBeHidden();

  // The alerts card, until the rider says Not now. Headless browsers report notifications as blocked,
  // so either the "Turn on" card or the "blocked, here's how to allow" card shows.
  const alertsCard = page.getByText(/^Turn on notifications$|^Notifications are blocked/);
  await expect(alertsCard).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(alertsCard).toBeHidden();

  await page.reload();
  await expect(page.getByText("Where are you flying next?")).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(alertsCard).toBeHidden();
  expect(errors).toEqual([]);
});

test("the privacy and terms pages open without signing in", async ({ page }) => {
  for (const path of ["/privacy", "/terms"]) {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toBeVisible();
  }
});

test("every app icon (Home Screen, browser tab, manifest) is served as an image", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  const paths = [...manifest.icons.map((i: { src: string }) => i.src), "/apple-icon.png", "/favicon.ico"];
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  for (const path of paths) {
    const res = await request.get(path);
    expect(res.ok(), path).toBe(true);
    expect(res.headers()["content-type"], path).toMatch(/^image\//);
  }
});

test("phone users in a browser tab keep a small Add to Home Screen strip until Airbuddy is installed", async ({ browser }) => {
  const { context, page, errors } = await newPhoneSession(browser);
  const strip = page.getByRole("button", { name: "Add Airbuddy to your Home Screen", exact: true });
  const sheet = page.getByRole("dialog", { name: /add Airbuddy to your Home Screen/ });

  // Not on the landing page: "Find a ride buddy" already offers it there.
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Find a ride buddy" })).toBeVisible();
  await expect(strip).toHaveCount(0);

  // Even after "Later" on the big sheet (newPhoneSession already set that), the strip shows and opens the steps.
  await page.goto("/login");
  await ready(page, "#phone");
  await expect(strip).toBeVisible();
  await strip.click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Add to Home screen")).toBeVisible();
  await sheet.getByRole("button", { name: /continue in the browser/i }).click();
  await expect(sheet).toBeHidden();
  await page.reload();
  await expect(strip).toBeVisible();

  // Once Android says it's installed, the strip goes for good.
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(strip).toHaveCount(0);
  await page.reload();
  await ready(page, "#phone");
  await expect(strip).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test("the Add to Home Screen strip is hidden when opened from the Home Screen and on computers", async ({ browser }) => {
  const app = await newPhoneSession(browser);
  await app.context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await app.page.goto("/login");
  await ready(app.page, "#phone");
  await expect(app.page.getByText("Use Airbuddy like an app")).toHaveCount(0);
  await app.context.close();

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36" });
  const page = await desktop.newPage();
  await page.goto("/login");
  await ready(page, "#phone");
  await expect(page.getByText("Use Airbuddy like an app")).toHaveCount(0);
  await desktop.close();
});
