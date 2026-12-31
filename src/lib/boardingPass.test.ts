import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBoardingPass, dayOfYear, nameMatches, parseBoardingPass, passDays } from "./boardingPass.ts";

// Builds a one-leg BCBP string the way airlines print it.
function pass(name: string, from: string, to: string, carrier: string, flight: string, julian: number, extra = "") {
  const pad = (s: string, n: number) => s.padEnd(n).slice(0, n);
  const leg = `${pad("ABC123", 7)}${from}${to}${pad(carrier, 3)}${flight.padStart(4, "0").padEnd(5)}${String(julian).padStart(3, "0")}Y012A0001 1`;
  return `M1${pad(name, 20)}E${leg}${extra.length.toString(16).toUpperCase().padStart(2, "0")}${extra}`;
}

const trip = { profileName: "Asha Rao", flightNumber: "6E123", flightDate: "2026-12-05", airportIata: "BLR", direction: "to_airport" as const };

test("parses a one-leg boarding pass", () => {
  const p = parseBoardingPass(pass("RAO/ASHA MS", "BLR", "DEL", "6E", "123", 339));
  assert.equal(p?.name, "RAO/ASHA MS");
  assert.deepEqual(p?.legs[0], { pnr: "ABC123", from: "BLR", to: "DEL", carrier: "6E", flight: "0123", julianDate: 339 });
});

test("parses a real-world sample (IATA example)", () => {
  const p = parseBoardingPass("M1DESMARAIS/LUC       EABC123 YULFRAAC 0834 326J001A0025 100");
  assert.equal(p?.legs[0].from, "YUL");
  assert.equal(p?.legs[0].to, "FRA");
  assert.equal(p?.legs[0].flight, "0834");
  assert.equal(p?.legs[0].julianDate, 326);
});

test("rejects text that isn't a boarding pass", () => {
  assert.equal(parseBoardingPass("https://example.com"), null);
  assert.equal(checkBoardingPass("hello", trip).ok, false);
});

test("day of year", () => {
  assert.equal(dayOfYear("2026-01-01"), 1);
  assert.equal(dayOfYear("2026-12-05"), 339);
  assert.equal(dayOfYear("2028-12-31"), 366);
});

test("name matching", () => {
  assert.ok(nameMatches("RAO/ASHA MS", "Asha Rao"));
  assert.ok(nameMatches("RAO/ASHA", "asha rao"));
  assert.ok(nameMatches("RAO/ASHA MS", "Asha Devi Rao"), "middle name in profile is fine");
  assert.ok(nameMatches("RAO/ASHADEV", "Asha Rao", false) === false);
  assert.ok(nameMatches("SUBRAMANIAN/VENKATAR", "Venkataraman Subramanian", true), "truncated last word");
  assert.ok(!nameMatches("SUBRAMANIAN/VENKATAR", "Venkataraman Subramanian", false));
  assert.ok(!nameMatches("RAO/A", "Asha Rao"), "initials don't count");
  assert.ok(!nameMatches("SHAH/BELA", "Asha Rao"));
  assert.ok(!nameMatches("RAO/MR", "Asha Rao"), "one word isn't enough for a two-word name");
  assert.ok(nameMatches("ASHA/ASHA", "Asha"), "single-name riders");
  assert.ok(nameMatches("D'SOUZA/ANITA MRS", "Anita D'Souza"));
});

test("checks flight, date, airport and name", () => {
  assert.deepEqual(checkBoardingPass(pass("RAO/ASHA MS", "BLR", "DEL", "6E", "123", 339), trip), { ok: true });
  assert.deepEqual(checkBoardingPass(pass("RAO/ASHA MS", "BLR", "DEL", "6E", "124", 339), trip), { ok: false, reason: "flight" });
  assert.deepEqual(checkBoardingPass(pass("RAO/ASHA MS", "BLR", "DEL", "6E", "123", 340), trip), { ok: false, reason: "flight" });
  assert.deepEqual(checkBoardingPass(pass("RAO/ASHA MS", "DEL", "BLR", "6E", "123", 339), trip), { ok: false, reason: "flight" }, "wrong end");
  assert.deepEqual(checkBoardingPass(pass("RAO/ASHA MS", "DEL", "BLR", "6E", "123", 339), { ...trip, direction: "from_airport" }), { ok: true });
  assert.deepEqual(checkBoardingPass(pass("SHAH/BELA", "BLR", "DEL", "6E", "123", 339), trip), { ok: false, reason: "name" });
  assert.deepEqual(checkBoardingPass(pass("RAO/ASHA MS", "BLR", "DEL", "6E", "123", 339, ">5180"), { ...trip, flightNumber: "6E 0123" }), { ok: true });
});

test("overnight arrival: a pass dated the day before the landing day is accepted", () => {
  // AI2515 leaves Delhi 22:00 on 30 Dec and lands in Bengaluru 00:55 on 31 Dec; the pass says 30 Dec (day 364).
  const landing = { profileName: "Nishant Agrawal", flightNumber: "AI2515", flightDate: "2026-12-31", airportIata: "BLR", direction: "from_airport" as const };
  const ai = (julian: number) => pass("AGRAWAL/NISHANT MR", "DEL", "BLR", "AI", "2515", julian);
  assert.deepEqual(checkBoardingPass(ai(364), landing), { ok: true });
  assert.deepEqual(checkBoardingPass(ai(365), landing), { ok: true }, "same-day flight still fine");
  assert.deepEqual(checkBoardingPass(ai(363), landing), { ok: false, reason: "flight" }, "two days off is not");
  assert.deepEqual(checkBoardingPass(ai(1), landing), { ok: false, reason: "flight" }, "the day after is not");
  // Going to the airport the pass date is the trip date exactly.
  assert.deepEqual(checkBoardingPass(pass("RAO/ASHA MS", "BLR", "DEL", "6E", "123", 338), trip), { ok: false, reason: "flight" });
  // Across the new year: landing 1 Jan 2027, took off 31 Dec 2026 (day 365).
  assert.deepEqual(passDays({ flightDate: "2027-01-01", direction: "from_airport" }), [1, 365]);
  assert.deepEqual(passDays({ flightDate: "2029-01-01", direction: "from_airport" }), [1, 366], "after a leap year");
  assert.deepEqual(passDays({ flightDate: "2027-01-01", direction: "to_airport" }), [1]);
});

test("finds the right leg on a two-leg pass", () => {
  const one = pass("RAO/ASHA MS", "DEL", "BOM", "AI", "501", 339, "XY");
  const second = `ABC123 BOMBLRAI 0602 339Y014C0002 100`;
  const two = `M2${one.slice(2)}${second}`;
  assert.equal(parseBoardingPass(two)?.legs.length, 2);
  assert.deepEqual(checkBoardingPass(two, { ...trip, flightNumber: "AI602", airportIata: "BLR", direction: "from_airport" }), { ok: true });
});
