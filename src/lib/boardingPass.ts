/**
 * Reads the barcode text on a boarding pass (IATA BCBP, Resolution 792) and checks it against a
 * rider's profile name and trip. The barcode isn't signed, so this is a trust signal, not proof.
 */

export type BoardingPassLeg = { pnr: string; from: string; to: string; carrier: string; flight: string; julianDate: number };
export type BoardingPass = { name: string; nameTruncated: boolean; legs: BoardingPassLeg[] };

/** Parses BCBP barcode text, or returns null if it isn't a boarding pass barcode. */
export function parseBoardingPass(raw: string): BoardingPass | null {
  const s = raw.replace(/^\s+/, "");
  if (!/^M[1-9]/.test(s) || s.length < 60) return null;
  const legCount = Number(s[1]);
  const nameField = s.slice(2, 22);
  const legs: BoardingPassLeg[] = [];
  let pos = 23;
  for (let i = 0; i < legCount; i++) {
    const leg = s.slice(pos, pos + 37);
    if (leg.length < 37) break;
    const from = leg.slice(7, 10);
    const to = leg.slice(10, 13);
    const julian = leg.slice(21, 24).trim();
    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to) || !/^\d{1,3}$/.test(julian)) return legs.length ? { ...name(nameField), legs } : null;
    legs.push({
      pnr: leg.slice(0, 7).trim(),
      from,
      to,
      carrier: leg.slice(13, 16).trim(),
      flight: leg.slice(16, 21).trim(),
      julianDate: Number(julian),
    });
    const varSize = parseInt(leg.slice(35, 37), 16);
    pos += 37 + (Number.isNaN(varSize) ? 0 : varSize);
  }
  return legs.length ? { ...name(nameField), legs } : null;
}

function name(field: string) {
  // A name that fills all 20 characters may have been cut short.
  return { name: field.trim(), nameTruncated: !field.endsWith(" ") && field.length === 20 };
}

const TITLES = new Set(["MR", "MRS", "MS", "MISS", "MSTR", "DR", "PROF", "CHD", "INF", "SHRI", "SMT", "KUM"]);

function tokens(s: string) {
  return s
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['.]/g, "")
    .split(/[^A-Z]+/)
    .filter(Boolean);
}

/**
 * Whether the name on the pass ("RAO/ASHA MS") is the profile's name ("Asha Rao").
 * Every word on the pass must be a word of the profile name, in any order; titles are ignored,
 * and the last word may be cut short when the pass ran out of room. Extra profile words (a middle
 * name) are fine, but at least two words must match when the profile has two or more.
 */
export function nameMatches(passName: string, profileName: string, passTruncated = false) {
  const [surname = "", given = ""] = passName.split("/");
  const passWords = [...new Set([...tokens(surname), ...tokens(given).filter((t) => !TITLES.has(t))])];
  const profileWords = [...new Set(tokens(profileName))];
  if (!passWords.length || !profileWords.length) return false;
  const unused = new Set(profileWords);
  for (const [i, w] of passWords.entries()) {
    const last = i === passWords.length - 1;
    const hit = [...unused].find((p) => p === w || (last && passTruncated && w.length >= 2 && p.startsWith(w)));
    if (!hit) return false;
    unused.delete(hit);
  }
  return passWords.length >= Math.min(2, profileWords.length);
}

/** "6E 0123", "6E123" → "6E123"; leading zeros in the number don't matter. */
export function flightKey(carrier: string, number: string) {
  return `${carrier.trim().toUpperCase()}${number.trim().toUpperCase().replace(/^0+(?=\d)/, "")}`;
}

function splitFlight(flightNumber: string) {
  const f = flightNumber.replace(/[\s-]/g, "").toUpperCase();
  const m = f.match(/^([A-Z0-9]{2}[A-Z]?)(\d{1,4}[A-Z]?)$/);
  // Prefer a 2-character airline code (6E, AI, UK); 3-letter ICAO codes are rare on passes.
  const two = f.match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);
  if (two) return flightKey(two[1], two[2]);
  return m ? flightKey(m[1], m[2]) : f;
}

/** Day of the year (1 to 366) for a "2026-12-01" date. */
export function dayOfYear(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86_400_000);
}

/** The day before a "2026-12-01" date, as "2026-11-30". */
function dayBefore(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/**
 * Days of the year a genuine pass for this trip can carry. A pass shows the day the flight takes
 * off. Going to the airport, that's the trip's date. Coming from it, riders often give the day they
 * land, so an overnight flight (AI2515, Delhi 22:00 → Bengaluru 00:55) took off the day before.
 */
export function passDays(trip: Pick<TripForPass, "flightDate" | "direction">) {
  const day = dayOfYear(trip.flightDate);
  return trip.direction === "from_airport" ? [day, dayOfYear(dayBefore(trip.flightDate))] : [day];
}

export type TripForPass = {
  profileName: string;
  flightNumber: string;
  flightDate: string;
  airportIata: string;
  direction: "to_airport" | "from_airport";
};

export type PassCheck = { ok: true } | { ok: false; reason: "unreadable" | "name" | "flight" };

/** Checks a boarding pass barcode against the rider's name and the trip's flight, date and airport. */
export function checkBoardingPass(raw: string, trip: TripForPass): PassCheck {
  const pass = parseBoardingPass(raw);
  if (!pass) return { ok: false, reason: "unreadable" };
  const wanted = splitFlight(trip.flightNumber);
  const days = passDays(trip);
  const legOk = pass.legs.some(
    (l) =>
      flightKey(l.carrier, l.flight) === wanted &&
      days.includes(l.julianDate) &&
      (trip.direction === "to_airport" ? l.from : l.to) === trip.airportIata.toUpperCase(),
  );
  if (!legOk) return { ok: false, reason: "flight" };
  if (!nameMatches(pass.name, trip.profileName, pass.nameTruncated)) return { ok: false, reason: "name" };
  return { ok: true };
}
