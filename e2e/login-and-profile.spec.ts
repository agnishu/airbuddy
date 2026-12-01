import { OTP_CODE } from "./fixtures";
import { expect, logIn, newPhone, newPhoneSession, ready, setUpProfile, test } from "./helpers";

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

    // Skipping the profile isn't possible: other pages send the rider back.
    await page.goto("/trips");
    await expect(page).toHaveURL(/\/profile/);

    await setUpProfile(page, { name: "Kiran Shetty", gender: "Man" });
    await expect(page.getByRole("link", { name: "Add your flight" })).toBeVisible();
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
    await expect(page.getByText(`Logged in with your mobile number +91 ${phone.slice(0, 2)}xxx xx${phone.slice(7)}`)).toBeVisible();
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
    // Logging in again with the same number starts from scratch.
    await logIn(page, phone);
    await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
  });
});

// Keeps the stand-in code in one place if it ever changes.
test("the stand-in SMS code is six digits", () => expect(OTP_CODE).toMatch(/^\d{6}$/));
