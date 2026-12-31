// "Find my flight": an airport's departures or arrivals board, for riders who don't know their
// flight number. Kept free of server imports so the unit tests and the browser can load it.

import type { Direction } from "@/lib/rideTime";

/** One row of the board, as the rider sees it. */
export type BoardFlight = {
  /** Flight number without spaces, like "6E2131". */
  number: string;
  airline: string;
  /** Two-character airline code, like "6E" (empty when the flight service has none). */
  airlineCode: string;
  /** Scheduled time at the board's airport, local to that airport: "07:15". */
  time: string;
  /** The same time as an ISO timestamp, for hiding flights that have gone. */
  at: string;
  /** The other end of the flight: where it goes (departures) or comes from (arrivals). */
  place: string;
  placeIata: string;
  /** Local date the flight departs, which is what a lookup by number needs. */
  flightDate: string;
  terminal: string | null;
  cancelled: boolean;
  /** The same flight sold under other airlines' numbers (codeshares), like "QR4774". */
  alsoAs: string[];
  /** The board's own airport (set when boards of a city's airports are shown together). */
  airport?: string;
};

/** Board halves: AeroDataBox serves at most 12 hours per call, so a day is two calls. */
export type Half = 0 | 1;

export const SLOTS = [
  { id: "early", label: "Early morning", hint: "12–6 AM", from: 0, to: 6 },
  { id: "morning", label: "Morning", hint: "6 AM–12", from: 6, to: 12 },
  { id: "afternoon", label: "Afternoon", hint: "12–6 PM", from: 12, to: 18 },
  { id: "evening", label: "Evening", hint: "6 PM–12", from: 18, to: 24 },
] as const;
export type SlotId = (typeof SLOTS)[number]["id"];

export const halfOf = (slot: SlotId): Half => (SLOTS.find((s) => s.id === slot)!.from < 12 ? 0 : 1);

/** The slot a given local hour falls in. */
export function slotAt(hour: number): SlotId {
  return SLOTS.find((s) => hour >= s.from && hour < s.to)?.id ?? "morning";
}

/**
 * The busiest cities first, so most riders never need the airport search. A city with two airports
 * shows both boards together, each flight marked with its airport.
 */
export const POPULAR_CITIES = [
  { city: "Bengaluru", airports: [{ iata: "BLR", name: "Kempegowda" }] },
  { city: "Mumbai", airports: [{ iata: "BOM", name: "Mumbai CSMIA" }, { iata: "NMI", name: "Navi Mumbai" }] },
  { city: "Delhi", airports: [{ iata: "DEL", name: "Delhi IGI" }, { iata: "DXN", name: "Noida (Jewar)" }] },
  { city: "Hyderabad", airports: [{ iata: "HYD", name: "Hyderabad" }] },
  { city: "Chennai", airports: [{ iata: "MAA", name: "Chennai" }] },
  { city: "Kolkata", airports: [{ iata: "CCU", name: "Kolkata" }] },
  { city: "Pune", airports: [{ iata: "PNQ", name: "Pune" }] },
  { city: "Kochi", airports: [{ iata: "COK", name: "Kochi" }] },
] as const;

/** Airlines with their own chip, and the colour of their badge on the board. */
export const POPULAR_AIRLINES = [
  { code: "6E", name: "IndiGo", color: "#1d2b8f" },
  { code: "AI", name: "Air India", color: "#c8102e" },
  { code: "IX", name: "Air India Express", color: "#e5541b" },
  { code: "QP", name: "Akasa Air", color: "#f26522" },
  { code: "SG", name: "SpiceJet", color: "#d71920" },
] as const;

export function airlineColor(code: string) {
  return POPULAR_AIRLINES.find((a) => a.code === code)?.color ?? "#475569";
}

/** The window for one half of the board, in the airport's local time, as AeroDataBox wants it. */
export function halfWindow(date: string, half: Half) {
  return half === 0 ? { from: `${date}T00:00`, to: `${date}T11:59` } : { from: `${date}T12:00`, to: `${date}T23:59` };
}

/** Cache key for one board, kept in the same cache as flights (BOARD: can't clash with a flight number). */
export function boardKey(airport: string, direction: Direction, half: Half) {
  return `BOARD:${airport.toUpperCase()}:${direction === "to_airport" ? "D" : "A"}:${half}`;
}

