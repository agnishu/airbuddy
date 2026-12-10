import Link from "next/link";
import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { InstallPrompt } from "@/components/InstallPrompt";
import { BigTime } from "@/components/BigTime";
import { NotificationsPrompt } from "@/components/Notifications";
import { TripStatus, type TripStatusKind } from "@/components/TripStatus";
import { isProfileComplete, PROFILE_FIELDS } from "@/lib/profile";
import { requireUser } from "@/lib/supabase/server";
import type { Trip } from "@/lib/types";
import { flightBadge, partnersToMention, type FlightChanges } from "@/lib/flightChanges";
import { FlightBadgeTag } from "@/components/FlightChange";
import { RateRideCard } from "@/components/Ratings";
import { dueForCard, type RideToRate } from "@/lib/ratings";

const RATED: Record<string, string> = {
  shared: "Thanks for rating. It counts once the other rider rates too, or after 7 days.",
  not_shared: "Thanks for letting us know.",
  no_show: "Thanks for telling us. We keep an eye on riders who don't show up.",
};

/** Trips whose ride was more than 6 hours ago drop off the list. */
function listCutoff() {
  return new Date(Date.now() - 6 * 3_600_000).toISOString();
}

type RequestRow = { from_trip_id: string; to_trip_id: string; from_user_id: string; status: string; expires_at: string };

/** Where each trip stands: confirmed, chatting, a request waiting, matches to ask, or still searching. */
function tripStatus(t: Trip, matchCount: number, requests: RequestRow[], userId: string): { kind: TripStatusKind; label: string; action: string } {
  if (t.status === "matched") return { kind: "confirmed", label: "Ride confirmed", action: "View plan" };
  const mine = requests.filter((r) => r.from_trip_id === t.id || r.to_trip_id === t.id);
  if (mine.some((r) => r.status === "accepted")) return { kind: "chatting", label: "Chat open", action: "Open chat" };
  const live = (r: RequestRow) => r.status === "pending" && new Date(r.expires_at).getTime() > Date.now();
  if (mine.some((r) => live(r) && r.from_user_id !== userId)) return { kind: "request", label: "Someone wants to share", action: "Reply" };
  if (mine.some((r) => live(r) && r.from_user_id === userId)) return { kind: "request", label: "Waiting for reply", action: "View trip" };
  if (matchCount > 0) return { kind: "matches", label: `${matchCount} ${matchCount === 1 ? "match" : "matches"} available`, action: matchCount === 1 ? "View match" : "View matches" };
  return { kind: "searching", label: "Searching", action: "View trip" };
}

