import assert from "node:assert/strict";
import { test } from "node:test";
import { attentionItems, indiaDate, sumStats } from "./adminSummary.ts";

const now = new Date("2026-12-03T10:00:00Z"); // 15:30 in India
const base = { config: [], errors: [], newProblems: 0, newIdeas: 0, reportsToReview: 0, smsToday: 0, smsLimit: 500, flightsMonth: 0, flightLimit: 2400, jobs: [], now };

test("days are counted in India time", () => {
  assert.equal(indiaDate(new Date("2026-12-02T19:00:00Z")), "2026-12-03"); // 00:30 IST
  const { get } = sumStats(
    [
      { day: "2026-12-03", metric: "trips", count: 2 },
      { day: "2026-11-28", metric: "trips", count: 3 },
      { day: "2026-11-10", metric: "trips", count: 5 },
      { day: "2026-10-01", metric: "trips", count: 7 },
    ],
    now,
  );
  assert.deepEqual(get("trips"), { today: 2, week: 5, month: 10 });
  assert.deepEqual(get("signups"), { today: 0, week: 0, month: 0 });
});

test("all quiet means nothing to show", () => {
  assert.deepEqual(attentionItems(base), []);
});

test("a refused API key names the setting to check", () => {
  const items = attentionItems({
    ...base,
    errors: [{ source: "flights", message: "AeroDataBox returned HTTP 403 for 6E1 on 2026-12-03", created_at: "2026-12-03T09:00:00Z" }],
  });
  assert.deepEqual(items, [{ level: "error", text: "Flight lookup (AeroDataBox) is being refused: check RAPIDAPI_KEY", href: "#errors" }]);
});

test("limits warn at 80% and errors come before warnings", () => {
  const items = attentionItems({ ...base, flightsMonth: 2000, newProblems: 1, smsToday: 500 });
  assert.deepEqual(
    items.map((i) => i.level + ": " + i.text),
    ["error: SMS codes: 500 of 500 used in 24 hours", "warn: Flight lookups: 2000 of 2400 used this month", "warn: 1 new problem report from riders"],
  );
});

test("a stalled or failed background job is flagged", () => {
  const items = attentionItems({
    ...base,
    jobs: [
      { job: "flight-check", last_run: "2026-12-03T07:00:00Z", last_status: "succeeded" },
      { job: "purge-old-trips", last_run: "2026-12-02T21:30:00Z", last_status: "failed" },
    ],
  });
  assert.deepEqual(items.map((i) => i.text), ['Background job "purge-old-trips" failed last time', 'Background job "flight-check" hasn\'t run recently']);
});

test("open safety reports come first, as reports to review", () => {
  const [first] = attentionItems({ ...base, reportsToReview: 2, newProblems: 1 });
  assert.deepEqual(first, { level: "error", text: "2 safety reports to review", href: "#safety" });
});
