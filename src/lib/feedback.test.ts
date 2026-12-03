import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanFeedback, deviceSummary } from "./feedback.ts";

test("accepts a problem report and trims it", () => {
  assert.deepEqual(cleanFeedback({ kind: "problem", message: "  Map won't load  ", page: "/trips/new", device: "UA" }), {
    kind: "problem",
    message: "Map won't load",
    page: "/trips/new",
    device: "UA",
  });
});

test("refuses an unknown kind or an empty message", () => {
  assert.deepEqual(cleanFeedback({ kind: "spam", message: "hi", page: null, device: null }), { error: "kind" });
  assert.deepEqual(cleanFeedback({ kind: "idea", message: "   ", page: null, device: null }), { error: "message" });
});

test("keeps only in-app paths and cuts long messages", () => {
  const r = cleanFeedback({ kind: "idea", message: "x".repeat(3000), page: "https://evil.example", device: "" });
  assert.ok(!("error" in r));
  assert.equal(r.page, null);
  assert.equal(r.device, null);
  assert.equal(r.message.length, 2000);
});

test("names the phone and browser", () => {
  assert.equal(
    deviceSummary("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"),
    "Android · Chrome",
  );
  assert.equal(
    deviceSummary("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"),
    "iPhone · Safari",
  );
  assert.equal(deviceSummary(null), "");
});
