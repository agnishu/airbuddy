import { test } from "node:test";
import assert from "node:assert/strict";
import { partyLabel } from "./party.ts";

test("party label", () => {
  assert.equal(partyLabel(1, 1), "Travelling alone · 1 check-in bag");
  assert.equal(partyLabel(2, 0), "2 people · no check-in bags");
  assert.equal(partyLabel(1, 3), "Travelling alone · 3 check-in bags");
});
