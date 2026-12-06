import { OTP_CODE } from "./fixtures";
import { addTripToAirport, admin, deleteGoogleRider, expect, logIn, newGoogleSession, newPhone, newPhoneSession, ready, setUpProfile, test } from "./helpers";

test.describe("Landing page and sign-up", () => {
  test("a new visitor on a phone is offered the Home Screen first, then reaches login", async ({ browser }) => {
    const { page, errors, context } = await newPhoneSession(browser, { showPrompts: true });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Split your airport cab/ })).toBeVisible();
    await page.getByRole("link", { name: "Find a ride buddy" }).click();
    await expect(page.getByRole("dialog", { name: /add Airbuddy to your Home Screen/ })).toBeVisible();
    await page.getByRole("button", { name: "Continue in the browser for now" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect(errors).toEqual([]);
    await context.close();
  });

  test("signed-out visitors are sent to login, and come back where they were going", async ({ page }) => {
    await page.goto("/trips/new");
    await expect(page).toHaveURL(/\/login\?next=%2Ftrips%2Fnew/);
  });

  test("phone login rejects a bad number and a wrong code", async ({ browser }) => {
    const { page, context } = await newPhoneSession(browser);
    await page.goto("/login");
    await ready(page, "#phone");
    await page.getByLabel("Mobile number").fill("12345");
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(page.getByText("Enter a 10-digit Indian mobile number.")).toBeVisible();

    const phone = newPhone();
    await page.getByLabel("Mobile number").fill(phone);
    await page.getByRole("button", { name: "Send code" }).click();
    await page.getByLabel("Code").fill("000000");
    await expect(page.getByText("That code isn't right. Check the SMS and try again.")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await context.close();
  });

  test("a new rider must add a photo, name, gender and consent before using the app", async ({ browser }) => {
    const { page, errors, context } = await newPhoneSession(browser);
    const phone = newPhone();
    await logIn(page, phone);
    await expect(page).toHaveURL(/\/profile/);
    await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();

    // Without a photo, Continue explains what's missing.
    await page.getByLabel("Name", { exact: true }).fill("Kiran Shetty");
    await page.getByLabel("Man", { exact: true }).check();
    await page.getByLabel(/I.m 18 or older/).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Please add a photo so your match can recognise you.")).toBeVisible();
    // What the rider typed is still there.
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Kiran Shetty");
    await expect(page.getByLabel("Man", { exact: true })).toBeChecked();
    await expect(page.getByLabel(/I.m 18 or older/)).toBeChecked();

    // Skipping the profile isn't possible: other pages send the rider back.
    await page.goto("/trips");
    await expect(page).toHaveURL(/\/profile/);

    await setUpProfile(page, { name: "Kiran Shetty", gender: "Man" });
    await expect(page.getByRole("link", { name: "Add your flight" })).toBeVisible();
    expect(errors).toEqual([]);
    await context.close();
  });

  test("details typed before the photo survive the upload and a page reload", async ({ browser }) => {
    const { page, errors, context } = await newPhoneSession(browser);
    await logIn(page, newPhone());
    await expect(page).toHaveURL(/\/profile/);
    await ready(page, "input[type=file]");

    await page.getByLabel("Name", { exact: true }).fill("Lakshmi Menon");
    await page.getByLabel("Woman", { exact: true }).check();
    await page.getByLabel(/I.m 18 or older/).check();

    // Android often reloads the page after the camera app closes: the details come back.
    await page.reload();
    await ready(page, "input[type=file]");
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Lakshmi Menon");
    await expect(page.getByLabel("Woman", { exact: true })).toBeChecked();
    await expect(page.getByLabel(/I.m 18 or older/)).toBeChecked();

    await page.locator("label", { hasText: "Choose a photo" }).locator("input[type=file]").setInputFiles("e2e/files/photo.png");
    await expect(page.getByText("Tap the photo to change it")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Lakshmi Menon");
    await expect(page.getByLabel("Woman", { exact: true })).toBeChecked();
    await expect(page.getByLabel(/I.m 18 or older/)).toBeChecked();

    // Nothing to fill in again: Continue goes straight on.
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/trips$/);
    expect(errors).toEqual([]);
    await context.close();
  });
});

