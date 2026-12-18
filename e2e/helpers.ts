import { test as base, devices, expect, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { OTP_CODE } from "./fixtures";
import { appEnv, supabase } from "./env";

export { expect };

/** Tomorrow's date in India, as the date box wants it: "2026-12-02". */
export function tomorrow() {
  return new Date(Date.now() + 24 * 3_600_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

/** A made-up Indian mobile number, different every time. */
export function newPhone() {
  return `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
}

function randomIp() {
  return `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
}

/** Service-role client for test bookkeeping (cleanup and checking what the database holds), never used to drive the app. */
export const admin = () => createClient(supabase.url, supabase.secretKey, { auth: { persistSession: false } });

/** Everything the Content Security Policy blocked during the current test. Checked after every rider test. */
export const blocked: string[] = [];

/** Opens a fresh phone-sized browser, as a new visitor would. */
export async function newPhoneSession(browser: Browser, { showPrompts = false } = {}) {
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    // Login limits count codes per address; each rider gets their own so tests don't trip them.
    extraHTTPHeaders: { "x-forwarded-for": randomIp() },
  });
  if (!showPrompts) {
    // The Home Screen sheet and the alerts card have their own tests; elsewhere they'd just be in the way.
    await context.addInitScript(() => {
      try {
        localStorage.setItem("airbuddy-install-dismissed-at", String(Date.now()));
        localStorage.setItem("airbuddy-notify-card-dismissed-at", String(Date.now()));
      } catch {}
    });
  }
  const page = await context.newPage();
  // Any uncaught error in the page fails the test, even if the screen still looks fine.
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${e.message} (on ${page.url().replace(/^https?:\/\/[^/]+/, "")})`));
  // Anything the security policy blocks would be broken for riders too (see src/lib/securityHeaders.ts).
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy/i.test(m.text())) blocked.push(`${m.text()} (on ${page.url()})`);
  });
  return { context, page, errors };
}

/**
 * Waits until the page is interactive: React has taken over the element (hydration). Typing or picking a file
 * before that is lost, as it would be on a slow phone, so tests wait the way a rider's eyes would.
 */
export async function ready(page: Page, selector: string) {
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
    },
    selector,
    { timeout: 30_000 },
  );
}

/** Opens the Add trip form and taps "Type it instead", ready to type a flight number in. */
export async function openNewTrip(page: Page) {
  await openFinder(page);
  await page.getByRole("button", { name: /Type it instead/ }).click();
  await ready(page, "#flight");
}

/** Opens the Add trip form as riders first see it: on Find your flight. */
export async function openFinder(page: Page) {
  await page.goto("/trips/new");
  await ready(page, "[aria-pressed]");
}

/** Logs in with a phone number through the real login screen (the stand-in SMS service accepts OTP_CODE). */
export async function logIn(page: Page, phone: string) {
  await page.goto("/login");
  await ready(page, "#phone");
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByText(`We sent a 6-digit code to +91 ${phone.slice(0, 5)} ${phone.slice(5)}`)).toBeVisible();
  // The form submits by itself once six digits are in.
  await page.getByLabel("Code").fill(OTP_CODE);
}

/** Adds the name, gender and consent that every new rider has to give, and (unless `photo` is false) a photo. */
export async function setUpProfile(
  page: Page,
  { name, gender, photo = true }: { name: string; gender: "Woman" | "Man" | "Non-binary or other"; photo?: boolean },
) {
  await expect(page).toHaveURL(/\/profile/);
  await ready(page, "input[type=file]");
  if (photo) await addPhoto(page);
  await page.getByLabel("Name").fill(name);
  await page.getByLabel(gender, { exact: true }).check();
  await page.getByLabel(/I.m 18 or older/).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/trips$/);
}

/** Picks e2e/files/photo.png in the first "Choose a photo" button on the page and waits for the upload. */
export async function addPhoto(page: Page) {
  await page.locator("label", { hasText: "Choose a photo" }).locator("input[type=file]").setInputFiles("e2e/files/photo.png");
  await expect(page.getByText("Tap the photo to change it")).toBeVisible({ timeout: 20_000 });
}

export type Rider = { page: Page; phone: string; name: string; errors: string[] };

type NewRider = {
  name: string;
  gender?: "Woman" | "Man" | "Non-binary or other";
  showPrompts?: boolean;
  /** Add a profile photo at sign-up (the default). False skips it, as riders now may. */
  photo?: boolean;
  /** A fixed number, such as the admin's (ADMIN_PHONE); otherwise a random one. */
  phone?: string;
};

/**
 * `rider()` signs a brand-new rider up through the real screens and gives back their phone-sized page.
 * Every rider a test creates is deleted afterwards, with their trips and chats.
 */
export const test = base.extend<{ rider: (opts: NewRider) => Promise<Rider> }>({
  rider: async ({ browser }, use) => {
    const phones: string[] = [];
    const contexts: { close: () => Promise<void> }[] = [];
    await use(async ({ name, gender = "Man", showPrompts = false, photo = true, phone = newPhone() }) => {
      phones.push(phone);
      const { context, page, errors } = await newPhoneSession(browser, { showPrompts });
      contexts.push(context);
      await logIn(page, phone);
      await setUpProfile(page, { name, gender, photo });
      return { page, phone, name, errors };
    });
    for (const c of contexts) await c.close();
    const seen = blocked.splice(0);
    const db = admin();
    const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
    const emails = new Set(phones.map((p) => `91${p}@${appEnv.PHONE_LOGIN_EMAIL_DOMAIN}`));
    for (const u of data?.users ?? []) if (u.email && emails.has(u.email)) await db.auth.admin.deleteUser(u.id);
    expect(seen, "the security policy blocked something the app needs").toEqual([]);
  },
});

/** Picks an address from the (stand-in) Google suggestions. */
export async function chooseAddress(page: Page, search: string, suggestion: string) {
  await page.getByLabel(/Pickup address|Drop-off address/).fill(search);
  await page.getByRole("button", { name: new RegExp(suggestion) }).click();
  await expect(page.getByRole("group", { name: /Pickup address|Drop-off address/ }).getByRole("button", { name: "Change" })).toBeVisible();
}

/** Adds a trip to the airport by flight number, the way most riders do, and waits for the trip page. */
export async function addTripToAirport(page: Page, { flight = "6E 2131", date = tomorrow(), search, suggestion }: { flight?: string; date?: string; search: string; suggestion: string }) {
  await openNewTrip(page);
  await page.getByLabel("Departure date").fill(date);
  await page.getByLabel("Flight number").fill(flight);
  await expect(page.getByRole("group", { name: "Your flight" }).getByText("Departs")).toBeVisible();
  await chooseAddress(page, search, suggestion);
  await expect(page.getByLabel("Leave home at")).not.toHaveValue("");
  await page.getByRole("button", { name: "Find ride buddies" }).click();
  await tickSafetyNote(page);
  await expect(page).toHaveURL(/\/trips\/[0-9a-f-]{36}$/);
}

/** Every new trip shows "Before you share a ride"; it must be ticked before the trip is saved. */
export async function tickSafetyNote(page: Page) {
  const note = page.getByRole("dialog", { name: "Before you share a ride" });
  await expect(note.getByRole("button", { name: "Find ride buddies" })).toBeDisabled();
  await note.getByLabel(/I.ll decide for myself who I ride with/).check();
  await note.getByRole("button", { name: "Find ride buddies" }).click();
}

/**
 * A rider signed in with an email account, standing in for Google sign-in (which can't run in tests).
 * The session is made with the same Supabase calls the app uses and handed to the browser as cookies.
 */
export async function newGoogleSession(
  browser: Browser,
  email: string,
  /** Runs with the rider's own signed-in client before the browser gets the session, as a rider could from devtools. */
  asRider?: (client: ReturnType<typeof createServerClient>) => Promise<void>,
) {
  const db = admin();
  await db.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await db.auth.admin.generateLink({ type: "magiclink", email });
  const jar = new Map<string, string>();
  const cookies = () => [...jar].map(([name, value]) => ({ name, value }));
  const client = createServerClient(supabase.url, supabase.publishableKey, {
    cookies: { getAll: cookies, setAll: (set) => set.forEach(({ name, value }) => jar.set(name, value)) },
  });
  const { error } = await client.auth.verifyOtp({ type: "email", token_hash: link.properties!.hashed_token });
  if (error) throw error;
  if (asRider) await asRider(client);
  const session = await newPhoneSession(browser);
  await session.context.addCookies(cookies().map((c) => ({ ...c, url: appEnv.NEXT_PUBLIC_SITE_URL })));
  return session;
}

/** Deletes a rider made by newGoogleSession. */
export async function deleteGoogleRider(email: string) {
  const db = admin();
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data?.users ?? []) if (u.email === email) await db.auth.admin.deleteUser(u.id);
}
