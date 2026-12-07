import { test } from "node:test";
import assert from "node:assert/strict";
import { checkResult, dueStage, matchesTypedFlight, pickLeg, type RecheckTrip } from "./flightRecheck.ts";
import type { Flight } from "./flightParse.ts";

const now = new Date("2026-12-05T10:00:00Z");
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString();

const landing = (minutes: number, checks = 0): RecheckTrip => ({
  direction: "from_airport", airport_iata: "BLR", flight_time: at(minutes), ride_time: at(minutes + 45), flight_checks: checks,
});
const leaving = (leaveByMinutes: number, checks = 0): RecheckTrip => ({
  direction: "to_airport", airport_iata: "BLR", flight_time: at(leaveByMinutes + 150), ride_time: at(leaveByMinutes), flight_checks: checks,
});

test("landing trips are checked 3 hours and 45 minutes before landing", () => {
  assert.equal(dueStage(landing(240), now), 0);
  assert.equal(dueStage(landing(180), now), 1);
  assert.equal(dueStage(landing(60, 1), now), 0);
  assert.equal(dueStage(landing(45, 1), now), 2);
  assert.equal(dueStage(landing(30, 2), now), 0);
  // A trip added late jumps straight to the last check.
  assert.equal(dueStage(landing(20, 0), now), 2);
  assert.equal(dueStage(landing(-20, 1), now), 2);
  assert.equal(dueStage(landing(-40, 1), now), 0);
});

test("departure trips are checked 6 hours and 2 hours before leave-by", () => {
  assert.equal(dueStage(leaving(400), now), 0);
  assert.equal(dueStage(leaving(360), now), 1);
  assert.equal(dueStage(leaving(200, 1), now), 0);
  assert.equal(dueStage(leaving(120, 1), now), 2);
  assert.equal(dueStage(leaving(60, 2), now), 0);
  // A trip added late jumps straight to the last check.
  assert.equal(dueStage(leaving(60), now), 2);
  assert.equal(dueStage(leaving(-200), now), 0); // flight already left
});

function flight(from: string, to: string, dep: string, arr: string, status = "Expected", arrTime = arr): Flight {
  const end = (iata: string, s: string, time: string) => ({
    iata, name: iata, city: "", countryCode: "IN", lat: null, lng: null, terminal: null, time, scheduledTime: s,
  });
  return { number: "6E123", airline: "IndiGo", status, departure: end(from, dep, dep), arrival: end(to, arr, arrTime), isInternational: false };
}

test("picks the leg at the trip's airport", () => {
  const legs = [flight("DEL", "BLR", at(0), at(160)), flight("BLR", "MAA", at(200), at(260))];
  assert.equal(pickLeg(legs, landing(160))?.departure.iata, "DEL");
  assert.equal(pickLeg(legs, { ...leaving(50), flight_time: at(200) })?.arrival.iata, "MAA");
  assert.equal(pickLeg(legs, { ...landing(160), airport_iata: "BOM" }), null);
});

test("reads the latest time, cancellations and missing flights", () => {
  const trip = landing(160);
  assert.deepEqual(checkResult([flight("DEL", "BLR", at(0), at(160), "Delayed", at(200))], trip), { status: "ok", flightTime: at(200) });
  assert.deepEqual(checkResult([flight("DEL", "BLR", at(0), at(160), "Canceled")], trip), { status: "cancelled", flightTime: null });
  assert.equal(checkResult([flight("DEL", "BLR", at(0), at(160), "CanceledUncertain")], trip).status, "ok");
  assert.equal(checkResult([], trip).status, "unknown");
});

test("a hand-typed trip is linked to a found flight only near the typed time", () => {
  const trip = { ...leaving(300), flight_time: at(450) };
  const near = flight("BLR", "DEL", at(500), at(650));
  const far = flight("BLR", "DEL", at(800), at(950));
  assert.equal(matchesTypedFlight([near], trip), true);
  assert.equal(matchesTypedFlight([far], trip), false);
  assert.equal(matchesTypedFlight([flight("MAA", "DEL", at(450), at(600))], trip), false);
  assert.equal(matchesTypedFlight([], trip), false);
});
