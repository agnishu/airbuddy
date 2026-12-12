import assert from "node:assert/strict";
import { test } from "node:test";
import { analyticsConfig, errorMessage, parseDays, parseReferrers, visitTotals } from "./siteVisits.ts";

test("analytics are off until the token is set; ids default to this project", () => {
  assert.equal(analyticsConfig({}), null);
  assert.equal(analyticsConfig({ VERCEL_ANALYTICS_TOKEN: "  " }), null);
  const c = analyticsConfig({ VERCEL_ANALYTICS_TOKEN: "t" });
  assert.equal(c?.projectId, "prj_wALhKQX6XJNCKX2mG7nOgWa8qNAK");
  assert.equal(analyticsConfig({ VERCEL_ANALYTICS_TOKEN: "t", VERCEL_ANALYTICS_PROJECT_ID: "prj_x" })?.projectId, "prj_x");
});

test("daily rows from Vercel (real response shape)", () => {
  const json = {
    version: 1,
    data: [
      { timestamp: "2026-12-11T00:00:00.000Z", visitors: 22, pageviews: 56 },
      { timestamp: "2026-12-10T00:00:00.000Z", visitors: 39, pageviews: 91 },
      { timestamp: "bad", visitors: 1, pageviews: 1 },
    ],
  };
  assert.deepEqual(parseDays(json), [
    { day: "2026-12-10", visitors: 39, pageviews: 91 },
    { day: "2026-12-11", visitors: 22, pageviews: 56 },
  ]);
  assert.deepEqual(parseDays({ error: "x" }), []);
});

test("referrers: own site dropped, direct visits named, busiest first", () => {
  const json = {
    data: [
      { referrerHostname: "l.instagram.com", visitors: 3 },
      { referrerHostname: "", visitors: 87 },
      { referrerHostname: "airbuddy.co.in", visitors: 50 },
      { referrerHostname: "www.airbuddy.co.in", visitors: 5 },
    ],
  };
  const r = parseReferrers(json);
  assert.equal(r.length, 2);
  assert.ok(r[0].host.startsWith("Direct"));
  assert.deepEqual(r[1], { host: "l.instagram.com", visitors: 3 });
});

test("totals: today is the last day, week the last 7", () => {
  const days = Array.from({ length: 10 }, (_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, "0")}`, visitors: 1, pageviews: 2 }));
  const t = visitTotals(days);
  assert.deepEqual(t.today, { visitors: 1, pageviews: 2 });
  assert.deepEqual(t.week, { visitors: 7, pageviews: 14 });
  assert.deepEqual(t.month, { visitors: 10, pageviews: 20 });
});

test("token problems explain what to do", () => {
  assert.match(errorMessage(403), /VERCEL_ANALYTICS_TOKEN/);
  assert.match(errorMessage(500), /500/);
});