/**
 * How long a saved board is used for. Boards are schedules (a picked flight is then looked up by
 * number for its live times), so they can be kept for a while.
 */
export function boardCacheMinutes(date: string, now: Date = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return date <= today ? 12 * 60 : 24 * 60;
}

type RawTime = { utc?: string; local?: string };
type RawEnd = {
  airport?: { iata?: string; name?: string; shortName?: string; municipalityName?: string; countryCode?: string };
  scheduledTime?: RawTime;
  revisedTime?: RawTime;
  predictedTime?: RawTime;
  terminal?: string;
};
export type RawLeg = {
  number: string;
  status?: string;
  airline?: { name?: string };
  departure: RawEnd;
  arrival: RawEnd;
};

type RawBoardFlight = {
  number?: string;
  status?: string;
  codeshareStatus?: string;
  isCargo?: boolean;
  airline?: { name?: string; iata?: string };
  departure?: RawEnd;
  arrival?: RawEnd;
};

/** "2026-12-16 07:15+05:30" → { date: "2026-12-16", time: "07:15" } */
function localParts(value: string | undefined) {
  const m = value?.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  return m ? { date: m[1], time: m[2] } : null;
}

function toIso(value: string | undefined) {
  if (!value) return null;
  const d = new Date(value.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * The board from AeroDataBox's airport answer (asked for withLeg=true, so each flight has both its
 * departure and arrival). Departures for trips to the airport, arrivals for trips from it.
 * Cargo is dropped, and a codeshare is folded into the flight that actually flies.
 */
export function parseBoard(payload: unknown, direction: Direction): BoardFlight[] {
  const list = (payload as { departures?: unknown; arrivals?: unknown } | null)?.[direction === "to_airport" ? "departures" : "arrivals"];
  if (!Array.isArray(list)) return [];
  const here = direction === "to_airport" ? "departure" : "arrival";
  const there = direction === "to_airport" ? "arrival" : "departure";

  const rows: (BoardFlight & { codeshare: boolean })[] = [];
  for (const raw of list as RawBoardFlight[]) {
    if (!raw || raw.isCargo) continue;
    const ours = raw[here];
    const other = raw[there];
    const local = localParts(ours?.scheduledTime?.local);
    const at = toIso(ours?.scheduledTime?.utc);
    const departs = localParts(raw.departure?.scheduledTime?.local);
    const number = String(raw.number ?? "").replace(/\s/g, "").toUpperCase();
    if (!local || !at || !departs || !number || !other?.airport) continue;
    rows.push({
      number,
      airline: raw.airline?.name ?? "",
      airlineCode: (raw.airline?.iata ?? number.slice(0, 2)).toUpperCase(),
      time: local.time,
      at,
      place: other.airport.municipalityName || other.airport.shortName || other.airport.name || other.airport.iata || "",
      placeIata: other.airport.iata ?? "",
      flightDate: departs.date,
      terminal: ours?.terminal ?? null,
      cancelled: /cancel/i.test(raw.status ?? ""),
      alsoAs: [],
      codeshare: raw.codeshareStatus === "IsCodeshared",
    });
  }

  // Every flight that actually flies gets its own row, even when two airlines leave for (or come
  // from) the same city at the same minute, like AI2515 and 6E846 from Delhi at 00:55. Only rows
  // marked as codeshares are folded in, listed under a flight at that time and place.
  const flying = new Map<string, BoardFlight>();
  const bySlot = new Map<string, BoardFlight>();
  for (const r of rows.filter((r) => !r.codeshare)) {
    const slot = `${r.at}|${r.placeIata}`;
    if (flying.has(`${slot}|${r.number}`)) continue;
    const row = withoutFlag(r);
    flying.set(`${slot}|${r.number}`, row);
    if (!bySlot.has(slot)) bySlot.set(slot, row);
  }
  for (const r of rows.filter((r) => r.codeshare)) {
    const slot = `${r.at}|${r.placeIata}`;
    const main = bySlot.get(slot);
    if (main) {
      if (main.number !== r.number && !main.alsoAs.includes(r.number)) main.alsoAs.push(r.number);
    } else {
      // No operating flight listed for it: show the codeshare itself rather than lose the flight.
      const row = withoutFlag(r);
      flying.set(`${slot}|${r.number}`, row);
      bySlot.set(slot, row);
    }
  }
  return [...flying.values()].sort((a, b) => a.at.localeCompare(b.at) || a.number.localeCompare(b.number));
}

function withoutFlag(r: BoardFlight & { codeshare: boolean }): BoardFlight {
  const flight: BoardFlight & { codeshare?: boolean } = { ...r };
  delete flight.codeshare;
  return flight;
}

/**
 * The leg each board row stands for, kept in the flight service's own shape (only the fields a
 * flight lookup reads), so a flight picked on the board needs no second call to the service.
 * The board's own airport is filled in when the service leaves it out.
 */
export function boardLegs(payload: unknown, direction: Direction, airport: string): RawLeg[] {
  const list = (payload as { departures?: unknown; arrivals?: unknown } | null)?.[direction === "to_airport" ? "departures" : "arrivals"];
  if (!Array.isArray(list)) return [];
  const here = direction === "to_airport" ? "departure" : "arrival";
  const end = (e: RawEnd | undefined, own: boolean): RawEnd | undefined => {
    const a = e?.airport ?? (own ? { iata: airport } : undefined);
    if (!e || !a) return undefined;
    return {
      airport: { iata: a.iata, name: a.name, shortName: a.shortName, municipalityName: a.municipalityName, countryCode: a.countryCode },
      scheduledTime: e.scheduledTime && { utc: e.scheduledTime.utc, local: e.scheduledTime.local },
      revisedTime: e.revisedTime?.utc ? { utc: e.revisedTime.utc } : undefined,
      predictedTime: e.predictedTime?.utc ? { utc: e.predictedTime.utc } : undefined,
      terminal: e.terminal,
    };
  };
  return (list as RawBoardFlight[]).flatMap((raw) => {
    if (!raw || raw.isCargo || !raw.number) return [];
    const departure = end(raw.departure, here === "departure");
    const arrival = end(raw.arrival, here === "arrival");
    if (!departure?.scheduledTime?.utc || !arrival?.scheduledTime?.utc) return [];
    return [{ number: String(raw.number).replace(/\s/g, "").toUpperCase(), status: raw.status, airline: raw.airline?.name ? { name: raw.airline.name } : undefined, departure, arrival }];
  });
}

/** Rows in a time slot (by the airport's local time), optionally for one airline ("other" = not a popular one). */
export function filterBoard(flights: BoardFlight[], slot: SlotId, airline: string | null) {
  const s = SLOTS.find((x) => x.id === slot)!;
  return flights.filter((f) => {
    const hour = Number(f.time.slice(0, 2));
    if (hour < s.from || hour >= s.to) return false;
    if (!airline) return true;
    if (airline === "other") return !POPULAR_AIRLINES.some((a) => a.code === f.airlineCode);
    return f.airlineCode === airline;
  });
}

/**
 * Rows matching what the rider typed: the other city or its code, the flight number (with or
 * without a space, codeshares too) or the airline.
 */
export function searchBoard(flights: BoardFlight[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return flights;
  const compact = q.replace(/[\s-]/g, "");
  return flights.filter(
    (f) =>
      f.place.toLowerCase().split(/[\s(),/-]+/).some((w) => w.startsWith(q)) ||
      f.place.toLowerCase().startsWith(q) ||
      f.placeIata.toLowerCase() === q ||
      [f.number, ...f.alsoAs].some((n) => n.toLowerCase().startsWith(compact)) ||
      f.airline.toLowerCase().startsWith(q),
  );
}

/** The busiest other ends on a board, most flights first: for the "Flying to" chips. */
export function topPlaces(flights: BoardFlight[], limit = 6) {
  const counts = new Map<string, { iata: string; name: string; count: number }>();
  for (const f of flights) {
    if (!f.placeIata) continue;
    const c = counts.get(f.placeIata) ?? { iata: f.placeIata, name: f.place, count: 0 };
    c.count++;
    counts.set(f.placeIata, c);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

/** Hides departures that have already left, and arrivals that landed more than two hours ago. */
export function stillRelevant(flights: BoardFlight[], direction: Direction, now: Date = new Date()) {
  const cutoff = now.getTime() - (direction === "to_airport" ? 0 : 2 * 3_600_000);
  return flights.filter((f) => Date.parse(f.at) >= cutoff);
}
