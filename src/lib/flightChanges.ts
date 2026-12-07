/** What flight_changes() returns for one of the rider's trips (see the flight_changes migration). */
export type PartnerFlight = {
  request_id: string;
  status: "pending" | "accepted" | "confirmed";
  first_name: string;
  flight_number: string;
  flight_time: string;
  scheduled_time: string | null;
  cancelled: boolean;
  ride_time: string;
  /** Pickup time of the plan both riders accepted, if any. */
  plan_time: string | null;
  /** Their ride time minus yours, in minutes. */
  minutes_apart: number;
};

export type FlightChanges = {
  flight_time: string;
  scheduled_time: string | null;
  cancelled: boolean;
  suggested_ride_time: string | null;
  /** Rides and requests a cancelled flight cancelled, which either rider can bring back. */
  reinstatable?: Reinstatable[];
  partners: PartnerFlight[];
};

export type Reinstatable = {
  request_id: string;
  /** What it was before the flight cancelled it. */
  was: "pending" | "accepted" | "confirmed";
  first_name: string;
  /** True when it was the other rider's flight; false when it was yours. */
  their_flight_cancelled: boolean;
};

const MINUTE = 60_000;

/** "50 min", "1 hr", "2 hr 10 min". */
export function minutesText(minutes: number) {
  const m = Math.abs(Math.round(minutes));
  if (m < 60) return `${m} min`;
  return m % 60 === 0 ? `${m / 60} hr` : `${Math.floor(m / 60)} hr ${m % 60} min`;
}

export type FlightBadge = { tone: "late" | "early" | "cancelled"; text: string } | null;

/** "Delayed 50 min", "Earlier by 20 min" or "Flight looks cancelled"; null when on time. */
export function flightBadge(f: { flight_time: string; scheduled_time: string | null; cancelled: boolean }): FlightBadge {
  if (f.cancelled) return { tone: "cancelled", text: "Flight looks cancelled" };
  if (!f.scheduled_time) return null;
  const shift = Math.round((Date.parse(f.flight_time) - Date.parse(f.scheduled_time)) / MINUTE);
  if (Math.abs(shift) < 5) return null;
  return shift > 0 ? { tone: "late", text: `Delayed ${minutesText(shift)}` } : { tone: "early", text: `Earlier by ${minutesText(shift)}` };
}

/**
 * Whether a buddy's times no longer fit yours: more than an hour apart, or, with an agreed
 * plan, their ride now more than 30 minutes from the plan's pickup time.
 */
export function timesNoLongerFit(p: PartnerFlight) {
  if (Math.abs(p.minutes_apart) > 60) return true;
  if (p.plan_time && p.scheduled_time) return Math.abs(Date.parse(p.ride_time) - Date.parse(p.plan_time)) > 30 * MINUTE;
  return false;
}

/** Buddies the rider should hear about on the page: flight changed, cancelled, or times no longer fit. */
export function partnersToMention(changes: FlightChanges | null) {
  return (changes?.partners ?? []).filter((p) => p.cancelled || flightBadge(p) || timesNoLongerFit(p));
}
