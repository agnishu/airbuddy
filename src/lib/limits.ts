/**
 * Usage limits the admin can change on the dashboard without a redeploy (stored in app_settings).
 * Each one still has a Vercel environment variable and a built-in default: those are used when
 * nothing is saved on the dashboard, or the saved value can't be read.
 */
export const LIMITS = {
  otp_daily: {
    label: "SMS login codes a day",
    help: "Across everyone, in any 24 hours. Stops SMS spend running away; Google sign-in keeps working.",
    env: "OTP_DAILY_LIMIT",
    fallback: 500,
    max: 100_000,
  },
  flight_lookups_monthly: {
    label: "Flight lookups a month",
    help: "Lookups that reach AeroDataBox (cached repeats are free). Free plan ≈ 180, Pro ≈ 2,400. Delay re-checks may use 80% of it.",
    env: "FLIGHT_LOOKUPS_PER_MONTH",
    fallback: 180,
    max: 1_000_000,
  },
  flight_boards_monthly: {
    label: "Find my flight boards a month",
    help: "Airport boards fetched for Find my flight (2 AeroDataBox units each, shared by every rider for a day). Also counted in flight lookups a month.",
    env: "FLIGHT_BOARDS_PER_MONTH",
    fallback: 60,
    max: 1_000_000,
  },
  flight_lookups_per_rider_daily: {
    label: "Flight lookups per rider a day",
    help: "So one rider can't use up the month's lookups.",
    env: "FLIGHT_LOOKUPS_PER_USER_PER_DAY",
    fallback: 15,
    max: 1_000,
  },
  id_checks_monthly: {
    label: "DigiLocker ID checks a month",
    help: "Checks started, across everyone. Each costs about ₹2.49 to ₹10 + GST.",
    env: "EKYC_CHECKS_PER_MONTH",
    fallback: 200,
    max: 100_000,
  },
  id_checks_per_rider_daily: {
    label: "DigiLocker tries per rider a day",
    help: "So tapping the button again and again can't run up the bill.",
    env: "EKYC_TRIES_PER_DAY",
    fallback: 3,
    max: 100,
  },
} as const;

export type LimitName = keyof typeof LIMITS;
export type LimitSource = "dashboard" | "vercel" | "default";
export type ResolvedLimit = { value: number; source: LimitSource };

export const LIMIT_NAMES = Object.keys(LIMITS) as LimitName[];

/** The app_settings key a limit is saved under. */
export const settingKey = (name: LimitName) => `limit:${name}`;

export function parseLimitName(value: unknown): LimitName | null {
  return typeof value === "string" && (LIMIT_NAMES as string[]).includes(value) ? (value as LimitName) : null;
}

/** A whole number from 1 up to the limit's maximum (commas and spaces allowed), otherwise null. */
export function parseLimitValue(name: LimitName, raw: unknown): number | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw).replace(/[,\s_]/g, "");
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= LIMITS[name].max ? n : null;
}

/** Dashboard value first, then the Vercel variable, then the built-in default. */
export function resolveLimit(name: LimitName, saved: string | null | undefined, env: Record<string, string | undefined>): ResolvedLimit {
  const fromDashboard = saved == null ? null : parseLimitValue(name, saved);
  if (fromDashboard != null) return { value: fromDashboard, source: "dashboard" };
  const fromEnv = parseLimitValue(name, env[LIMITS[name].env] ?? "");
  if (fromEnv != null) return { value: fromEnv, source: "vercel" };
  return { value: LIMITS[name].fallback, source: "default" };
}

/** Where the value comes from, in words for the dashboard. */
export function sourceNote(name: LimitName, source: LimitSource) {
  if (source === "dashboard") return "Set here";
  if (source === "vercel") return `From ${LIMITS[name].env} in Vercel`;
  return "Built-in default";
}
