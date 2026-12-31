import { expect, test } from "./helpers";

// The Home Screen app opens on /trips. With the service worker installed, a cold start shows the
// saved plane screen at once (no black screen while the server wakes up), then loads the real page.
test("a cold app start shows the saved plane screen, then the real page", async ({ context }) => {
  const first = await context.newPage();
  await first.goto("/");
  await first.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    await (await caches.open("airbuddy-shell-v1")).match("/open.html").then((r) => {
      if (!r) throw new Error("opening screen not saved");
    });
  });
  await first.close();

  // No Airbuddy window open: like tapping the Home Screen icon.
  const app = await context.newPage();
  const pages: string[] = [];
  app.on("response", (r) => {
    if (r.request().isNavigationRequest()) pages.push(`${new URL(r.url()).pathname} ${r.fromServiceWorker() ? "saved" : "server"}`);
  });
  await app.goto("/trips");
  // Signed out, the real /trips sends the visitor to log in.
  await expect(app).toHaveURL(/\/login/);
  expect(pages[0]).toBe("/trips saved");
  expect(pages.some((p) => p.endsWith("server"))).toBe(true);

  // With a window already open, the page comes straight from the server (no plane screen in between).
  const second = await context.newPage();
  const statuses: number[] = [];
  second.on("response", (r) => {
    if (r.request().isNavigationRequest()) statuses.push(r.status());
  });
  await second.goto("/trips");
  await expect(second).toHaveURL(/\/login/);
  expect(statuses[0]).toBe(307);
});

test("the opening screen works on its own and leads to Your trips", async ({ page }) => {
  await page.goto("/open.html");
  await expect(page).toHaveURL(/\/login\?next=%2Ftrips/);
});
