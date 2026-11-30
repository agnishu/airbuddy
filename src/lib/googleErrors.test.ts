import assert from "node:assert/strict";
import { test } from "node:test";
import { googleErrorReason } from "./googleErrors.ts";

test("reads the reason from Google's error details", () => {
  const body = {
    error: {
      code: 403,
      message: "Places API (New) has not been used in project 123 before or it is disabled.",
      status: "PERMISSION_DENIED",
      details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "SERVICE_DISABLED" }],
    },
  };
  const r = googleErrorReason(body);
  assert.equal(r.reason, "SERVICE_DISABLED");
  assert.match(r.hint, /isn't enabled/);
});

test("falls back to the status, then UNKNOWN", () => {
  assert.equal(googleErrorReason({ error: { status: "INVALID_ARGUMENT" } }).reason, "INVALID_ARGUMENT");
  assert.equal(googleErrorReason(null).reason, "UNKNOWN");
});
