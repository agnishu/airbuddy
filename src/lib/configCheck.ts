import { DEFAULT_OTP_PROVIDER, isProviderConfigured, OTP_PROVIDERS, type OtpProvider } from "./otpProvider.ts";
import { parseTestNumbers } from "./phone.ts";
import { resolveLimit, type LimitName, type ResolvedLimit } from "./limits.ts";

export type CheckStatus = "error" | "warn" | "ok";

export type ConfigCheck = {
  area: string;
  /** The Vercel environment variable(s) to change. */
  setting: string;
  status: CheckStatus;
  /** Plain-language state and what to do. Never contains a secret value. */
  note: string;
};

type Env = Record<string, string | undefined>;

const has = (env: Env, ...names: string[]) => names.some((n) => Boolean(env[n]?.trim()));

/** The flight API's free plan allows about 200 lookups a month; Pro allows about 2,400. */
export const FREE_FLIGHT_LIMIT = 200;
const PHONE_EMAIL_DOMAIN = "phone.airbuddy.app";

/**
 * Checks the app's settings (Vercel environment variables) for anything missing, left on a test
 * value, or out of step. Only names and safe values (limits, public addresses) are ever shown.
 */
export function checkConfig(
  env: Env,
  { otpProvider = DEFAULT_OTP_PROVIDER, limits = {} }: { otpProvider?: OtpProvider; limits?: Partial<Record<LimitName, ResolvedLimit>> } = {},
): ConfigCheck[] {
  const checks: ConfigCheck[] = [];
  // Limits changed on the admin page win over the Vercel variable, so report the value actually in use.
  const limit = (name: LimitName, envName: string) => {
    const l = limits[name] ?? resolveLimit(name, null, env);
    const setting = l.source === "dashboard" ? `${envName} (overridden under Limits)` : envName;
    return { value: l.value, setting, suffix: l.source === "default" ? " (default)" : l.source === "dashboard" ? ", set on this page" : "" };
  };
  const add = (area: string, setting: string, status: CheckStatus, note: string) => checks.push({ area, setting, status, note });

  // Database
  if (!has(env, "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_NISHSUPABASE_URL"))
    add("Database", "NEXT_PUBLIC_SUPABASE_URL", "error", "Missing. The app can't reach its database.");
  if (!has(env, "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "NISHSUPABASE_SECRET_KEY", "NISHSUPABASE_SERVICE_ROLE_KEY"))
    add("Database", "SUPABASE_SECRET_KEY", "error", "Missing. Phone login, flight lookups and alerts won't work.");
  else add("Database", "Supabase keys", "ok", "Set.");

  // Login
  // Both SMS services: the one picked under "Login codes" must be set up; the other is only a fallback.
  for (const provider of ["verifynow", "twofactor"] as const) {
    const { name, settings } = OTP_PROVIDERS[provider];
    const inUse = provider === otpProvider;
    if (isProviderConfigured(provider, env)) add("Login", `${name} SMS`, "ok", inUse ? "Set, and sending login codes now." : "Set. Not in use; you can switch to it under Login codes.");
    else if (inUse) add("Login", settings.join(", "), "error", `Missing, but ${name} is picked under Login codes, so login codes can't be sent by SMS.`);
    else add("Login", settings.join(", "), "ok", `Not set. Only needed to switch login codes to ${name}.`);
  }

  const testNumbers = parseTestNumbers(env.OTP_TEST_NUMBERS).size;
  if (testNumbers > 0)
    add(
      "Login",
      "OTP_TEST_NUMBERS",
      "warn",
      `${testNumbers} test ${testNumbers === 1 ? "number logs" : "numbers log"} in with a fixed code and no SMS. Delete this setting before launch.`,
    );

  const otpLimit = limit("otp_daily", "OTP_DAILY_LIMIT");
  add("Login", otpLimit.setting, "ok", `${otpLimit.value} SMS codes a day across everyone${otpLimit.suffix}.`);

  const turnstilePublic = has(env, "NEXT_PUBLIC_TURNSTILE_SITE_KEY");
  const turnstileSecret = has(env, "TURNSTILE_SECRET_KEY");
  if (!turnstilePublic && !turnstileSecret)
    add("Login", "NEXT_PUBLIC_TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY", "warn", "Bot check is off, so scripts could request SMS codes and run up the bill.");
  else if (turnstilePublic !== turnstileSecret)
    add(
      "Login",
      turnstileSecret ? "NEXT_PUBLIC_TURNSTILE_SITE_KEY" : "TURNSTILE_SECRET_KEY",
      "error",
      turnstileSecret ? "Missing while the secret key is set: nobody can pass the bot check, so SMS login is blocked." : "Missing while the site key is set: the bot check isn't actually checked.",
    );
  else add("Login", "Turnstile bot check", "ok", "Set.");

  if (has(env, "PHONE_LOGIN_EMAIL_DOMAIN") && env.PHONE_LOGIN_EMAIL_DOMAIN!.trim() !== PHONE_EMAIL_DOMAIN)
    add("Login", "PHONE_LOGIN_EMAIL_DOMAIN", "warn", `Set to something other than ${PHONE_EMAIL_DOMAIN}. Existing phone users would get new, empty accounts. Delete it unless that's intended.`);

  // Flights
  if (!has(env, "RAPIDAPI_KEY")) add("Flights", "RAPIDAPI_KEY", "error", "Missing. Riders must type flight details by hand.");
  const flightLimit = limit("flight_lookups_monthly", "FLIGHT_LOOKUPS_PER_MONTH");
  if (flightLimit.value <= FREE_FLIGHT_LIMIT)
    add(
      "Flights",
      flightLimit.setting,
      "warn",
      `${flightLimit.value} lookups a month, the free-plan level. After upgrading AeroDataBox to Pro ($8/month), raise it to 2400 under Limits above.`,
    );
  else add("Flights", flightLimit.setting, "ok", `${flightLimit.value} lookups a month${flightLimit.suffix}.`);

  // Maps
  if (!has(env, "GOOGLE_MAPS_API_KEY"))
    add("Maps", "GOOGLE_MAPS_API_KEY", "error", "Missing. Address search won't work; current location falls back to OpenStreetMap.");
  else add("Maps", "GOOGLE_MAPS_API_KEY", "ok", "Set.");

  // DigiLocker ID check (optional)
  const ekycId = has(env, "EKYC_CUSTOMER_ID");
  const ekycKey = has(env, "EKYC_API_KEY");
  if (ekycId !== ekycKey)
    add("ID check", ekycId ? "EKYC_API_KEY" : "EKYC_CUSTOMER_ID", "error", "Missing while the other eKYC Now setting is set, so riders can't verify their ID.");
  else if (!ekycId) add("ID check", "EKYC_CUSTOMER_ID, EKYC_API_KEY", "ok", "Off. Add both to offer DigiLocker ID checks.");
  else {
    const idLimit = limit("id_checks_monthly", "EKYC_CHECKS_PER_MONTH");
    add("ID check", idLimit.setting, "ok", `DigiLocker ID checks on, up to ${idLimit.value} a month${idLimit.suffix}.`);
  }

  // Alerts and background jobs
  if (!has(env, "NEXT_PUBLIC_VAPID_PUBLIC_KEY") || !has(env, "VAPID_PRIVATE_KEY"))
    add("Alerts", "NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY", "error", "Missing. Phone notifications aren't sent.");
  else add("Alerts", "Notification keys", "ok", "Set.");
  if (!has(env, "CRON_SECRET"))
    add("Alerts", "CRON_SECRET", "error", "Missing. The flight delay re-check and ride safety reminders can't run.");

  // Site
  const site = env.NEXT_PUBLIC_SITE_URL?.trim();
  const production = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (site && production && !site.replace(/\/+$/, "").endsWith(`//${production}`))
    add("Site", "NEXT_PUBLIC_SITE_URL", "warn", `Set to ${site}, but the live address is https://${production}. Links in alerts may point to the old address.`);
  if (!has(env, "NEXT_PUBLIC_SUPPORT_EMAIL"))
    add("Site", "NEXT_PUBLIC_SUPPORT_EMAIL", "warn", "Not set, so the Profile page shows no email for help.");
  if (!has(env, "NEXT_PUBLIC_GRIEVANCE_OFFICER"))
    add("Site", "NEXT_PUBLIC_GRIEVANCE_OFFICER", "warn", "Not set. India's IT Rules require the Grievance Officer's name on the Contact page.");
  if (!has(env, "NEXT_PUBLIC_UPI_ID")) add("Site", "NEXT_PUBLIC_UPI_ID", "warn", "Not set, so the donation card is hidden.");
  if (!has(env, "NEXT_PUBLIC_OLA_XAPP_TOKEN")) add("Site", "NEXT_PUBLIC_OLA_XAPP_TOKEN", "ok", "Not set, so only the Uber button shows. Fine until Ola gives a partner token.");
  if (has(env, "VERCEL_ANALYTICS_TOKEN")) add("Site", "VERCEL_ANALYTICS_TOKEN", "ok", "Set. Website visits show under Visitors and ads.");
  else add("Site", "VERCEL_ANALYTICS_TOKEN", "ok", "Not set, so website visits from Vercel Analytics don't show here. Ad visits and sign-ups are still counted.");

  const order: Record<CheckStatus, number> = { error: 0, warn: 1, ok: 2 };
  return checks.sort((a, b) => order[a.status] - order[b.status]);
}
