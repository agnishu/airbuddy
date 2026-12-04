import { test } from "node:test";
import assert from "node:assert/strict";
import { durationText, friendlyTime, INDIA_TIME_ZONE } from "./friendlyTime.ts";

const now = new Date("2026-12-04T11:00:00+05:30");

test("splits a time into a big clock, AM/PM and a friendly day, in India time", () => {
  const t = friendlyTime(new Date("2026-12-05T16:30:00+05:30"), now, INDIA_TIME_ZONE);
  assert.deepEqual(t, { clock: "4:30", period: "PM", day: "Sat 5 Dec", relative: "Tomorrow" });
});

test("today, yesterday and later days", () => {
  assert.equal(friendlyTime(new Date("2026-12-04T23:59:00+05:30"), now, INDIA_TIME_ZONE).relative, "Today");
  assert.equal(friendlyTime(new Date("2026-12-03T07:05:00+05:30"), now, INDIA_TIME_ZONE).relative, "Yesterday");
  const later = friendlyTime(new Date("2026-12-10T07:05:00+05:30"), now, INDIA_TIME_ZONE);
  assert.equal(later.relative, null);
  assert.equal(later.clock, "7:05");
  assert.equal(later.period, "AM");
  assert.equal(later.day, "Thu 10 Dec");
});

test("the day turns over at India midnight, not UTC midnight", () => {
  // 00:30 IST on the 5th is still the 4th in UTC.
  const t = friendlyTime(new Date("2026-12-05T00:30:00+05:30"), now, INDIA_TIME_ZONE);
  assert.equal(t.relative, "Tomorrow");
  assert.equal(t.clock, "12:30");
  assert.equal(t.period, "AM");
});

test("durations read naturally", () => {
  assert.equal(durationText(150), "2 h 30 min");
  assert.equal(durationText(45), "45 min");
  assert.equal(durationText(180), "3 h");
  assert.equal(durationText(-90), "1 h 30 min");
});
