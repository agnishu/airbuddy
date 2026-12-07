import type { ConfigCheck } from "./configCheck.ts";
import { looksLikeKeyProblem } from "./errorText.ts";

export type StatRow = { day: string; metric: string; count: number };
export type ErrorRow = { source: string; message: string; created_at: string };
export type JobRow = { job: string; last_run: string | null; last_status: string | null };

/** Today's date in India, as YYYY-MM-DD. */
export function indiaDate(at = new Date()) {
  return new Date(at.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

/** Totals for today, the last 7 days and the last 30 days (India time), per metric. */
export function sumStats(rows: StatRow[], now = new Date()) {
  const today = indiaDate(now);
  const daysAgo = (n: number) => indiaDate(new Date(now.getTime() - n * 86_400_000));
  const from7 = daysAgo(6);
  const from30 = daysAgo(29);
  const totals: Record<string, { today: number; week: number; month: number }> = {};
  for (const r of rows) {
    const t = (totals[r.metric] ??= { today: 0, week: 0, month: 0 });
    if (r.day === today) t.today += r.count;
    if (r.day >= from7) t.week += r.count;
    if (r.day >= from30) t.month += r.count;
  }
  const get = (metric: string) => totals[metric] ?? { today: 0, week: 0, month: 0 };
  return { get };
}

/** Which service each error source belongs to, and the setting to look at when its key fails. */
export const SERVICES: Record<string, { name: string; setting?: string }> = {
  verifynow: { name: "SMS login (VerifyNow)", setting: "VERIFYNOW_CUSTOMER_ID / VERIFYNOW_PASSWORD" },
  twofactor: { name: "SMS login (2Factor)", setting: "TWOFACTOR_API_KEY and your 2Factor balance" },
  login: { name: "Login" },
  flights: { name: "Flight lookup (AeroDataBox)", setting: "RAPIDAPI_KEY" },
  "flight-check": { name: "Flight delay re-check" },
  places: { name: "Address search (Google Maps)", setting: "GOOGLE_MAPS_API_KEY" },
  push: { name: "Notifications", setting: "VAPID keys" },
  profile: { name: "Profile" },
  feedback: { name: "Feedback form" },
  ekyc: { name: "DigiLocker ID check (eKYC Now)", setting: "EKYC_CUSTOMER_ID / EKYC_API_KEY and your eKYC Now balance" },
  crash: { name: "Server crash" },
  browser: { name: "Crash on a rider's phone" },
};

export type Attention = { level: "error" | "warn"; text: string; href: string };

/** The short "needs your attention" list at the top of the dashboard, worst first. */
export function attentionItems(input: {
  config: ConfigCheck[];
  errors: ErrorRow[];
  newProblems: number;
  newIdeas: number;
  reportsToReview: number;
  smsToday: number;
  smsLimit: number;
  flightsMonth: number;
  flightLimit: number;
  jobs: JobRow[];
  now?: Date;
}): Attention[] {
  const now = input.now ?? new Date();
  const items: Attention[] = [];
  const dayAgo = now.getTime() - 86_400_000;

  const badSettings = input.config.filter((c) => c.status === "error").length;
  const warnSettings = input.config.filter((c) => c.status === "warn").length;
  if (badSettings) items.push({ level: "error", text: `${badSettings} setting${badSettings === 1 ? "" : "s"} missing or broken`, href: "#settings" });

  // A key or account problem: the same error will keep happening until a setting is fixed.
  const keyTrouble = new Set(
    input.errors.filter((e) => new Date(e.created_at).getTime() > dayAgo && looksLikeKeyProblem(e.message)).map((e) => e.source),
  );
  for (const source of keyTrouble) {
    const s = SERVICES[source];
    items.push({
      level: "error",
      text: `${s?.name ?? source} is being refused${s?.setting ? `: check ${s.setting}` : ""}`,
      href: "#errors",
    });
  }

  const crashes = input.errors.filter((e) => (e.source === "crash" || e.source === "browser") && new Date(e.created_at).getTime() > dayAgo).length;
  if (crashes) items.push({ level: "error", text: `${crashes} crash${crashes === 1 ? "" : "es"} in the last 24 hours`, href: "#errors" });

  if (input.reportsToReview)
    items.push({ level: "error", text: `${input.reportsToReview} safety report${input.reportsToReview === 1 ? "" : "s"} to review`, href: "#safety" });

  for (const job of input.jobs) {
    const maxAgeHours = job.job === "flight-check" ? 1 : 26;
    if (job.last_status === "failed") items.push({ level: "error", text: `Background job "${job.job}" failed last time`, href: "#jobs" });
    else if (!job.last_run || now.getTime() - new Date(job.last_run).getTime() > maxAgeHours * 3_600_000)
      items.push({ level: "warn", text: `Background job "${job.job}" hasn't run recently`, href: "#jobs" });
  }

  const pct = (used: number, limit: number) => (limit > 0 ? used / limit : 0);
  if (pct(input.smsToday, input.smsLimit) >= 0.8)
    items.push({ level: input.smsToday >= input.smsLimit ? "error" : "warn", text: `SMS codes: ${input.smsToday} of ${input.smsLimit} used in 24 hours`, href: "#limits" });
  if (pct(input.flightsMonth, input.flightLimit) >= 0.8)
    items.push({ level: input.flightsMonth >= input.flightLimit ? "error" : "warn", text: `Flight lookups: ${input.flightsMonth} of ${input.flightLimit} used this month`, href: "#limits" });

  if (input.newProblems) items.push({ level: "warn", text: `${input.newProblems} new problem report${input.newProblems === 1 ? "" : "s"} from riders`, href: "#feedback" });
  if (warnSettings) items.push({ level: "warn", text: `${warnSettings} setting${warnSettings === 1 ? "" : "s"} to review before launch`, href: "#settings" });
  if (input.newIdeas) items.push({ level: "warn", text: `${input.newIdeas} new idea${input.newIdeas === 1 ? "" : "s"} from riders`, href: "#feedback" });

  return items.sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1));
}
