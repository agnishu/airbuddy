import "server-only";
import { supabaseSecretKey } from "@/lib/supabase/env";
import { createServiceClient } from "@/lib/supabase/server";
import { normalizeFlightNumber } from "@/lib/rideTime";
import { parseFlights, type Flight } from "@/lib/flightParse";
import { externalUrl } from "@/lib/externalUrl";
import { logError } from "@/lib/errorLog";
import { getLimit } from "@/lib/limitSettings";
import { flightKey, isFresh, riderCacheMinutes } from "@/lib/flightCache";
import { boardCacheMinutes, boardKey, boardLegs, halfWindow, parseBoard, type BoardFlight, type Half, type RawLeg } from "@/lib/flightBoard";
import airportRows from "@/lib/airports.json";
import type { AirportRow } from "@/lib/airportSearch";
import type { Direction } from "@/lib/rideTime";

export type { Flight, BoardFlight };

// Each lookup costs 2 AeroDataBox units (the free Basic plan has 400 a month).
// Shared (cached) lookups don't count. The admin sets the limits on the dashboard (src/lib/limits.ts).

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
  const [perUser, monthLimit] = await Promise.all([getLimit("flight_lookups_per_rider_daily"), getLimit("flight_lookups_monthly")]);
  const perMonth = Math.floor(monthLimit * monthShare);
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
    await logError(`[flights] Monthly limit of ${perMonth} lookups reached. Raise it on the admin page (Limits) after upgrading the plan.`);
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
  /**
   * The leg the rider picked on Find my flight. When no fresh shared lookup has it, the leg
   * saved with the board is used, so picking from the board makes no second call.
   */
  route?: { from: string; to: string };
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
  { maxCacheMinutes, monthShare = 1, allowStale = true, route }: LookupOptions = {},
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
  if (route) {
    const leg = await boardLeg(db, key, date, route);
    if (leg) return [leg];
  }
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

const airportInfo = new Map((airportRows as AirportRow[]).map((r) => [r[0], { name: r[1], city: r[2], country: r[3] }]));

/**
 * The leg a rider picked on Find my flight, from the board it came from: the departures board
 * of the airport it leaves, or the arrivals board of the airport it lands at (that day or the
 * next). Only boards still fresh enough to show are used. Null when none has it.
 */
async function boardLeg(db: Db, number: string, date: string, route: { from: string; to: string }): Promise<Flight | null> {
  const from = route.from.toUpperCase();
  const to = route.to.toUpperCase();
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return null;
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const keys = [0, 1].flatMap((h) => [boardKey(from, "to_airport", h as Half), boardKey(to, "from_airport", h as Half)]);
  const { data } = await db
    .from("flight_cache")
    .select("flight_date, payload, fetched_at")
    .in("flight_number", keys)
    .in("flight_date", [date, next.toISOString().slice(0, 10)]);
  for (const row of data ?? []) {
    if (!isFresh(row.fetched_at, boardCacheMinutes(row.flight_date))) continue;
    const legs = (row.payload as { legs?: RawLeg[] } | null)?.legs;
    const leg = legs?.find((l) => l.number === number && l.departure.airport?.iata === from && l.arrival.airport?.iata === to);
    if (!leg) continue;
    // The board's own airport can come without its name: fill it in from our list.
    for (const end of [leg.departure, leg.arrival]) {
      const info = end.airport?.iata ? airportInfo.get(end.airport.iata) : undefined;
      if (end.airport && info) {
        end.airport.name ??= info.name;
        end.airport.municipalityName ??= info.city;
        end.airport.countryCode ??= info.country;
      }
    }
    const [flight] = parseFlights([leg]);
    if (flight) return flight;
  }
  return null;
}

/** Board calls (Find my flight) this month, for their own share of the monthly lookups. */
async function checkBoardLimit(db: Db) {
  const limit = await getLimit("flight_boards_monthly");
  const { count } = await db
    .from("flight_lookups")
    .select("id", { count: "exact", head: true })
    .like("flight_number", "BOARD:%")
    .gte("created_at", startOfMonthUtc());
  if ((count ?? 0) >= limit) {
    await logError(`[flights] Monthly limit of ${limit} flight board calls reached. Raise it on the admin page (Limits).`);
    throw new FlightLookupError("Find my flight is busy right now. Type your flight number instead.");
  }
}

