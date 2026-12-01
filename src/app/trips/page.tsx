import Link from "next/link";
import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { InstallPrompt } from "@/components/InstallPrompt";
import { LocalTime } from "@/components/LocalTime";
import { NotificationsPrompt } from "@/components/Notifications";
import { TripStatus, type TripStatusKind } from "@/components/TripStatus";
import { isProfileComplete, PROFILE_FIELDS } from "@/lib/profile";
import { requireUser } from "@/lib/supabase/server";
import type { Trip } from "@/lib/types";

/** Trips whose ride was more than 6 hours ago drop off the list. */
function listCutoff() {
  return new Date(Date.now() - 6 * 3_600_000).toISOString();
}

type RequestRow = { from_trip_id: string; to_trip_id: string; from_user_id: string; status: string; expires_at: string };

/** Where each trip stands: confirmed, chatting, a request waiting, matches to ask, or still searching. */
function tripStatus(t: Trip, matchCount: number, requests: RequestRow[], userId: string): { kind: TripStatusKind; label: string } {
  if (t.status === "matched") return { kind: "confirmed", label: "Ride confirmed" };
  const mine = requests.filter((r) => r.from_trip_id === t.id || r.to_trip_id === t.id);
  if (mine.some((r) => r.status === "accepted")) return { kind: "chatting", label: "Chat open" };
  const live = (r: RequestRow) => r.status === "pending" && new Date(r.expires_at).getTime() > Date.now();
  if (mine.some((r) => live(r) && r.from_user_id !== userId)) return { kind: "request", label: "Someone wants to share" };
  if (mine.some((r) => live(r) && r.from_user_id === userId)) return { kind: "request", label: "Waiting for reply" };
  if (matchCount > 0) return { kind: "matches", label: `${matchCount} ${matchCount === 1 ? "match" : "matches"} available` };
  return { kind: "searching", label: "Searching" };
}

export default async function TripsPage() {
  const { supabase, user } = await requireUser();
  // Both queries go out together rather than one after the other.
  const [{ data: profile }, { data }] = await Promise.all([
    supabase.from("profiles").select(PROFILE_FIELDS).eq("id", user.id).single(),
    supabase
      .from("trips")
      .select("id, direction, flight_number, airport_iata, airport_name, terminal, flight_time, ride_time, area, status")
      .neq("status", "cancelled")
      .gte("ride_time", listCutoff())
      .order("ride_time"),
  ]);
  if (!isProfileComplete(profile)) redirect("/profile?next=/trips");
  const trips = (data ?? []) as Trip[];
  const openIds = trips.filter((t) => t.status === "open").map((t) => t.id);
  // Match counts and requests for the open trips, all at once.
  const [matchCounts, { data: requestRows }] = await Promise.all([
    Promise.all(openIds.map(async (id) => [id, (await supabase.rpc("find_matches", { p_trip_id: id })).data?.length ?? 0] as const)),
    trips.length
      ? supabase
          .from("match_requests")
          .select("from_trip_id, to_trip_id, from_user_id, status, expires_at")
          .or(trips.map((t) => `from_trip_id.eq.${t.id},to_trip_id.eq.${t.id}`).join(","))
      : Promise.resolve({ data: [] }),
  ]);
  const counts = new Map(matchCounts);
  const requests = (requestRows ?? []) as RequestRow[];

  return (
    <>
      <Header title="Your trips" />
      <main className="flex-1 space-y-4 px-4 py-6">
        <InstallPrompt />
        <NotificationsPrompt />
        {trips.length === 0 && (
          <div className="card text-center">
            <p className="font-semibold">No upcoming trips</p>
            <p className="mt-1 text-sm text-slate-600">Add your flight to find someone to share the cab with.</p>
          </div>
        )}
        {trips.map((t) => (
          <Link key={t.id} href={`/trips/${t.id}`} className="card block hover:border-sky-300">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold">
                {t.direction === "to_airport" ? `${t.area} → ${t.airport_iata}` : `${t.airport_iata} → ${t.area}`}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {t.flight_number} · {t.direction === "to_airport" ? "leave" : "pickup"} <LocalTime iso={t.ride_time} />
            </p>
            <div className="mt-2">
              <TripStatus {...tripStatus(t, counts.get(t.id) ?? 0, requests, user.id)} />
            </div>
          </Link>
        ))}
        <Link href="/trips/new" className="btn-primary w-full">
          Add a trip
        </Link>
      </main>
    </>
  );
}
