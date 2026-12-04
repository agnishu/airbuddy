import { ADMIN_PHONE } from "./env";
import { deleteGoogleRider, expect, newGoogleSession, setUpProfile, test } from "./helpers";

test("a rider reports a problem, and only the admin sees it on the dashboard", async ({ rider }) => {
  const asha = await rider({ name: "Asha Rao", gender: "Woman" });
  const { page } = asha;
  const message = `Map didn't load on my phone (${Date.now()})`;

  // From Your trips: "Tell us" → the form, already set to a problem.
  await page.getByRole("link", { name: "Tell us" }).click();
  await expect(page.getByRole("heading", { name: "Report a problem or idea" })).toBeVisible();
  await expect(page.getByLabel("Something isn't working")).toBeChecked();
  await page.getByLabel("Tell us more").fill(message);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Every message is read")).toBeVisible();

  // Riders don't get the dashboard: no link, and the page doesn't exist for them.
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: "Report a problem or idea" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin dashboard" })).toHaveCount(0);
  // (The status code is 200 because pages stream behind the loading spinner; the page itself is "not found".)
  await page.goto("/admin");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByText("Needs your attention")).toHaveCount(0);

  // The admin (ADMIN_LOGINS) finds it from Profile.
  const admin = await rider({ name: "Nita Admin", gender: "Woman", phone: ADMIN_PHONE });
  await admin.page.goto("/profile");
  await admin.page.getByRole("link", { name: "Admin dashboard" }).click();
  await expect(admin.page.getByRole("heading", { name: "Needs your attention" })).toBeVisible();
  await expect(admin.page.getByText(/new problem reports? from riders/)).toBeVisible();

  const card = admin.page.getByRole("listitem").filter({ hasText: message });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Asha · from /trips · Android · Chrome");
  await expect(card).not.toContainText("Rao");

  // Usage counts the two sign-ups, and the settings check never shows a value.
  const signups = admin.page.getByRole("row", { name: /Sign-ups/ });
  expect(Number(await signups.getByRole("cell").nth(1).textContent())).toBeGreaterThanOrEqual(2);
  await expect(admin.page.getByRole("heading", { name: "Settings check" })).toBeVisible();
  await expect(admin.page.getByText("CRON_SECRET")).toBeVisible();
  await expect(admin.page.locator("main")).not.toContainText("airbuddy-test@upi");

  // Done moves it out of the new list.
  await card.getByRole("button", { name: "Mark as done" }).click();
  await expect(card).toHaveCount(0);
  await admin.page.getByText(/Recently done/).click();
  await expect(admin.page.getByRole("listitem").filter({ hasText: message }).getByRole("button", { name: "Move back to new" })).toBeVisible();

  expect(asha.errors).toEqual([]);
  expect(admin.errors).toEqual([]);
});

test("a rider who writes the admin's number into their own login data still can't open the dashboard", async ({ browser }) => {
  const email = `forger-${Date.now()}@example.com`;
  try {
    // Anyone signed in can change their own user_metadata from the browser; the admin check must ignore it.
    const { page, context } = await newGoogleSession(browser, email, async (client) => {
      const { error } = await client.auth.updateUser({ data: { phone: `+91${ADMIN_PHONE}` } });
      if (error) throw error;
    });
    await page.goto("/profile");
    await setUpProfile(page, { name: "Farhan Ali", gender: "Man" });
    await page.goto("/profile");
    await expect(page.getByRole("link", { name: "Report a problem or idea" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Admin dashboard" })).toHaveCount(0);
    await page.goto("/admin");
    await expect(page.getByText("This page could not be found.")).toBeVisible();
    await expect(page.getByText("Needs your attention")).toHaveCount(0);
    await context.close();
  } finally {
    await deleteGoogleRider(email);
  }
});
