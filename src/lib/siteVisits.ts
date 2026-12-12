/**
 * Website visit numbers from Vercel Web Analytics, for the admin page.
 * Needs a Vercel access token in VERCEL_ANALYTICS_TOKEN (server only, never shown).
 * The free Hobby plan keeps one month of data and can't break visits down by UTM tag,
 * which is why ad visits are also counted by the app itself (see adSource.ts).
 */

export type VisitDay = { day: string; visitors: number; pageviews: number };
export type Referrer = { host: string; visitors: number };
export type SiteVisits =
  | { status: "off" }
  | { status: "error"; message: string }
  | { status: "ok"; days: VisitDay[]; referrers: Referrer[] };

// This project's Vercel team and project. Not secret; override with env if the project moves.
const DEFAULT_TEAM_ID = "team_wt8EoFmZKPTUeKcD5sJJc8uP";
const DEFAULT_PROJECT_ID = "prj_wALhKQX6XJNCKX2mG7nOgWa8qNAK";
const API = "https://api.vercel.com/v1/query/web-analytics/visits/aggregate";

type Env = Record<string, string | undefined>;

export function analyticsConfig(env: Env) {
  const token = env.VERCEL_ANALYTICS_TOKEN?.trim();
  if (!token) return null;
  return {
    token,
    teamId: env.VERCEL_ANALYTICS_TEAM_ID?.trim() || DEFAULT_TEAM_ID,
    projectId: env.VERCEL_ANALYTICS_PROJECT_ID?.trim() || DEFAULT_PROJECT_ID,
  };
}

/** Vercel's daily rows ({timestamp, visitors, pageviews}) → one entry per day, oldest first. */
export function parseDays(json: unknown): VisitDay[] {
  const rows = (json as { data?: unknown })?.data;
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => ({
      day: String((r as { timestamp?: unknown }).timestamp ?? "").slice(0, 10),
      visitors: Number((r as { visitors?: unknown }).visitors) || 0,
      pageviews: Number((r as { pageviews?: unknown }).pageviews) || 0,
    }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.day))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Vercel's referrer rows → named sites, busiest first. Direct visits (no referrer) are labelled. */
export function parseReferrers(json: unknown, ownHost = "airbuddy.co.in"): Referrer[] {
  const rows = (json as { data?: unknown })?.data;
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => ({
      host: String((r as { referrerHostname?: unknown }).referrerHostname ?? ""),
      visitors: Number((r as { visitors?: unknown }).visitors) || 0,
    }))
    .filter((r) => r.host !== ownHost && !r.host.endsWith(`.${ownHost}`))
    .map((r) => ({ ...r, host: r.host === "" ? "Direct (typed, Home Screen app or link in a chat)" : r.host }))
    .sort((a, b) => b.visitors - a.visitors);
}

/** Today, last 7 days and all days returned (up to 30), added up by day. */
export function visitTotals(days: VisitDay[]) {
  const sum = (list: VisitDay[]) => list.reduce((t, d) => ({ visitors: t.visitors + d.visitors, pageviews: t.pageviews + d.pageviews }), { visitors: 0, pageviews: 0 });
  return { today: sum(days.slice(-1)), week: sum(days.slice(-7)), month: sum(days) };
}

export async function getSiteVisits(env: Env = process.env, now = new Date()): Promise<SiteVisits> {
  const config = analyticsConfig(env);
  if (!config) return { status: "off" };
  const since = new Date(now.getTime() - 29 * 86_400_000);
  since.setUTCHours(0, 0, 0, 0);
  const query = (by: string, limit: number) => {
    const p = new URLSearchParams({ teamId: config.teamId, projectId: config.projectId, since: since.toISOString(), until: now.toISOString(), by, limit: String(limit) });
    return fetch(`${API}?${p}`, {
      headers: { Authorization: `Bearer ${config.token}` },
      signal: AbortSignal.timeout(5000),
      // A few minutes old is fine and keeps API calls down when the page is reloaded.
      next: { revalidate: 300 },
    });
  };
  try {
    const [daysRes, refRes] = await Promise.all([query("day", 31), query("referrerHostname", 8)]);
    if (!daysRes.ok) return { status: "error", message: errorMessage(daysRes.status) };
    const days = parseDays(await daysRes.json());
    const referrers = refRes.ok ? parseReferrers(await refRes.json()).slice(0, 6) : [];
    return { status: "ok", days, referrers };
  } catch {
    return { status: "error", message: "Vercel didn't answer in time. Reload to try again." };
  }
}

export function errorMessage(status: number): string {
  if (status === 401 || status === 403) return "Vercel refused the token. Make a new one (scope: your team) and update VERCEL_ANALYTICS_TOKEN.";
  if (status === 404) return "Vercel couldn't find this project's analytics. Check Web Analytics is enabled, or set VERCEL_ANALYTICS_PROJECT_ID.";
  if (status === 429) return "Too many requests to Vercel just now. Reload in a minute.";
  return `Vercel answered with error ${status}. Reload to try again.`;
}
