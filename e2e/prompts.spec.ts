import { expect, test } from "./helpers";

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
