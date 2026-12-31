/**
 * Links that open Add a trip already filled in: from a ride buddy's invite, or from the home page
 * before signing in. `/trips/new?dir=to_airport&airport=BLR&date=2027-01-03&invite=<trip id>`.
 */
import type { Direction } from "./rideTime";

export type TripStart = { direction?: Direction; airport?: string; date?: string; invite?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function newTripHref(start: TripStart) {
  const q = new URLSearchParams();
  if (start.direction) q.set("dir", start.direction);
  if (start.airport) q.set("airport", start.airport.toUpperCase());
  if (start.date) q.set("date", start.date);
  if (start.invite) q.set("invite", start.invite);
  const s = q.toString();
  return s ? `/trips/new?${s}` : "/trips/new";
}

/** Reads the link's details, dropping anything malformed or in the past (`today` as YYYY-MM-DD). */
export function readTripStart(params: Record<string, string | string[] | undefined>, today: string): TripStart {
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const dir = one("dir");
  const airport = one("airport")?.toUpperCase();
  const date = one("date");
  const invite = one("invite");
  return {
    direction: dir === "to_airport" || dir === "from_airport" ? dir : undefined,
    airport: airport && /^[A-Z]{3}$/.test(airport) ? airport : undefined,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today ? date : undefined,
    invite: invite && UUID.test(invite) ? invite : undefined,
  };
}

/** The words a rider shares on WhatsApp to invite a ride buddy. Times are already formatted. */
export function inviteText(t: { direction: Direction; airport: string; day: string; time: string; area: string; url: string }) {
  const going =
    t.direction === "to_airport"
      ? `I'm going to ${t.airport} airport on ${t.day}, leaving ${t.area} around ${t.time}.`
      : `I'm landing at ${t.airport} on ${t.day} and heading to ${t.area} around ${t.time}.`;
  return `${going} Want to share the cab and split the fare? Add your trip on Airbuddy: ${t.url}`;
}
