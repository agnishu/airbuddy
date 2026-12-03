import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Header } from "@/components/Header";
import { isAdminLogin } from "@/lib/admin";
import { attentionItems, SERVICES, sumStats, type ErrorRow, type JobRow, type StatRow } from "@/lib/adminSummary";
import { checkConfig, type CheckStatus } from "@/lib/configCheck";
import { deviceSummary } from "@/lib/feedback";
import { createServiceClient, requireUser } from "@/lib/supabase/server";
import { setFeedbackStatus } from "./actions";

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
type ReportRow = { reason: string; created_at: string };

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

function Meter({ label, used, limit, hint }: { label: string; used: number; limit: number; hint: string }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const color = pct >= 100 ? "bg-red-600" : pct >= 80 ? "bg-amber-500" : "bg-sky-700";
  return (
    <div className="card space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-medium">{label}</p>
        <p className="text-sm text-slate-600">
          {used.toLocaleString("en-IN")} of {limit.toLocaleString("en-IN")}
        </p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="meter" aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit} aria-label={label}>
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-sm text-slate-500">{hint}</p>
    </div>
  );
}

export default async function AdminPage() {
  const { user } = await requireUser();
  // Anyone else gets an ordinary "page not found", so the page's existence isn't advertised.
  if (!isAdminLogin(user, process.env.ADMIN_LOGINS)) notFound();

  const db = createServiceClient();
  const now = new Date();
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const nowIso = now.toISOString();

  const [stats, riders, paused, openTrips, confirmedTrips, sms, flights, feedbackNew, feedbackDone, errors, reports, reportCount, jobs] = await Promise.all([
    db.from("daily_stats").select("day, metric, count").gte("day", new Date(now.getTime() - 31 * 86_400_000).toISOString().slice(0, 10)),
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("profiles").select("id", { count: "exact", head: true }).eq("paused", true),
    db.from("trips").select("id", { count: "exact", head: true }).eq("status", "open").gte("ride_time", nowIso),
    db.from("trips").select("id", { count: "exact", head: true }).eq("status", "matched").gte("ride_time", nowIso),
    db.from("phone_verifications").select("id", { count: "exact", head: true }).gte("created_at", ago(24)),
    db.from("flight_lookups").select("id", { count: "exact", head: true }).gte("created_at", startOfMonthUtc()),
    db.from("feedback").select("id, kind, message, page, device, status, created_at, profiles(full_name)").eq("status", "new").order("created_at", { ascending: false }).limit(50),
    db.from("feedback").select("id, kind, message, page, device, status, created_at, profiles(full_name)").eq("status", "done").order("created_at", { ascending: false }).limit(10),
    db.from("app_errors").select("source, message, created_at").gte("created_at", ago(24 * 7)).order("created_at", { ascending: false }).limit(500),
    db.from("reports").select("reason, created_at").gte("created_at", ago(24 * 30)).order("created_at", { ascending: false }).limit(5),
    db.from("reports").select("id", { count: "exact", head: true }).gte("created_at", ago(24 * 7)),
    db.rpc("admin_job_status"),
  ]);

  const { get } = sumStats((stats.data ?? []) as StatRow[], now);
  const config = checkConfig(process.env);
  const errorRows = (errors.data ?? []) as ErrorRow[];
  const jobRows = (jobs.data ?? []) as (JobRow & { schedule: string; last_message: string | null })[];
  const fresh = (feedbackNew.data ?? []) as unknown as FeedbackRow[];
  const done = (feedbackDone.data ?? []) as unknown as FeedbackRow[];
  const smsLimit = Number(process.env.OTP_DAILY_LIMIT) || 500;
  const flightLimit = Number(process.env.FLIGHT_LOOKUPS_PER_MONTH) || 180;

  const attention = attentionItems({
    config,
    errors: errorRows,
    newProblems: fresh.filter((f) => f.kind === "problem").length,
    newIdeas: fresh.filter((f) => f.kind !== "problem").length,
    safetyReports7d: reportCount.count ?? 0,
    smsToday: sms.count ?? 0,
    smsLimit,
    flightsMonth: flights.count ?? 0,
    flightLimit,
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

        <Section id="limits" title="Limits and costs">
          <Meter
            label="SMS login codes, last 24 hours"
            used={sms.count ?? 0}
            limit={smsLimit}
            hint={`About ₹${Math.round((sms.count ?? 0) * 0.3)} at ₹0.30 a code. Change the cap with OTP_DAILY_LIMIT.`}
          />
          <Meter
            label="Flight lookups this month"
            used={flights.count ?? 0}
            limit={flightLimit}
            hint="Only lookups that reach AeroDataBox count; repeats come from the cache. Change with FLIGHT_LOOKUPS_PER_MONTH."
          />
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
            {reportCount.count ?? 0} in the last 7 days. {paused.count ?? 0} account{paused.count === 1 ? " is" : "s are"} paused after two reports.
          </p>
          {((reports.data ?? []) as ReportRow[]).length > 0 && (
            <ul className="card space-y-2 text-sm">
              {((reports.data ?? []) as ReportRow[]).map((r, i) => (
                <li key={i}>
                  <span className="text-slate-500">{when(r.created_at)}</span> {r.reason}
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-slate-500">To review a report, open Supabase › Table Editor › reports.</p>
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
