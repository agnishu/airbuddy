import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Header } from "@/components/Header";
import { isAdmin } from "@/lib/adminAccess";
import { attentionItems, SERVICES, sumStats, type ErrorRow, type JobRow, type StatRow } from "@/lib/adminSummary";
import { checkConfig, type CheckStatus } from "@/lib/configCheck";
import { deviceSummary } from "@/lib/feedback";
import { createServiceClient, requireUser } from "@/lib/supabase/server";
import { isProviderConfigured, OTP_PROVIDERS, type OtpProvider } from "@/lib/otpProvider";
import { currentOtpProvider } from "@/lib/otpSettings";
import { LIMITS, sourceNote, type LimitName, type ResolvedLimit } from "@/lib/limits";
import { getAllLimits } from "@/lib/limitSettings";
import { adStats, sourceLabel, type AdRow } from "@/lib/adSource";
import { getSiteVisits, visitTotals } from "@/lib/siteVisits";
import { reviewReports, setFeedbackStatus, setLimit, setOtpProvider } from "./actions";

export const metadata: Metadata = { title: "Admin · Airbuddy", robots: { index: false } };

type FeedbackRow = {
  id: string;
  kind: string;
  message: string;
  page: string | null;
  device: string | null;
  status: string;
  created_at: string;
  profiles: { full_name: string } | null;
};
type Person = { full_name: string; created_at: string; paused?: boolean } | null;
type ReportRow = {
  id: string;
  reason: string;
  created_at: string;
  reporter_id: string;
  reported_id: string;
  request_id: string | null;
  reporter: Person;
  reported: Person;
};
type ChatLine = { request_id: string; sender_id: string; kind: string; body: string; created_at: string };
type PausedRow = { id: string; full_name: string };
type RatingRow = {
  id: string;
  shared: "yes" | "no" | "no_show";
  thumbs_up: boolean | null;
  tags: string[];
  comment: string | null;
  ride_at: string;
  rated_id: string;
  rater: { full_name: string } | null;
  rated: { full_name: string } | null;
};

const ist = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const when = (iso: string | null) => (iso ? ist.format(new Date(iso)) : "never");

function startOfMonthUtc() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-16 space-y-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const dot: Record<CheckStatus, string> = { error: "bg-red-600", warn: "bg-amber-500", ok: "bg-emerald-600" };

