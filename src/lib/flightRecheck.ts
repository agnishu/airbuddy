import type { Flight } from "./flightParse.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type RecheckTrip = {
  direction: "to_airport" | "from_airport";
  airport_iata: string;
  flight_time: string;
  ride_time: string;
  flight_checks: number;
};

/**
 * Which re-check a trip is due for now (1 or 2), or 0 when none is due.
 * From the airport: check 1 within 3 hours of landing, check 2 within 45 minutes.
 * To the airport: check 1 within 6 hours of leave-by, check 2 within 2 hours, while the flight hasn't left.
 */
export function dueStage(trip: RecheckTrip, now: Date = new Date()): number {
  const t = now.getTime();
  const flight = Date.parse(trip.flight_time);
  let stage = 0;
  if (trip.direction === "from_airport") {
    // Landed more than 30 minutes ago: too late to be useful.
    if (flight < t - 30 * MINUTE) return 0;
    if (flight - t <= 45 * MINUTE) stage = 2;
    else if (flight - t <= 3 * HOUR) stage = 1;
  } else {
    if (flight <= t) return 0;
    const leave = Date.parse(trip.ride_time) - t;
    if (leave <= 2 * HOUR) stage = 2;
    else if (leave <= 6 * HOUR) stage = 1;
  }
  return stage > trip.flight_checks ? stage : 0;
}

/** The leg of the flight this trip rides on: the one leaving from or landing at the trip's airport. */
export function pickLeg(flights: Flight[], trip: Pick<RecheckTrip, "direction" | "airport_iata" | "flight_time">) {
  const legs = flights.filter((f) =>
    (trip.direction === "to_airport" ? f.departure.iata : f.arrival.iata) === trip.airport_iata,
  );
  const at = Date.parse(trip.flight_time);
  const end = (f: Flight) => (trip.direction === "to_airport" ? f.departure : f.arrival);
  return (
    legs.sort((a, b) => Math.abs(Date.parse(end(a).scheduledTime) - at) - Math.abs(Date.parse(end(b).scheduledTime) - at))[0] ??
    null
  );
}

/**
 * A hand-typed trip is only linked to a flight the service found when that flight's time at
 * the trip's airport is within 3 hours of the typed time, so a typo can't move someone's trip.
 */
export function matchesTypedFlight(flights: Flight[], trip: RecheckTrip) {
  const leg = pickLeg(flights, trip);
  if (!leg) return false;
  const end = trip.direction === "to_airport" ? leg.departure : leg.arrival;
  return Math.abs(Date.parse(end.scheduledTime) - Date.parse(trip.flight_time)) <= 3 * HOUR;
}

export type CheckResult = { status: "ok"; flightTime: string } | { status: "cancelled" | "unknown"; flightTime: null };

/** Turns a fresh lookup into what the database should apply to the trip. */
export function checkResult(flights: Flight[], trip: RecheckTrip): CheckResult {
  const leg = pickLeg(flights, trip);
  if (!leg) return { status: "unknown", flightTime: null };
  // AeroDataBox uses "Canceled"; "CanceledUncertain" is not certain enough to alarm riders.
  if (/^cancell?ed$/i.test(leg.status)) return { status: "cancelled", flightTime: null };
  const end = trip.direction === "to_airport" ? leg.departure : leg.arrival;
  return { status: "ok", flightTime: end.time };
}
