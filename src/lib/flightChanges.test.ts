import { test } from "node:test";
import assert from "node:assert/strict";
import { flightBadge, minutesText, partnersToMention, timesNoLongerFit, type PartnerFlight } from "./flightChanges.ts";

test("minutes read naturally", () => {
  assert.equal(minutesText(50), "50 min");
  assert.equal(minutesText(-20), "20 min");
  assert.equal(minutesText(60), "1 hr");
  assert.equal(minutesText(130), "2 hr 10 min");
});

test("flight badge: delayed, earlier, cancelled or nothing", () => {
  const at = (h: string) => `2036-11-01T${h}:00+05:30`;
  assert.equal(flightBadge({ flight_time: at("19:00"), scheduled_time: null, cancelled: false }), null);
  assert.equal(flightBadge({ flight_time: at("19:03"), scheduled_time: at("19:00"), cancelled: false }), null);
  assert.deepEqual(flightBadge({ flight_time: at("19:50"), scheduled_time: at("19:00"), cancelled: false }), { tone: "late", text: "Delayed 50 min" });
  assert.deepEqual(flightBadge({ flight_time: at("18:40"), scheduled_time: at("19:00"), cancelled: false }), { tone: "early", text: "Earlier by 20 min" });
  assert.deepEqual(flightBadge({ flight_time: at("19:00"), scheduled_time: null, cancelled: true }), { tone: "cancelled", text: "Flight looks cancelled" });
});

const partner = (over: Partial<PartnerFlight>): PartnerFlight => ({
  request_id: "r", status: "accepted", first_name: "Bela", flight_number: "AI501",
  flight_time: "2036-11-01T19:00:00+05:30", scheduled_time: null, cancelled: false,
  ride_time: "2036-11-01T19:45:00+05:30", plan_time: null, minutes_apart: 10, ...over,
});

test("times no longer fit past an hour apart, or 30 minutes off an agreed plan after a change", () => {
  assert.equal(timesNoLongerFit(partner({})), false);
  assert.equal(timesNoLongerFit(partner({ minutes_apart: 61 })), true);
  assert.equal(timesNoLongerFit(partner({ minutes_apart: -90 })), true);
  // A plan made for 19:45 while Bela now lands late and is ready at 20:25.
  const late = { scheduled_time: "2036-11-01T19:00:00+05:30", flight_time: "2036-11-01T19:40:00+05:30", ride_time: "2036-11-01T20:25:00+05:30" };
  assert.equal(timesNoLongerFit(partner({ ...late, plan_time: "2036-11-01T19:45:00+05:30" })), true);
  assert.equal(timesNoLongerFit(partner({ ...late, plan_time: "2036-11-01T20:15:00+05:30" })), false);
  // Without a flight change, a plan the riders picked themselves is left alone.
  assert.equal(timesNoLongerFit(partner({ plan_time: "2036-11-01T21:00:00+05:30" })), false);
});

test("only buddies with something to say are mentioned", () => {
  const list = partnersToMention({
    flight_time: "", scheduled_time: null, cancelled: false, suggested_ride_time: null,
    partners: [partner({ request_id: "a" }), partner({ request_id: "b", cancelled: true }), partner({ request_id: "c", minutes_apart: 100 })],
  });
  assert.deepEqual(list.map((p) => p.request_id), ["b", "c"]);
  assert.deepEqual(partnersToMention(null), []);
});