test.describe("Profile", () => {
  test("name and gender are locked once set, and the login method is shown", async ({ rider }) => {
    const { page, phone } = await rider({ name: "Meera Iyer", gender: "Woman" });
    await page.goto("/profile");
    await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
    await expect(page.getByText("Meera Iyer")).toBeVisible();
    await expect(page.getByText("Woman", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
    // Ways to log in: the masked number is there, and Google can be linked.
    await expect(page.getByRole("heading", { name: "Ways to log in" })).toBeVisible();
    await expect(page.getByText(`+91 ${phone.slice(0, 2)}xxx xx${phone.slice(7)}`)).toBeVisible();
    await expect(page.getByText("Not linked")).toBeVisible();
    await expect(page.getByRole("button", { name: "Link your Google account" })).toBeVisible();
    await expect(page.getByLabel("Add your mobile number")).toHaveCount(0);
  });

  test("a Google rider adds their number with a code, and the number then logs in to the same account", async ({ browser }) => {
    const phone = newPhone();
    const email = `rider-${phone}@gmail.test`;
    // Someone tried the number once before, so it already has an empty account: it gets folded in.
    const first = await newPhoneSession(browser);
    await logIn(first.page, phone);
    await expect(first.page).toHaveURL(/\/profile/);
    await first.context.close();

    const { page, errors, context } = await newGoogleSession(browser, email);
    await page.goto("/profile");
    await setUpProfile(page, { name: "Divya Rao", gender: "Woman" });
    await page.goto("/profile");
    await ready(page, "#phone");
    await page.getByLabel("Add your mobile number").fill(phone);
    await page.getByRole("button", { name: "Send code" }).click();
    await page.getByLabel("Code").fill(OTP_CODE);
    await expect(page.getByText("Mobile number added.")).toBeVisible();
    await expect(page.getByText(`+91 ${phone.slice(0, 2)}xxx xx${phone.slice(7)}`)).toBeVisible();

    // Logging in with the number now reaches the Google account, profile and all.
    await page.getByRole("button", { name: "Sign out" }).click();
    await logIn(page, phone);
    await expect(page).toHaveURL(/\/trips$/);
    await page.goto("/profile");
    await expect(page.getByText("Divya Rao")).toBeVisible();
    expect(errors).toEqual([]);
    await context.close();
    await deleteGoogleRider(email);
  });

  test("a number that already has an account with trips can't be added to another account", async ({ rider, browser }) => {
    const owner = await rider({ name: "Rahul Nair" });
    await addTripToAirport(owner.page, { search: "80 Feet", suggestion: "80 Feet Road" });
    const email = `rider-${owner.phone}@gmail.test`;
    const { page, context } = await newGoogleSession(browser, email);
    await page.goto("/profile");
    await setUpProfile(page, { name: "Rahul Nair", gender: "Man" });
    await page.goto("/profile");
    await ready(page, "#phone");
    await page.getByLabel("Add your mobile number").fill(owner.phone);
    await page.getByRole("button", { name: "Send code" }).click();
    await page.getByLabel("Code").fill(OTP_CODE);
    await expect(page.getByText("This number already has its own Airbuddy account with trips in it.", { exact: false })).toBeVisible();
    await context.close();
    await deleteGoogleRider(email);
  });

  test("signing out and back in keeps the profile", async ({ rider }) => {
    const { page, phone } = await rider({ name: "Arjun Das" });
    await page.goto("/profile");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await logIn(page, phone);
    // A returning rider goes straight to their trips, no profile step.
    await expect(page).toHaveURL(/\/trips$/);
  });

  test("deleting the account removes it and shows a confirmation", async ({ rider }) => {
    const { page, phone } = await rider({ name: "Farah Khan", gender: "Woman" });
    await page.goto("/profile");
    await page.getByText("Delete my account", { exact: true }).first().click();
    await page.getByLabel("Yes, delete my account and everything in it.").check();
    await page.getByRole("button", { name: "Delete my account" }).click();
    await expect(page.getByText("Your account and all its data have been deleted.")).toBeVisible();
    // A minimal record stays for 180 days, as India's IT Rules ask.
    const { data: kept } = await admin().from("deleted_accounts").select("phone, full_name").eq("phone", phone);
    expect(kept).toEqual([{ phone, full_name: "Farah Khan" }]);
    // Logging in again with the same number starts from scratch.
    await logIn(page, phone);
    await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
  });
});

// Keeps the stand-in code in one place if it ever changes.
test("the stand-in SMS code is six digits", () => expect(OTP_CODE).toMatch(/^\d{6}$/));
