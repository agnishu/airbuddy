import assert from "node:assert/strict";
import { test } from "node:test";
import { errorText, looksLikeKeyProblem } from "./errorText.ts";

test("takes the service name from the [tag]", () => {
  assert.deepEqual(errorText(["[places] autocomplete failed:", "HTTP 403"]), {
    source: "places",
    message: "autocomplete failed: HTTP 403",
  });
});

test("objects and errors become text", () => {
  assert.deepEqual(errorText(["[verifynow] send failed: HTTP 401", { responseCode: 800 }]).message, 'send failed: HTTP 401 {"responseCode":800}');
  assert.deepEqual(errorText([new Error("boom")]), { source: "app", message: "boom" });
});

test("long messages are cut", () => {
  assert.equal(errorText(["x".repeat(5000)]).message.length, 1000);
});

test("spots key and account problems", () => {
  assert.ok(looksLikeKeyProblem("AeroDataBox returned HTTP 403 for 6E1 on 2026-12-03"));
  assert.ok(looksLikeKeyProblem("Google reverse geocode: REQUEST_DENIED This API key is not authorized"));
  assert.ok(!looksLikeKeyProblem("AeroDataBox returned HTTP 429 for 6E1 on 2026-12-03"));
});
