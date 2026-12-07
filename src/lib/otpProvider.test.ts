import assert from "node:assert/strict";
import { test } from "node:test";
import { isProviderConfigured, parseOtpProvider, readVerificationId, storedVerificationId } from "./otpProvider.ts";

test("only the two known SMS services are accepted", () => {
  assert.equal(parseOtpProvider("twofactor"), "twofactor");
  assert.equal(parseOtpProvider("verifynow"), "verifynow");
  assert.equal(parseOtpProvider("msg91"), null);
  assert.equal(parseOtpProvider(undefined), null);
});

test("a code is checked by the service that sent it", () => {
  assert.deepEqual(readVerificationId(storedVerificationId("twofactor", "abc-123")), { provider: "twofactor", id: "abc-123" });
  assert.deepEqual(readVerificationId(storedVerificationId("verifynow", "4821733")), { provider: "verifynow", id: "4821733" });
  // Codes sent before the switch existed are VerifyNow's.
  assert.deepEqual(readVerificationId("4821733"), { provider: "verifynow", id: "4821733" });
});

test("a service counts as set up only when all its settings are filled in", () => {
  assert.equal(isProviderConfigured("twofactor", { TWOFACTOR_API_KEY: " " }), false);
  assert.equal(isProviderConfigured("twofactor", { TWOFACTOR_API_KEY: "k" }), true);
  assert.equal(isProviderConfigured("verifynow", { VERIFYNOW_CUSTOMER_ID: "c" }), false);
});
