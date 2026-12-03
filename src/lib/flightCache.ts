// Rules for sharing one flight lookup across every rider (and the delay re-check) on the
// same flight and date. Kept free of server imports so the unit tests can load it.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * The cache key for a flight number: spaces, dashes and leading zeros removed,
 * so "6E 0123", "6e-123" and "6E123" all share one lookup.
 */
export function flightKey(input: string) {
  const n = input.replace(/[\s-]/g, "").toUpperCase();
  // Two-character airline codes (6E, AI, UK) first, then three-letter ICAO codes (IGO, AIC).
  const m = n.match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/) ?? n.match(/^([A-Z]{3})(\d{1,4}[A-Z]?)$/);
  if (!m) return n;
  return m[1] + (m[2].replace(/^0+(?=\d)/, ""));
}

/**
 * How old a shared lookup may be when a rider looks up a flight.
 * Schedules days away rarely change, and the delay re-check fetches fresh data near the
 * flight anyway, so far-off flights can reuse a lookup for longer.
 */
export function riderCacheMinutes(date: string, now: Date = new Date()) {
  // Dates are local to the airport; compare against today's date in UTC, give or take a day.
  const daysAway = (Date.parse(`${date}T00:00:00Z`) - Date.parse(now.toISOString().slice(0, 10) + "T00:00:00Z")) / DAY;
  if (daysAway >= 3) return 24 * 60;
  if (daysAway >= 1) return 12 * 60;
  return 6 * 60;
}

/** True when a lookup fetched at `fetchedAt` is newer than `maxMinutes`. */
export function isFresh(fetchedAt: string, maxMinutes: number, now: Date = new Date()) {
  return now.getTime() - Date.parse(fetchedAt) < maxMinutes * MINUTE;
}
