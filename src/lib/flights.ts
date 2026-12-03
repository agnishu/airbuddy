import "server-only";
import { supabaseSecretKey } from "@/lib/supabase/env";
import { createServiceClient } from "@/lib/supabase/server";
import { normalizeFlightNumber } from "@/lib/rideTime";
import { parseFlights, type Flight } from "@/lib/flightParse";
import { externalUrl } from "@/lib/externalUrl";
import { logError } from "@/lib/errorLog";
import { flightKey, isFresh, riderCacheMinutes } from "@/lib/flightCache";

export type { Flight };

// Each lookup costs 2 AeroDataBox units (the free Basic plan has 400 a month).
// Shared (cached) lookups don't count. Override with the env vars below.
const DEFAULT_PER_USER_PER_DAY = 15;
const DEFAULT_PER_MONTH = 180;

async function fetchFromApi(number: string, date: string) {
  const key = process.env.RAPIDAPI_KEY;
  if (!key) throw new FlightLookupError("Flight lookup isn't set up yet. Enter the details by hand.");
  const res = await fetch(
    externalUrl(
      `https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(number)}/${date}?withAircraftImage=false&withLocation=false`,
    ),
    {
      headers: { "X-RapidAPI-Key": key, "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com" },
      cache: "no-store",
    },
  );
  if (res.status === 204 || res.status === 404) return [];
  if (!res.ok) {
    // 401/403: wrong key or not subscribed. 429: plan quota or rate limit used up.
    await logError(`[flights] AeroDataBox returned HTTP ${res.status} for ${number} on ${date}`);
    if (res.status === 429) throw new FlightLookupError("Flight lookup is busy right now. Enter the details by hand.");
    throw new FlightLookupError("Couldn't reach the flight service. Try again or enter the details by hand.");
  }
  return res.json();
}

export class FlightLookupError extends Error {}
/** The monthly share of lookups set aside for this kind of lookup is used up. */
export class FlightBudgetError extends FlightLookupError {}

function startOfMonthUtc() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

/** Keeps one rider, or a busy month, from using up the flight API plan. */
async function checkLimits(db: ReturnType<typeof createServiceClient>, userId: string | null, monthShare = 1) {
  const perUser = Number(process.env.FLIGHT_LOOKUPS_PER_USER_PER_DAY) || DEFAULT_PER_USER_PER_DAY;
  const perMonth = Math.floor((Number(process.env.FLIGHT_LOOKUPS_PER_MONTH) || DEFAULT_PER_MONTH) * monthShare);
  const [{ count: mine }, { count: month }] = await Promise.all([
    userId
      ? db
          .from("flight_lookups")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .gte("created_at", new Date(Date.now() - 24 * 3_600_000).toISOString())
      : Promise.resolve({ count: 0 }),
    db.from("flight_lookups").select("id", { count: "exact", head: true }).gte("created_at", startOfMonthUtc()),
  ]);
  if ((month ?? 0) >= perMonth) {
    if (monthShare < 1) throw new FlightBudgetError("Flight re-checks have used their share of this month's lookups.");
    await logError(`[flights] Monthly limit of ${perMonth} lookups reached. Raise FLIGHT_LOOKUPS_PER_MONTH after upgrading the plan.`);
    throw new FlightLookupError("Flight lookup is busy right now. Enter the details by hand.");
  }
  if ((mine ?? 0) >= perUser) {
    throw new FlightLookupError("You've looked up a lot of flights today. Enter the details by hand.");
  }
}

type LookupOptions = {
  /** Use a shared lookup only when it is at most this old (default: by how far off the flight is). */
  maxCacheMinutes?: number;
  /** Share of the monthly limit this lookup may use, so re-checks leave room for new trips. */
  monthShare?: number;
  /** When a fresh lookup isn't possible, settle for an older one (riders yes, delay re-checks no). */
  allowStale?: boolean;
};

const WAIT_STEP_MS = 400;
const WAIT_STEPS = 10;

type Db = ReturnType<typeof createServiceClient>;
type Cached = { payload: unknown; fetched_at: string };

async function readCache(db: Db, key: string, date: string): Promise<Cached | null> {
  const { data } = await db
    .from("flight_cache")
    .select("payload, fetched_at")
    .eq("flight_number", key)
    .eq("flight_date", date)
    .maybeSingle();
  return data;
}

/**
 * Only one request fetches a given flight and date at a time. Returns false when another
 * request is already fetching it. Before the 2026-12-03 SQL is run this always says yes.
 */
async function claimFetch(db: Db, key: string, date: string) {
  const { data, error } = await db.rpc("claim_flight_fetch", { p_number: key, p_date: date });
  return error ? true : data !== false;
}

async function releaseFetch(db: Db, key: string, date: string) {
  await db.from("flight_fetch_claims").delete().eq("flight_number", key).eq("flight_date", date);
}

/**
 * Looks up a flight by number and local departure date. One lookup is shared by every rider
 * on the same flight and date, and by the delay re-check, until it gets too old.
 * Pass the rider's id so lookups that reach the paid API count towards their daily limit.
 */
export async function lookupFlight(
  rawNumber: string,
  date: string,
  userId: string | null = null,
  { maxCacheMinutes, monthShare = 1, allowStale = true }: LookupOptions = {},
): Promise<Flight[]> {
  const number = normalizeFlightNumber(rawNumber);
  if (!/^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(number) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new FlightLookupError("Enter a flight number like 6E123 and a date.");
  }
  const key = flightKey(number);
  const maxAge = maxCacheMinutes ?? riderCacheMinutes(date);

  const db = supabaseSecretKey() ? createServiceClient() : null;
  if (!db) {
    if (!process.env.RAPIDAPI_KEY) throw new FlightLookupError("Flight lookup isn't set up yet. Enter the details by hand.");
    return parseFlights(await fetchFromApi(key, date));
  }

  let cached = await readCache(db, key, date);
  if (cached && isFresh(cached.fetched_at, maxAge)) return parseFlights(cached.payload);
  const stale = () => {
    if (allowStale && cached) return parseFlights(cached.payload);
    return null;
  };

  if (!process.env.RAPIDAPI_KEY) {
    const old = stale();
    if (old) return old;
    throw new FlightLookupError("Flight lookup isn't set up yet. Enter the details by hand.");
  }

  // Someone else on this flight is fetching it right now: wait for their result instead of paying twice.
  if (!(await claimFetch(db, key, date))) {
    for (let i = 0; i < WAIT_STEPS; i++) {
      await new Promise((r) => setTimeout(r, WAIT_STEP_MS));
      const latest = await readCache(db, key, date);
      if (latest && isFresh(latest.fetched_at, maxAge)) return parseFlights(latest.payload);
      if (latest) cached = latest;
    }
    const old = stale();
    if (old) return old;
    // The other request seems stuck. Fetch it ourselves.
  }

  try {
    try {
      await checkLimits(db, userId, monthShare);
    } catch (e) {
      // Out of lookups for now: an older shared lookup still beats typing it in by hand.
      const old = stale();
      if (old && e instanceof FlightLookupError) return old;
      throw e;
    }
    await db.from("flight_lookups").insert({ user_id: userId, flight_number: key, flight_date: date });
    const payload = await fetchFromApi(key, date);
    await db
      .from("flight_cache")
      .upsert({ flight_number: key, flight_date: date, payload, fetched_at: new Date().toISOString() });
    return parseFlights(payload);
  } finally {
    await releaseFetch(db, key, date);
  }
}
