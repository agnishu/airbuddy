import { execSync } from "node:child_process";

export const APP_PORT = 3100;
export const MOCK_PORT = 4010;
/** The one number allowed into the admin dashboard in tests. */
export const ADMIN_PHONE = "9000000001";

export const APP_URL = `http://127.0.0.1:${APP_PORT}`;

/** The local Supabase that `npx supabase start` runs (API, keys and database URL). */
function localSupabase() {
  try {
    const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const vars = Object.fromEntries(
      out
        .split("\n")
        .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
        .filter((m): m is RegExpMatchArray => Boolean(m))
        .map((m) => [m[1], m[2]]),
    );
    if (vars.API_URL) return { url: vars.API_URL, publishableKey: vars.PUBLISHABLE_KEY, secretKey: vars.SECRET_KEY };
  } catch {
    // Not running: global-setup.ts explains what to do.
  }
  return { url: "http://127.0.0.1:54321", publishableKey: "", secretKey: "" };
}

export const supabase = localSupabase();

/**
 * Settings for the app under test. Every outside service points at the stand-in (e2e/mock-server.ts),
 * and every optional setting is spelled out so a developer's own .env.local can't leak real keys into tests.
 */
export const appEnv: Record<string, string> = {
  NEXT_PUBLIC_SUPABASE_URL: supabase.url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: supabase.publishableKey,
  SUPABASE_SECRET_KEY: supabase.secretKey,
  NEXT_PUBLIC_SITE_URL: APP_URL,
  E2E_MOCK_URL: `http://127.0.0.1:${MOCK_PORT}`,
  VERIFYNOW_CUSTOMER_ID: "mock",
  VERIFYNOW_PASSWORD: "mock",
  TWOFACTOR_API_KEY: "mock",
  PHONE_LOGIN_EMAIL_DOMAIN: "phone.airbuddy.test",
  OTP_TEST_NUMBERS: "",
  OTP_DAILY_LIMIT: "100000",
  // The bot check needs Cloudflare's widget in the browser, so it is off in tests (the server skips it without a key).
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  TURNSTILE_SECRET_KEY: "",
  RAPIDAPI_KEY: "mock",
  FLIGHT_LOOKUPS_PER_USER_PER_DAY: "1000",
  FLIGHT_LOOKUPS_PER_MONTH: "100000",
  GOOGLE_MAPS_API_KEY: "mock",
  EKYC_CUSTOMER_ID: "mock",
  EKYC_API_KEY: "mock",
  EKYC_CHECKS_PER_MONTH: "100000",
  NEXT_PUBLIC_UPI_ID: "airbuddy-test@upi",
  // A public key only, so the "Turn on alerts" card shows. With no private key nothing is ever sent.
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "BHltFwKQovPhkLtDzpK7DQu4H9r6YLQIIRqhY7OHeD3QR2FHxUAP0AzarMt9yhJ6FPgLncdgXX6sawcBS68RQU0",
  VAPID_PRIVATE_KEY: "",
  NEXT_PUBLIC_UBER_CLIENT_ID: "",
  NEXT_PUBLIC_OLA_XAPP_TOKEN: "",
  NEXT_PUBLIC_SUPPORT_EMAIL: "help@airbuddy.test",
  NEXT_PUBLIC_GRIEVANCE_OFFICER: "Test Officer",
  ADMIN_LOGINS: ADMIN_PHONE,
  NEXT_TELEMETRY_DISABLED: "1",
};
