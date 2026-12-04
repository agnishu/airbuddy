import { test } from "node:test";
import assert from "node:assert/strict";
import { needsBiggerCar, partyLabel } from "./party.ts";

test("party label", () => {
  assert.equal(partyLabel(1, 1), "Travelling alone · 1 check-in bag");
  assert.equal(partyLabel(2, 0), "2 people · no check-in bags");
  assert.equal(partyLabel(1, 3), "Travelling alone · 3 check-in bags");
});

test("parties that don't fit a regular cab need a bigger car", () => {
  assert.equal(needsBiggerCar({ seats: 1, bags: 1 }, { seats: 2, bags: 3 }), false);
  assert.equal(needsBiggerCar({ seats: 2, bags: 1 }, { seats: 2, bags: 1 }), true);
  assert.equal(needsBiggerCar({ seats: 1, bags: 3 }, { seats: 1, bags: 2 }), true);
});