export default async function TripsPage({ searchParams }: PageProps<"/trips">) {
  const { rated } = await searchParams;
  const { supabase, user } = await requireUser();
  // These queries go out together rather than one after the other.
  const [{ data: profile }, { data }, { data: rateRows }] = await Promise.all([
    supabase.from("profiles").select(PROFILE_FIELDS).eq("id", user.id).single(),
    supabase
      .from("trips")
      .select("id, direction, flight_number, airport_iata, airport_name, terminal, flight_time, ride_time, area, status")
      .neq("status", "cancelled")
      .gte("ride_time", listCutoff())
      .order("ride_time"),
    // Missing until the 2026-12-10 ratings SQL is run; then no rating cards show.
    supabase.rpc("rides_to_rate"),
  ]);
  const toRate = dueForCard((rateRows ?? []) as RideToRate[]).slice(0, 3);
  const ratedNotice = typeof rated === "string" ? RATED[rated] : undefined;
  if (!isProfileComplete(profile)) redirect("/profile?next=/trips");
  const trips = (data ?? []) as Trip[];
  const openIds = trips.filter((t) => t.status === "open").map((t) => t.id);
  // Match counts and requests for the open trips, all at once.
  const [matchCounts, { data: requestRows }, flightRows] = await Promise.all([
    Promise.all(openIds.map(async (id) => [id, (await supabase.rpc("find_matches", { p_trip_id: id })).data?.length ?? 0] as const)),
    trips.length
      ? supabase
          .from("match_requests")
          .select("from_trip_id, to_trip_id, from_user_id, status, expires_at")
          .or(trips.map((t) => `from_trip_id.eq.${t.id},to_trip_id.eq.${t.id}`).join(","))
      : Promise.resolve({ data: [] }),
    // Flight changes for each trip and its buddies; empty until the 2026-12-07 flight changes SQL is run.
    Promise.all(trips.map(async (t) => [t.id, (await supabase.rpc("flight_changes", { p_trip: t.id })).data as FlightChanges | null] as const)),
  ]);
  const counts = new Map(matchCounts);
  const flightChanges = new Map(flightRows);
  const requests = (requestRows ?? []) as RequestRow[];

  return (
    <>
      <Header
        title="Your trips"
        right={
          trips.length > 0 ? (
            <Link href="/trips/new" className="rounded-full bg-sky-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-sky-800">
              + Add trip
            </Link>
          ) : undefined
        }
      />
      <main className="flex-1 space-y-4 px-4 py-6">
        <InstallPrompt />
        {ratedNotice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ratedNotice}</p>}
        {toRate.map((r) => (
          <RateRideCard key={r.request_id} ride={r} />
        ))}
        <NotificationsPrompt />
        {trips.length === 0 && (
          <div className="card space-y-4">
            <div>
              <p className="text-lg font-semibold">Where are you flying next?</p>
              <p className="mt-1 text-sm text-slate-600">
                Add your flight and we&apos;ll show travellers within 5 km leaving within an hour of you. It takes about a minute.
              </p>
            </div>
            <ol className="space-y-2 text-sm text-slate-700">
              <li>1. Enter your flight number. We fill in the times.</li>
              <li>2. Add your pickup address. Others only see your area.</li>
              <li>3. Ask a match to share, chat, and split the cab.</li>
            </ol>
          </div>
        )}
        {trips.map((t) => {
          const status = tripStatus(t, counts.get(t.id) ?? 0, requests, user.id);
          const changes = flightChanges.get(t.id) ?? null;
          const badge = changes ? flightBadge(changes) : null;
          const buddyNote = partnersToMention(changes)[0];
          return (
            <Link
              key={t.id}
              href={`/trips/${t.id}`}
              className="card group block shadow-sm transition hover:border-sky-300 hover:shadow-md active:scale-[0.99] active:bg-slate-50"
            >
              <div className="flex items-center gap-3">
                <BigTime
                  iso={t.ride_time}
                  label={t.direction === "to_airport" ? "Leave home" : "Pickup"}
                  size="sm"
                  className="w-32 shrink-0 border-r border-slate-100 pr-3"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {t.direction === "to_airport" ? `${t.area} → ${t.airport_iata}` : `${t.airport_iata} → ${t.area}`}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                    {t.flight_number}
                    <FlightBadgeTag badge={badge} />
                  </p>
                  {changes?.suggested_ride_time && <p className="mt-1 text-xs font-semibold text-amber-800">New leave time suggested</p>}
                  {buddyNote && (
                    <p className="mt-1 text-xs font-semibold text-amber-800">
                      {buddyNote.cancelled ? `${buddyNote.first_name}'s flight looks cancelled` : `${buddyNote.first_name}'s flight changed`}
                    </p>
                  )}
                </div>
                <span
                  aria-hidden
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-700 transition group-hover:bg-sky-100 group-hover:translate-x-0.5"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <TripStatus kind={status.kind} label={status.label} />
                <span className="shrink-0 text-sm font-semibold text-sky-700">{status.action}</span>
              </div>
            </Link>
          );
        })}
        <Link href="/trips/new" className="btn-primary w-full">
          {trips.length === 0 ? "Add your flight" : "Add another trip"}
        </Link>
        <p className="pt-2 text-center text-sm text-slate-500">
          Something not working, or an idea?{" "}
          <Link href="/feedback?from=/trips" className="font-medium text-sky-700 underline">
            Tell us
          </Link>
        </p>
      </main>
    </>
  );
}