/** A limit the admin can change here: how much is used (when counted), the cap, and a small form to change it. */
function LimitCard({ name, limit, used, usedLabel, hint }: { name: LimitName; limit: ResolvedLimit; used?: number; usedLabel?: string; hint?: string }) {
  const def = LIMITS[name];
  const pct = used != null && limit.value > 0 ? Math.min(100, Math.round((used / limit.value) * 100)) : 0;
  const color = pct >= 100 ? "bg-red-600" : pct >= 80 ? "bg-amber-500" : "bg-sky-700";
  return (
    <div className="card space-y-2" data-limit={name}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-medium">{usedLabel ?? def.label}</p>
        <p className="text-sm text-slate-600">
          {used != null ? `${used.toLocaleString("en-IN")} of ${limit.value.toLocaleString("en-IN")}` : limit.value.toLocaleString("en-IN")}
        </p>
      </div>
      {used != null && (
        <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="meter" aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit.value} aria-label={usedLabel ?? def.label}>
          <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      <p className="text-sm text-slate-500">{hint ? `${hint} ` : ""}{def.help}</p>
      <form action={setLimit} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
        <input type="hidden" name="name" value={name} />
        <label className="min-w-0 flex-1 space-y-1 text-sm">
          <span className="block font-medium text-slate-700">{def.label}</span>
          <input
            name="value"
            type="number"
            inputMode="numeric"
            min={1}
            max={def.max}
            step={1}
            required
            defaultValue={limit.value}
            className="field tabular-nums"
          />
        </label>
        <button className="btn-secondary px-3 py-2 text-sm">Save</button>
        <p className="w-full text-xs text-slate-500">
          {sourceNote(name, limit.source)}
          {limit.source === "dashboard" && (
            <>
              {" · "}
              <button name="reset" value="1" formNoValidate className="underline" aria-label={`Back to default for ${def.label}`}>
                Back to default
              </button>
            </>
          )}
        </p>
      </form>
    </div>
  );
}

const LIMIT_NOTICES: Record<string, { ok: boolean; text: string }> = {
  saved: { ok: true, text: "Saved. The new limit applies from the next request, no redeploy needed." },
  invalid: { ok: false, text: "Enter a whole number of 1 or more." },
  failed: { ok: false, text: "Couldn't save. Run the SMS service SQL in Supabase (it adds the settings table), then try again." },
};

const OTP_NOTICES: Record<string, { ok: boolean; text: string }> = {
  saved: { ok: true, text: "Saved. The next login code goes through this service." },
  "not-set": { ok: false, text: "That service's keys aren't in Vercel yet, so it can't be picked." },
  failed: { ok: false, text: "Couldn't save. Run the SMS service SQL in Supabase, then try again." },
};

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const { user } = await requireUser();
  // Anyone else gets an ordinary "page not found", so the page's existence isn't advertised.
  if (!(await isAdmin(user))) notFound();

  const db = createServiceClient();
  const now = new Date();
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const nowIso = now.toISOString();

  const [{ otp, limit: limitParam, which }, otpProvider, limits, twoFactorToday] = await Promise.all([
    searchParams,
    currentOtpProvider(),
    getAllLimits(),
    db.from("phone_verifications").select("id", { count: "exact", head: true }).like("verification_id", "2factor:%").gte("created_at", new Date(now.getTime() - 86_400_000).toISOString()),
  ]);
  const otpNotice = typeof otp === "string" ? otp : undefined;
  const limitNotice = typeof limitParam === "string" ? LIMIT_NOTICES[limitParam] : undefined;
  const limitNoticeFor = typeof which === "string" && which in LIMITS ? LIMITS[which as LimitName].label : null;
  const [stats, riders, openTrips, confirmedTrips, sms, flights, boards, idChecks, idVerified, feedbackNew, feedbackDone, errors, reports, reportCount, jobs, pausedRiders] = await Promise.all([
    db.from("daily_stats").select("day, metric, count").gte("day", new Date(now.getTime() - 31 * 86_400_000).toISOString().slice(0, 10)),
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("trips").select("id", { count: "exact", head: true }).eq("status", "open").gte("ride_time", nowIso),
    db.from("trips").select("id", { count: "exact", head: true }).eq("status", "matched").gte("ride_time", nowIso),
    db.from("phone_verifications").select("id", { count: "exact", head: true }).gte("created_at", ago(24)),
    db.from("flight_lookups").select("id", { count: "exact", head: true }).gte("created_at", startOfMonthUtc()),
    db.from("flight_lookups").select("id", { count: "exact", head: true }).like("flight_number", "BOARD:%").gte("created_at", startOfMonthUtc()),
    db.from("id_checks").select("id", { count: "exact", head: true }).gte("created_at", startOfMonthUtc()),
    db.from("profiles").select("id", { count: "exact", head: true }).not("id_verified_at", "is", null),
    db.from("feedback").select("id, kind, message, page, device, status, created_at, profiles(full_name)").eq("status", "new").order("created_at", { ascending: false }).limit(50),
    db.from("feedback").select("id, kind, message, page, device, status, created_at, profiles(full_name)").eq("status", "done").order("created_at", { ascending: false }).limit(10),
    db.from("app_errors").select("source, message, created_at").gte("created_at", ago(24 * 7)).order("created_at", { ascending: false }).limit(500),
    db
      .from("reports")
      .select("id, reason, created_at, reporter_id, reported_id, request_id, reporter:profiles!reports_reporter_id_fkey(full_name, created_at), reported:profiles!reports_reported_id_fkey(full_name, created_at, paused)")
      .eq("status", "new")
      .order("created_at", { ascending: true })
      .limit(100),
    db.from("reports").select("id", { count: "exact", head: true }).gte("created_at", ago(24 * 7)),
    db.rpc("admin_job_status"),
    db.from("profiles").select("id, full_name").eq("paused", true).order("full_name").limit(100),
  ]);

  // Ride ratings in the last 30 days. Fails quietly (section says so) until the 2026-12-10 ratings SQL is run.
  const { data: ratingData, error: ratingError } = await db
    .from("ride_ratings")
    .select("id, shared, thumbs_up, tags, comment, ride_at, rated_id, rater:profiles!ride_ratings_rater_id_fkey(full_name), rated:profiles!ride_ratings_rated_id_fkey(full_name)")
    .gte("created_at", ago(24 * 30))
    .order("created_at", { ascending: false })
    .limit(500);
  const ratingRows = (ratingData ?? []) as unknown as RatingRow[];
  const noShows = ratingRows.filter((r) => r.shared === "no_show");
  const noShowCount = new Map<string, number>();
  for (const r of noShows) noShowCount.set(r.rated_id, (noShowCount.get(r.rated_id) ?? 0) + 1);
  // Thumbs down and any note, newest first: these are what the admin should read.
  const toRead = ratingRows.filter((r) => r.shared !== "no_show" && (r.thumbs_up === false || r.comment)).slice(0, 50);
  // Visitors (Vercel Web Analytics) and which ads brought visits and sign-ups (counted by the app).
  const [siteVisits, adLandings, adSignups] = await Promise.all([
    getSiteVisits(),
    db.from("ad_landings").select("source, campaign, content").gte("created_at", ago(24 * 30)).limit(20000),
    db.from("signup_sources").select("source, campaign, content").gte("created_at", ago(24 * 30)).limit(20000),
  ]);
  const adsReady = !adLandings.error && !adSignups.error;
  const ads = adsReady ? adStats((adLandings.data ?? []) as AdRow[], (adSignups.data ?? []) as AdRow[]) : [];
  const adSignupTotal = ads.reduce((t, a) => t + a.signups, 0);
  const visitTotal = siteVisits.status === "ok" ? visitTotals(siteVisits.days) : null;
  const firstName = (p: { full_name: string } | null) => p?.full_name?.split(" ")[0] || "Deleted account";

  const { get } = sumStats((stats.data ?? []) as StatRow[], now);
  const config = checkConfig(process.env, { otpProvider, limits });
  const errorRows = (errors.data ?? []) as ErrorRow[];
  const jobRows = (jobs.data ?? []) as (JobRow & { schedule: string; last_message: string | null })[];
  const fresh = (feedbackNew.data ?? []) as unknown as FeedbackRow[];
  const done = (feedbackDone.data ?? []) as unknown as FeedbackRow[];

  // Open reports grouped by the rider they're about, oldest first, with the chat each came from.
  const openReports = (reports.data ?? []) as unknown as ReportRow[];
  const requestIds = [...new Set(openReports.map((r) => r.request_id).filter((id): id is string => Boolean(id)))];
  const { data: chatRows } = requestIds.length
    ? await db.from("messages").select("request_id, sender_id, kind, body, created_at").in("request_id", requestIds).order("created_at").limit(500)
    : { data: [] };
  const chats = new Map<string, ChatLine[]>();
  for (const m of (chatRows ?? []) as ChatLine[]) chats.set(m.request_id, [...(chats.get(m.request_id) ?? []), m]);
  const byRider = new Map<string, ReportRow[]>();
  for (const r of openReports) byRider.set(r.reported_id, [...(byRider.get(r.reported_id) ?? []), r]);
  const reviewedPaused = ((pausedRiders.data ?? []) as PausedRow[]).filter((p) => !byRider.has(p.id));
  const age = (iso?: string) => {
    if (!iso) return "";
    const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
    return days < 1 ? "joined today" : `joined ${days} day${days === 1 ? "" : "s"} ago`;
  };

  const attention = attentionItems({
    config,
    errors: errorRows,
    newProblems: fresh.filter((f) => f.kind === "problem").length,
    newIdeas: fresh.filter((f) => f.kind !== "problem").length,
    reportsToReview: openReports.length,
    smsToday: sms.count ?? 0,
    smsLimit: limits.otp_daily.value,
    flightsMonth: flights.count ?? 0,
    flightLimit: limits.flight_lookups_monthly.value,
    jobs: jobRows,
    now,
  });

  // Errors grouped by service, busiest first.
  const bySource = new Map<string, { day: number; week: number; latest: ErrorRow }>();
  for (const e of errorRows) {
    const g = bySource.get(e.source) ?? { day: 0, week: 0, latest: e };
    g.week++;
    if (e.created_at >= ago(24)) g.day++;
    bySource.set(e.source, g);
  }
  const groups = [...bySource.entries()].sort((a, b) => b[1].day - a[1].day || b[1].week - a[1].week);

  const usage = [
    { label: "Sign-ups", metric: "signups" },
    { label: "Trips added", metric: "trips" },
    { label: "Ride requests sent", metric: "requests" },
    { label: "Rides confirmed", metric: "confirmed_rides" },
    { label: "Problems and ideas sent", metric: "feedback" },
    { label: "Accounts deleted", metric: "accounts_deleted" },
  ];
  const trips30 = get("trips").month;
  // Each confirmed ride pairs two trips.
  const matchRate = trips30 ? Math.round(((get("confirmed_rides").month * 2) / trips30) * 100) : null;

  const feedbackCard = (f: FeedbackRow) => (
    <li key={f.id} className={`card space-y-2 ${f.status === "done" ? "opacity-60" : ""}`}>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className={`rounded-full px-2 py-0.5 font-medium ${f.kind === "problem" ? "bg-red-50 text-red-700" : f.kind === "idea" ? "bg-sky-50 text-sky-800" : "bg-slate-100 text-slate-700"}`}>
          {f.kind === "problem" ? "Problem" : f.kind === "idea" ? "Idea" : "Other"}
        </span>
        <span className="text-slate-500">{when(f.created_at)}</span>
      </div>
      <p className="whitespace-pre-wrap break-words">{f.message}</p>
      <p className="text-sm text-slate-500">
        {[f.profiles?.full_name?.split(" ")[0] ?? "Deleted account", f.page && `from ${f.page}`, deviceSummary(f.device)].filter(Boolean).join(" · ")}
      </p>
      <form action={setFeedbackStatus}>
        <input type="hidden" name="id" value={f.id} />
        <input type="hidden" name="status" value={f.status === "done" ? "new" : "done"} />
        <button className="text-sm font-medium text-sky-700">{f.status === "done" ? "Move back to new" : "Mark as done"}</button>
      </form>
    </li>
  );

  return (
    <>
      <Header title="Admin dashboard" back="/profile" />
      <main className="flex-1 space-y-8 px-4 py-6">
        <Section id="attention" title="Needs your attention">
          {attention.length === 0 ? (
            <p className="card bg-emerald-50 text-emerald-800">All good. No errors, limits or reports need you right now.</p>
          ) : (
            <ul className="card divide-y divide-slate-100 p-0">
              {attention.map((a) => (
                <li key={a.text}>
                  <a href={a.href} className="flex items-center gap-3 px-4 py-3">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.level === "error" ? "bg-red-600" : "bg-amber-500"}`} aria-hidden />
                    <span className="flex-1">{a.text}</span>
                    <span className="text-slate-400" aria-hidden>
                      ›
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-slate-500">Updated {when(nowIso)}. Pull down or reload for the latest.</p>
        </Section>

        <Section id="usage" title="Usage">
          <div className="grid grid-cols-2 gap-3">
            <div className="card">
              <p className="text-2xl font-semibold">{(riders.count ?? 0).toLocaleString("en-IN")}</p>
              <p className="text-sm text-slate-600">riders signed up</p>
            </div>
            <div className="card">
              <p className="text-2xl font-semibold">{openTrips.count ?? 0}</p>
              <p className="text-sm text-slate-600">upcoming trips looking for a buddy</p>
            </div>
            <div className="card">
              <p className="text-2xl font-semibold">{confirmedTrips.count ?? 0}</p>
              <p className="text-sm text-slate-600">upcoming trips with a confirmed ride</p>
            </div>
            <div className="card">
              <p className="text-2xl font-semibold">{matchRate === null ? "–" : `${matchRate}%`}</p>
              <p className="text-sm text-slate-600">of trips in 30 days ended in a shared ride</p>
            </div>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium"></th>
                  <th className="px-2 py-2 text-right font-medium">Today</th>
                  <th className="px-2 py-2 text-right font-medium">7 days</th>
                  <th className="px-4 py-2 text-right font-medium">30 days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usage.map((u) => {
                  const t = get(u.metric);
                  return (
                    <tr key={u.metric}>
                      <td className="px-4 py-2">{u.label}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{t.today}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{t.week}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{t.month}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-slate-500">Counted from 3 December 2026, when this dashboard was added. Days are India time.</p>
        </Section>

        <Section id="visitors" title="Visitors and ads">
          {siteVisits.status === "off" && (
            <p className="card text-sm text-slate-600">
              Website visits from Vercel Analytics show here once VERCEL_ANALYTICS_TOKEN is added in Vercel (a Vercel access token, then redeploy).
            </p>
          )}
          {siteVisits.status === "error" && <p className="card bg-amber-50 text-sm text-amber-900">Couldn&apos;t load website visits: {siteVisits.message}</p>}
          {siteVisits.status === "ok" && visitTotal && (
            <>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: "today", t: visitTotal.today },
                  { label: "7 days", t: visitTotal.week },
                  { label: `${siteVisits.days.length} days`, t: visitTotal.month },
                ].map(({ label, t }) => (
                  <div key={label} className="card">
                    <p className="text-2xl font-semibold tabular-nums">{t.visitors.toLocaleString("en-IN")}</p>
                    <p className="text-sm text-slate-600">visitors, {label}</p>
                    <p className="text-xs text-slate-500">{t.pageviews.toLocaleString("en-IN")} pages</p>
                  </div>
                ))}
              </div>
              {visitTotal.week.visitors > 0 && (
                <p className="text-sm text-slate-600">
                  {get("signups").week} sign-ups from {visitTotal.week.visitors.toLocaleString("en-IN")} visitors in 7 days (
                  {Math.round((get("signups").week / visitTotal.week.visitors) * 1000) / 10}%).
                </p>
              )}
              <details className="card">
                <summary className="cursor-pointer text-sm font-medium text-slate-700">Visitors by day</summary>
                <table className="mt-3 w-full text-sm">
                  <thead className="text-left text-slate-500">
                    <tr>
                      <th className="py-1 font-medium">Day</th>
                      <th className="py-1 text-right font-medium">Visitors</th>
                      <th className="py-1 text-right font-medium">Pages</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...siteVisits.days].reverse().map((d) => (
                      <tr key={d.day}>
                        <td className="py-1">{new Date(`${d.day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</td>
                        <td className="py-1 text-right tabular-nums">{d.visitors}</td>
                        <td className="py-1 text-right tabular-nums">{d.pageviews}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
              {siteVisits.referrers.length > 0 && (
                <div className="card space-y-1">
                  <p className="text-sm font-medium text-slate-700">Where visitors came from, {siteVisits.days.length} days</p>
                  <ul className="text-sm">
                    {siteVisits.referrers.map((r) => (
                      <li key={r.host} className="flex justify-between gap-2">
                        <span className="break-all">{r.host}</span>
                        <span className="tabular-nums text-slate-600">{r.visitors}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-xs text-slate-500">From Vercel Web Analytics, updated every few minutes. Vercel&apos;s days run from 5:30 AM India time.</p>
            </>
          )}

          <div className="card space-y-2" data-testid="ad-stats">
            <p className="font-medium">Ads, last 30 days</p>
            {!adsReady ? (
              <p className="text-sm text-slate-600">Run the ad tracking SQL in Supabase to start counting visits and sign-ups from ads.</p>
            ) : ads.length === 0 ? (
              <p className="text-sm text-slate-600">No visits from tagged ad links yet. Links with utm_source=… are counted here.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="py-1 font-medium">Ad</th>
                    <th className="py-1 text-right font-medium">Visits</th>
                    <th className="py-1 text-right font-medium">Sign-ups</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ads.map((a) => (
                    <tr key={`${a.source}|${a.campaign}|${a.content}`}>
                      <td className="py-1 pr-2">
                        <span className="block break-all">{a.content ?? a.campaign ?? "(no ad name)"}</span>
                        <span className="block text-xs text-slate-500">
                          {[sourceLabel(a.source), a.content ? a.campaign : null].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td className="py-1 text-right tabular-nums">{a.visits}</td>
                      <td className="py-1 text-right tabular-nums">
                        {a.signups}
                        {a.visits > 0 && a.signups > 0 && <span className="block text-xs text-slate-500">{Math.round((a.signups / a.visits) * 100)}%</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {adsReady && (
              <p className="text-xs text-slate-500">
                {adSignupTotal} of {get("signups").month} sign-ups in 30 days came from an ad. A visit counts once per phone; a sign-up is credited to the first ad tapped
                in the 30 days before it. Cost per sign-up = what Ads Manager says you spent on an ad ÷ its sign-ups.
              </p>
            )}
          </div>
        </Section>

        <Section id="limits" title="Limits and costs">
          <p className="text-sm text-slate-600">
            Change a limit here and it applies straight away, with no redeploy. Until you do, the value in Vercel (or the built-in default) is used.
          </p>
          {limitNotice && (
            <p role="status" className={`card text-sm ${limitNotice.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
              {limitNoticeFor ? `${limitNoticeFor}: ` : ""}
              {limitNotice.text}
            </p>
          )}
          <LimitCard
            name="otp_daily"
            limit={limits.otp_daily}
            used={sms.count ?? 0}
            usedLabel="SMS login codes, last 24 hours"
            hint={`About ₹${Math.round((sms.count ?? 0) * 0.3)} at ₹0.30 a code.`}
          />
          <LimitCard name="flight_lookups_monthly" limit={limits.flight_lookups_monthly} used={flights.count ?? 0} usedLabel="Flight lookups this month" />
          <LimitCard
            name="flight_boards_monthly"
            limit={limits.flight_boards_monthly}
            used={boards.count ?? 0}
            usedLabel="Find my flight boards this month"
          />
          <LimitCard name="flight_lookups_per_rider_daily" limit={limits.flight_lookups_per_rider_daily} />
          <LimitCard
            name="id_checks_monthly"
            limit={limits.id_checks_monthly}
            used={idChecks.count ?? 0}
            usedLabel="DigiLocker ID checks started this month"
            hint={`${idVerified.count ?? 0} riders ID verified so far.`}
          />
          <LimitCard name="id_checks_per_rider_daily" limit={limits.id_checks_per_rider_daily} />
        </Section>

        <Section id="feedback" title={`Problems and ideas from riders${fresh.length ? ` (${fresh.length} new)` : ""}`}>
          {fresh.length === 0 && <p className="text-sm text-slate-500">Nothing new. Riders send these from Profile › Report a problem or idea.</p>}
          <ul className="space-y-3">{fresh.map(feedbackCard)}</ul>
          {done.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-slate-600">Recently done ({done.length})</summary>
              <ul className="mt-3 space-y-3">{done.map(feedbackCard)}</ul>
            </details>
          )}
        </Section>

        <Section id="errors" title="Errors, last 7 days">
          {groups.length === 0 ? (
            <p className="text-sm text-slate-500">No errors.</p>
          ) : (
            <ul className="space-y-3">
              {groups.map(([source, g]) => (
                <li key={source} className="card space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-medium">{SERVICES[source]?.name ?? source}</p>
                    <p className="text-sm text-slate-600">
                      {g.day} today · {g.week} this week
                    </p>
                  </div>
                  <p className="break-words font-mono text-xs text-slate-600">{g.latest.message}</p>
                  <p className="text-xs text-slate-500">Latest {when(g.latest.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
          <details>
            <summary className="cursor-pointer text-sm font-medium text-slate-600">Latest 20 errors</summary>
            <ul className="mt-3 space-y-2 text-xs">
              {errorRows.slice(0, 20).map((e, i) => (
                <li key={i} className="break-words">
                  <span className="text-slate-500">{when(e.created_at)}</span> <span className="font-medium">{e.source}</span>{" "}
                  <span className="font-mono text-slate-700">{e.message}</span>
                </li>
              ))}
            </ul>
          </details>
          <p className="text-sm text-slate-500">
            Full details are in Vercel › your project › Logs. Errors here are kept for 30 days.
          </p>
        </Section>

        <Section id="safety" title="Safety reports">
          <p className="text-sm text-slate-600">
            {openReports.length} to review. {reportCount.count ?? 0} in the last 7 days. Reply to the person who reported within a day, and
            call 112 or the police for anything criminal.
          </p>
          {[...byRider.entries()].map(([riderId, list]) => {
            const who = list[0].reported;
            return (
              <div key={riderId} className="card space-y-3" data-testid="report-group">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-medium">
                    About {who?.full_name || "a deleted account"}{" "}
                    <span className="text-sm font-normal text-slate-500">· {age(who?.created_at)}</span>
                  </p>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${who?.paused ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-700"}`}>
                    {who?.paused ? "Paused" : "Active"}
                  </span>
                </div>
                <ul className="space-y-3 text-sm">
                  {list.map((r) => {
                    const chat = r.request_id ? (chats.get(r.request_id) ?? []) : [];
                    return (
                      <li key={r.id} className="space-y-1 border-t border-slate-100 pt-2">
                        <p className="whitespace-pre-wrap break-words">{r.reason}</p>
                        <p className="text-slate-500">
                          From {r.reporter?.full_name?.split(" ")[0] ?? "a deleted account"} ({age(r.reporter?.created_at)}) · {when(r.created_at)}
                        </p>
                        {chat.length > 0 && (
                          <details>
                            <summary className="cursor-pointer text-sky-700">Their chat ({chat.length} messages)</summary>
                            <ul className="mt-2 space-y-1 rounded-lg bg-slate-50 p-2">
                              {chat.map((m, i) => (
                                <li key={i}>
                                  <span className="font-medium">{m.sender_id === r.reported_id ? (who?.full_name?.split(" ")[0] ?? "Them") : (r.reporter?.full_name?.split(" ")[0] ?? "Reporter")}:</span>{" "}
                                  {m.kind === "plan" ? "(ride plan)" : m.body}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <form action={reviewReports} className="flex gap-2">
                  <input type="hidden" name="rider" value={riderId} />
                  <button name="decision" value="pause" className="btn flex-1 bg-red-700 text-sm text-white hover:bg-red-800">
                    {who?.paused ? "Keep paused" : "Pause account"}
                  </button>
                  <button name="decision" value="restore" className="btn-secondary flex-1 text-sm">
                    {who?.paused ? "Restore account" : "No action needed"}
                  </button>
                </form>
              </div>
            );
          })}
          {reviewedPaused.length > 0 && (
            <details className="card text-sm">
              <summary className="cursor-pointer font-medium">Paused accounts ({reviewedPaused.length})</summary>
              <ul className="mt-2 divide-y divide-slate-100">
                {reviewedPaused.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                    <span>{p.full_name || "No name"}</span>
                    <form action={reviewReports}>
                      <input type="hidden" name="rider" value={p.id} />
                      <button name="decision" value="restore" className="text-sm font-medium text-sky-700">
                        Restore
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Section>

        <Section id="ratings" title="Ride ratings, last 30 days">
          {ratingError ? (
            <p className="text-sm text-slate-500">Run the 2026-12-10 ride ratings SQL in Supabase to start collecting ratings.</p>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  { n: ratingRows.filter((r) => r.shared === "yes").length, label: "shared" },
                  { n: ratingRows.filter((r) => r.thumbs_up === true).length, label: "👍" },
                  { n: ratingRows.filter((r) => r.thumbs_up === false).length, label: "👎" },
                  { n: noShows.length, label: "no-shows" },
                ].map((c) => (
                  <div key={c.label} className="card px-2 py-3">
                    <p className="text-xl font-semibold tabular-nums">{c.n}</p>
                    <p className="text-xs text-slate-600">{c.label}</p>
                  </div>
                ))}
              </div>
              <p className="text-sm text-slate-500">
                {ratingRows.filter((r) => r.shared === "no").length} said they didn&apos;t ride together. Notes are private: riders never see them.
              </p>
              {noShows.length > 0 && (
                <div className="card space-y-2 text-sm" data-testid="no-shows">
                  <p className="font-medium">Didn&apos;t show up</p>
                  <ul className="divide-y divide-slate-100">
                    {noShows.map((r) => (
                      <li key={r.id} className="space-y-0.5 py-2">
                        <p>
                          <span className="font-medium">{r.rated?.full_name || "Deleted account"}</span> didn&apos;t show up for {firstName(r.rater)}
                          {(noShowCount.get(r.rated_id) ?? 0) > 1 && (
                            <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                              {noShowCount.get(r.rated_id)} times
                            </span>
                          )}
                        </p>
                        {r.comment && <p className="whitespace-pre-wrap break-words text-slate-700">&ldquo;{r.comment}&rdquo;</p>}
                        <p className="text-xs text-slate-500">Ride {when(r.ride_at)}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {toRead.length > 0 && (
                <div className="card space-y-2 text-sm" data-testid="rating-notes">
                  <p className="font-medium">Thumbs down and notes</p>
                  <ul className="divide-y divide-slate-100">
                    {toRead.map((r) => (
                      <li key={r.id} className="space-y-0.5 py-2">
                        <p>
                          {r.shared === "no" ? "Didn't ride: " : r.thumbs_up ? "👍 " : "👎 "}
                          <span className="font-medium">{r.rated?.full_name || "Deleted account"}</span>, from {firstName(r.rater)}
                          {r.tags.length > 0 && <span className="text-slate-500"> · {r.tags.join(", ")}</span>}
                        </p>
                        {r.comment && <p className="whitespace-pre-wrap break-words text-slate-700">&ldquo;{r.comment}&rdquo;</p>}
                        <p className="text-xs text-slate-500">Ride {when(r.ride_at)}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </Section>

        <Section id="jobs" title="Background jobs">
          {jobRows.length === 0 ? (
            <p className="text-sm text-slate-500">No scheduled jobs found. They run from Supabase (pg_cron).</p>
          ) : (
            <ul className="card divide-y divide-slate-100 p-0 text-sm">
              {jobRows.map((j) => (
                <li key={j.job} className="space-y-0.5 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${j.last_status === "failed" ? "bg-red-600" : j.last_status ? "bg-emerald-600" : "bg-slate-300"}`} aria-hidden />
                    <span className="font-medium">{j.job}</span>
                  </div>
                  <p className="text-slate-600">
                    Last ran {when(j.last_run)}
                    {j.last_status ? `, ${j.last_status}` : ""}
                  </p>
                  {j.last_status === "failed" && j.last_message && <p className="break-words font-mono text-xs text-red-700">{j.last_message}</p>}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="login-codes" title="Login codes">
          <p className="text-sm text-slate-600">
            Which SMS service sends login codes. Switching takes effect on the next code, with no redeploy. Codes already sent still work.
            The same limits and bot check apply to both.
          </p>
          {otpNotice && OTP_NOTICES[otpNotice] && (
            <p role="status" className={`card text-sm ${OTP_NOTICES[otpNotice].ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
              {OTP_NOTICES[otpNotice].text}
            </p>
          )}
          <ul className="card divide-y divide-slate-100 p-0 text-sm">
            {(Object.keys(OTP_PROVIDERS) as OtpProvider[]).map((p) => {
              const inUse = p === otpProvider;
              const ready = isProviderConfigured(p, process.env);
              const sentToday = p === "twofactor" ? (twoFactorToday.count ?? 0) : Math.max(0, (sms.count ?? 0) - (twoFactorToday.count ?? 0));
              return (
                <li key={p} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-medium">
                      {OTP_PROVIDERS[p].name}
                      {inUse && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">In use</span>}
                    </p>
                    <p className="text-slate-600">
                      {ready ? `${sentToday} code${sentToday === 1 ? "" : "s"} in the last 24 hours` : `Add ${OTP_PROVIDERS[p].settings.join(" and ")} in Vercel, then redeploy`}
                    </p>
                  </div>
                  {!inUse && (
                    <form action={setOtpProvider}>
                      <input type="hidden" name="provider" value={p} />
                      <button className="btn-secondary px-3 py-1.5 text-sm disabled:opacity-50" disabled={!ready} aria-label={`Use ${OTP_PROVIDERS[p].name}`}>
                        Use this
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>

        <Section id="settings" title="Settings check">
          <p className="text-sm text-slate-600">
            Your Vercel environment variables. Values are never shown. After changing one in Vercel, redeploy for it to take effect.
          </p>
          <ul className="card divide-y divide-slate-100 p-0 text-sm">
            {config.map((c) => (
              <li key={c.setting} className="flex gap-3 px-4 py-3">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dot[c.status]}`} aria-label={c.status} />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium">
                    {c.area}: <span className="break-words font-mono text-xs">{c.setting}</span>
                  </p>
                  <p className="text-slate-600">{c.note}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <p className="text-center text-sm text-slate-500">
          <Link href="/feedback?kind=other&from=/admin" className="underline">
            Test the feedback form
          </Link>
        </p>
      </main>
    </>
  );
}
