import { test } from "node:test";
import assert from "node:assert/strict";
import { flightKey, isFresh, riderCacheMinutes } from "./flightCache.ts";

test("one cache key per flight however it is typed", () => {
  for (const typed of ["6E123", "6e 123", "6E-0123", " 6E 0123 "]) assert.equal(flightKey(typed), "6E123");
  assert.equal(flightKey("AI0505"), "AI505");
  assert.equal(flightKey("UK811"), "UK811");
  assert.equal(flightKey("IGO0123"), "IGO123");
  assert.equal(flightKey("AI0"), "AI0");
  assert.equal(flightKey("AI1007A"), "AI1007A");
  assert.equal(flightKey("6E100"), "6E100", "zeros inside the number stay");
});

test("far-off flights reuse a lookup for longer", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  assert.equal(riderCacheMinutes("2026-12-05", now), 360);
  assert.equal(riderCacheMinutes("2026-12-06", now), 720);
  assert.equal(riderCacheMinutes("2026-12-07", now), 720);
  assert.equal(riderCacheMinutes("2026-12-08", now), 1440);
  assert.equal(riderCacheMinutes("2026-12-04", now), 360, "yesterday's date (other time zones) stays short");
});

test("freshness", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  assert.equal(isFresh("2026-12-05T09:40:00Z", 30, now), true);
  assert.equal(isFresh("2026-12-05T09:30:00Z", 30, now), false);
});
