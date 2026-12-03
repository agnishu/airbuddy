import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { FlightBudgetError, FlightLookupError, lookupFlight } from "@/lib/flights";
import { flightKey } from "@/lib/flightCache";
import { checkResult, dueStage, type RecheckTrip } from "@/lib/flightRecheck";
import { deliverPending } from "@/lib/push";
import { supabaseSecretKey } from "@/lib/supabase/env";
import { createServiceClient } from "@/lib/supabase/server";
import { logError } from "@/lib/errorLog";

// Supabase pg_cron calls this every 15 minutes (see the flight_check_schedule migration).
// Re-checks flights on upcoming trips and moves pickups or alerts riders when a flight changes.

export const maxDuration = 60;

// Re-checks may use up to this share of FLIGHT_LOOKUPS_PER_MONTH; the rest is kept for new trips.
const RECHECK_MONTH_SHARE = 0.8;
// A cached lookup newer than this is fresh enough for a re-check.
const FRESH_MINUTES = 30;
const MAX_FLIGHTS_PER_RUN = 40;

type Trip = RecheckTrip & { id: string; flight_number: string; flight_date: string };

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function run(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!supabaseSecretKey()) return NextResponse.json({ error: "Supabase secret key missing." }, { status: 500 });

  const db = createServiceClient();
  const now = new Date();
  // Landing within 3 hours means a ride within ~4.5 hours; leave-by within 6 hours covers departures.
  const { data, error } = await db
    .from("trips")
    .select("id, direction, airport_iata, flight_number, flight_date, flight_time, ride_time, flight_checks")
    .eq("flight_source", "lookup")
    .in("status", ["open", "matched"])
    .lte("ride_time", new Date(now.getTime() + 6 * 3_600_000).toISOString())
    .gte("ride_time", new Date(now.getTime() - 3_600_000).toISOString())
    .order("ride_time");
  if (error) {
    await logError("[flight-check] couldn't load trips:", error.message);
    return NextResponse.json({ error: "Couldn't load trips." }, { status: 500 });
  }

  // One lookup serves every trip on the same flight and date, and riders' own lookups
  // from the last FRESH_MINUTES are reused rather than fetched again.
  const groups = new Map<string, { trip: Trip; stage: number }[]>();
  for (const trip of (data ?? []) as Trip[]) {
    const stage = dueStage(trip, now);
    if (!stage) continue;
    const key = `${flightKey(trip.flight_number)}|${trip.flight_date}`;
    groups.set(key, [...(groups.get(key) ?? []), { trip, stage }]);
  }

  const counts = { flights: 0, trips: 0, moved: 0, delayed: 0, cancelled: 0, skipped: 0 };
  for (const [key, due] of [...groups].slice(0, MAX_FLIGHTS_PER_RUN)) {
    const [number, date] = key.split("|");
    let flights;
    try {
      flights = await lookupFlight(number, date, null, {
        maxCacheMinutes: FRESH_MINUTES,
        monthShare: RECHECK_MONTH_SHARE,
        allowStale: false,
      });
    } catch (e) {
      if (!(e instanceof FlightLookupError)) throw e;
      // These trips stay due, so the next run tries again.
      await logError(`[flight-check] ${number} on ${date}: ${e.message}`);
      counts.skipped++;
      if (e instanceof FlightBudgetError) break;
      continue;
    }
    counts.flights++;
    for (const { trip, stage } of due) {
      const result = checkResult(flights, trip);
      const { data: outcome, error: applyError } = await db.rpc("apply_flight_check", {
        p_trip: trip.id,
        p_stage: stage,
        p_status: result.status,
        p_flight_time: result.flightTime,
      });
      if (applyError) {
        await logError(`[flight-check] apply failed for trip ${trip.id}:`, applyError.message);
        continue;
      }
      counts.trips++;
      const kind = String(outcome);
      if (kind === "moved" || kind === "delayed" || kind === "cancelled") counts[kind]++;
    }
  }

  if (counts.moved || counts.delayed || counts.cancelled) await deliverPending();
  return NextResponse.json(counts);
}

export const GET = run;
export const POST = run;