async function fetchBoardFromApi(airport: string, direction: Direction, half: Half, date: string) {
  const key = process.env.RAPIDAPI_KEY;
  if (!key) throw new FlightLookupError("Find my flight isn't set up yet. Type your flight number instead.");
  const { from, to } = halfWindow(date, half);
  const params = new URLSearchParams({
    direction: direction === "to_airport" ? "Departure" : "Arrival",
    withLeg: "true",
    withCancelled: "true",
    withCodeshared: "true",
    withCargo: "false",
    withPrivate: "false",
    withLocation: "false",
  });
  const res = await fetch(
    externalUrl(`https://aerodatabox.p.rapidapi.com/flights/airports/iata/${airport}/${from}/${to}?${params}`),
    { headers: { "X-RapidAPI-Key": key, "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com" }, cache: "no-store" },
  );
  if (res.status === 204 || res.status === 404) return { departures: [], arrivals: [] };
  if (!res.ok) {
    await logError(`[flights] AeroDataBox board returned HTTP ${res.status} for ${airport} ${direction} ${date} half ${half}`);
    if (res.status === 400) throw new FlightLookupError("No flight board for that airport and day. Type your flight number instead.");
    throw new FlightLookupError("Couldn't load the flight board. Try again or type your flight number.");
  }
  // Keep only what the board needs: the full answer can be a few hundred KB.
  const payload = await res.json();
  // The legs too, so a flight picked from the board needs no lookup of its own.
  return {
    departures: [],
    arrivals: [],
    [direction === "to_airport" ? "departures" : "arrivals"]: parseBoard(payload, direction),
    legs: boardLegs(payload, direction, airport),
  };
}

/**
 * Half a day of an airport's departures (trips to the airport) or arrivals (trips from it).
 * One call is shared by every rider looking at the same airport, day, direction and half.
 */
export async function lookupBoard(airportRaw: string, date: string, direction: Direction, half: Half, userId: string | null): Promise<BoardFlight[]> {
  const airport = airportRaw.toUpperCase();
  if (!/^[A-Z]{3}$/.test(airport) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (half !== 0 && half !== 1)) {
    throw new FlightLookupError("Pick a day, an airport and a time.");
  }
  const list = direction === "to_airport" ? "departures" : "arrivals";
  const read = (payload: unknown) => ((payload as Record<string, BoardFlight[]> | null)?.[list] ?? []) as BoardFlight[];
  const key = boardKey(airport, direction, half);
  const maxAge = boardCacheMinutes(date);

  const db = supabaseSecretKey() ? createServiceClient() : null;
  if (!db) return read(await fetchBoardFromApi(airport, direction, half, date));

  let cached = await readCache(db, key, date);
  if (cached && isFresh(cached.fetched_at, maxAge)) return read(cached.payload);

  if (!(await claimFetch(db, key, date))) {
    for (let i = 0; i < WAIT_STEPS; i++) {
      await new Promise((r) => setTimeout(r, WAIT_STEP_MS));
      const latest = await readCache(db, key, date);
      if (latest && isFresh(latest.fetched_at, maxAge)) return read(latest.payload);
      if (latest) cached = latest;
    }
    if (cached) return read(cached.payload);
  }

  try {
    try {
      await checkBoardLimit(db);
      await checkLimits(db, userId);
    } catch (e) {
      if (cached && e instanceof FlightLookupError) return read(cached.payload);
      throw e;
    }
    await db.from("flight_lookups").insert({ user_id: userId, flight_number: key, flight_date: date });
    const payload = await fetchBoardFromApi(airport, direction, half, date);
    await db.from("flight_cache").upsert({ flight_number: key, flight_date: date, payload, fetched_at: new Date().toISOString() });
    return read(payload);
  } finally {
    await releaseFetch(db, key, date);
  }
}
