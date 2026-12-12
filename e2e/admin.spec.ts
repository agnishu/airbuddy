import { ADMIN_PHONE } from "./env";
import { addTripToAirport, admin, deleteGoogleRider, expect, newGoogleSession, openNewTrip, setUpProfile, test, tomorrow } from "./helpers";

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
  // Visitors and ads: without a Vercel token it says how to switch visits on; the ads table is always there.
  await expect(admin.page.getByText("Website visits from Vercel Analytics show here once VERCEL_ANALYTICS_TOKEN is added")).toBeVisible();
  await expect(admin.page.getByTestId("ad-stats")).toContainText("Ads, last 30 days");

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

test("a safety report alerts the admin, who reviews it with the chat and closes it", async ({ rider }) => {
  test.setTimeout(150_000);
  const nita = await rider({ name: "Nita Admin", gender: "Woman", phone: ADMIN_PHONE });
  const asha = await rider({ name: "Asha Rao", gender: "Woman" });
  const bela = await rider({ name: "Bela Shah", gender: "Woman" });

  // Asha and Bela match and start chatting.
  await addTripToAirport(asha.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  await addTripToAirport(bela.page, { search: "Sony World", suggestion: "Sony World Junction" });
  await bela.page.locator(".card", { hasText: "Asha" }).getByRole("button", { name: "Ask to share" }).click();
  await expect(bela.page.getByText(/Request sent/)).toBeVisible();
  await asha.page.goto("/trips");
  await asha.page.getByText("Someone wants to share").click();
  await asha.page.getByRole("button", { name: "Accept and chat" }).click();
  await expect(asha.page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const chatUrl = asha.page.url();
  await asha.page.getByLabel("Message Bela").fill("Send me your home address first");
  await asha.page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(asha.page.getByText("Send me your home address first")).toBeVisible();

  // Bela reports Asha from Safety in the chat.
  await bela.page.goto(`${chatUrl}?report=1`);
  await bela.page.getByLabel("Report Asha").fill("Kept asking for my home address");
  await bela.page.getByRole("button", { name: "Report and block" }).click();
  await expect(bela.page.getByText(/Thanks for reporting/)).toBeVisible();

  // The admin gets an alert for it.
  const { data: nitaLogin } = await admin().from("phone_logins").select("user_id").eq("phone", ADMIN_PHONE).single();
  const { data: alerts } = await admin().from("notifications").select("title, body, url").eq("user_id", nitaLogin!.user_id);
  expect(alerts).toContainEqual({ title: "New safety report", body: "Asha Rao: Kept asking for my home address", url: "/admin#safety" });

  // On the dashboard: the report, who sent it, and the chat it came from.
  await nita.page.goto("/admin");
  await expect(nita.page.getByText("1 safety report to review")).toBeVisible();
  const group = nita.page.getByTestId("report-group").filter({ hasText: "About Asha Rao" });
  await expect(group.getByText("Kept asking for my home address")).toBeVisible();
  await expect(group.getByText(/From Bela \(joined today\)/)).toBeVisible();
  await group.getByText(/Their chat/).click();
  await expect(group.getByText("Asha: Send me your home address first")).toBeVisible();

  // Pausing it closes the review; the paused account can be restored later.
  await group.getByRole("button", { name: "Pause account" }).click();
  await expect(group).toHaveCount(0);
  const { data: asha2 } = await admin().from("profiles").select("paused").eq("full_name", "Asha Rao").single();
  expect(asha2?.paused).toBe(true);
  await nita.page.getByText(/Paused accounts/).click();
  await nita.page.getByRole("listitem").filter({ hasText: "Asha Rao" }).getByRole("button", { name: "Restore" }).click();
  await expect(nita.page.getByText(/Paused accounts/)).toHaveCount(0);

  expect(nita.errors).toEqual([]);
  expect(bela.errors).toEqual([]);
});

test("the admin switches login codes to 2Factor and back, and riders log in through whichever is picked", async ({ rider }) => {
  test.setTimeout(120_000);
  const db = admin();
  const nita = await rider({ name: "Nita Admin", gender: "Woman", phone: ADMIN_PHONE });
  try {
    await nita.page.goto("/admin#login-codes");
    const section = nita.page.locator("#login-codes");
    await expect(section.getByRole("listitem").filter({ hasText: "Message Central VerifyNow" })).toContainText("In use");
    await section.getByRole("button", { name: "Use 2Factor" }).click();
    await expect(section.getByRole("status")).toContainText("Saved");
    await expect(section.getByRole("listitem").filter({ hasText: "2Factor" })).toContainText("In use");

    // A new rider now gets their code from 2Factor (the stand-in accepts the usual test code).
    const ravi = await rider({ name: "Ravi Kumar" });
    const { data: twoFactorCode } = await db.from("phone_verifications").select("verification_id").eq("phone", ravi.phone).single();
    expect(twoFactorCode?.verification_id).toMatch(/^2factor:/);
    expect(ravi.errors).toEqual([]);

    // And back to VerifyNow.
    await section.getByRole("button", { name: "Use Message Central VerifyNow" }).click();
    await expect(section.getByRole("listitem").filter({ hasText: "Message Central VerifyNow" })).toContainText("In use");
    const meera = await rider({ name: "Meera Iyer", gender: "Woman" });
    const { data: verifyNowCode } = await db.from("phone_verifications").select("verification_id").eq("phone", meera.phone).single();
    expect(verifyNowCode?.verification_id).not.toMatch(/^2factor:/);
    expect(nita.errors).toEqual([]);
  } finally {
    await db.from("app_settings").upsert({ key: "otp_provider", value: "verifynow" }, { onConflict: "key" });
  }
});

test("the admin changes a usage limit on the dashboard and it applies straight away", async ({ rider }) => {
  const db = admin();
  // The admin has already logged in several times in this file: clear the per-number SMS limit (3 per 15 minutes).
  await db.from("phone_verifications").delete().like("phone", `%${ADMIN_PHONE}`);
  try {
    const nita = await rider({ name: "Nita Admin", gender: "Woman", phone: ADMIN_PHONE });
    await nita.page.goto("/admin#limits");
    const card = nita.page.locator('[data-limit="flight_lookups_per_rider_daily"]');
    const input = card.getByRole("spinbutton", { name: "Flight lookups per rider a day" });
    // Until changed here, the built-in default (or the Vercel value) is in use.
    await expect(card).toContainText(/Built-in default|in Vercel/);
    await expect(nita.page.locator('[data-limit="flight_lookups_monthly"]').getByRole("meter")).toBeVisible();

    // Bad input is refused and nothing is saved.
    await input.fill("0");
    await card.getByRole("button", { name: "Save" }).click();
    await expect(input).toHaveJSProperty("validity.valid", false);

    await input.fill("1");
    await card.getByRole("button", { name: "Save" }).click();
    await expect(nita.page.getByRole("status")).toContainText("Flight lookups per rider a day: Saved.");
    await expect(card).toContainText("Set here");
    await expect(input).toHaveValue("1");

    // A rider's second lookup of the day is now refused, with no redeploy.
    const { page } = await rider({ name: "Kiran Das" });
    await openNewTrip(page);
    await page.getByLabel("Departure date").fill(tomorrow());
    const unique = () => `QP ${1000 + Math.floor(Math.random() * 8999)}`;
    await page.getByLabel("Flight number").fill(unique());
    await expect(page.getByText("No flight found with that number on that date.")).toBeVisible();
    await page.getByLabel("Flight number").fill(unique());
    await expect(page.getByText("You've looked up a lot of flights today. Enter the details by hand.")).toBeVisible();

    // Back to default removes the dashboard value.
    await nita.page.reload();
    await card.getByRole("button", { name: /Back to default/ }).click();
    await expect(nita.page.getByRole("status")).toContainText("Saved.");
    await expect(card).not.toContainText("Set here");
    const { data } = await db.from("app_settings").select("key").like("key", "limit:%");
    expect(data).toEqual([]);
    expect(nita.errors).toEqual([]);
  } finally {
    await db.from("app_settings").delete().like("key", "limit:%");
  }
});
