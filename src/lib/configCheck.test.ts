import assert from "node:assert/strict";
import { test } from "node:test";
import { checkConfig } from "./configCheck.ts";

const ready = {
  NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_SECRET_KEY: "sb_secret_abc123",
  VERIFYNOW_CUSTOMER_ID: "C-1",
  VERIFYNOW_PASSWORD: "hunter2",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4",
  TURNSTILE_SECRET_KEY: "0x4secret",
  RAPIDAPI_KEY: "rapid-secret",
  FLIGHT_LOOKUPS_PER_MONTH: "2400",
  GOOGLE_MAPS_API_KEY: "AIza-secret",
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "B",
  VAPID_PRIVATE_KEY: "vapid-secret",
  CRON_SECRET: "cron-secret",
  NEXT_PUBLIC_SITE_URL: "https://airbuddy.co.in",
  VERCEL_PROJECT_PRODUCTION_URL: "airbuddy.co.in",
  NEXT_PUBLIC_SUPPORT_EMAIL: "help@example.com",
  NEXT_PUBLIC_GRIEVANCE_OFFICER: "Asha Rao",
  NEXT_PUBLIC_UPI_ID: "x@upi",
  NEXT_PUBLIC_OLA_XAPP_TOKEN: "ola",
};

const problems = (env: Record<string, string | undefined>) => checkConfig(env).filter((c) => c.status !== "ok");

test("a launch-ready setup has nothing to fix", () => {
  assert.deepEqual(problems(ready), []);
});

test("flags test login numbers without showing them", () => {
  const [p] = problems({ ...ready, OTP_TEST_NUMBERS: "9999999999:123456" });
  assert.equal(p.setting, "OTP_TEST_NUMBERS");
  assert.match(p.note, /1 test number/);
  assert.doesNotMatch(p.note, /9999999999|123456/);
});

test("flags the free-plan flight limit, including when it isn't set", () => {
  assert.equal(problems({ ...ready, FLIGHT_LOOKUPS_PER_MONTH: "200" })[0].setting, "FLIGHT_LOOKUPS_PER_MONTH");
  assert.equal(problems({ ...ready, FLIGHT_LOOKUPS_PER_MONTH: undefined })[0].setting, "FLIGHT_LOOKUPS_PER_MONTH");
});

test("missing keys are errors and come first", () => {
  const list = problems({ ...ready, RAPIDAPI_KEY: "", NEXT_PUBLIC_UPI_ID: undefined });
  assert.deepEqual(list.map((c) => [c.setting, c.status]), [["RAPIDAPI_KEY", "error"], ["NEXT_PUBLIC_UPI_ID", "warn"]]);
});

test("half-set bot check and an old site address are caught", () => {
  assert.equal(problems({ ...ready, NEXT_PUBLIC_TURNSTILE_SITE_KEY: "" })[0].status, "error");
  assert.match(problems({ ...ready, NEXT_PUBLIC_SITE_URL: "https://airbuddy-theta.vercel.app" })[0].note, /old address/);
});

test("never shows a secret value", () => {
  const text = JSON.stringify(checkConfig(ready));
  for (const secret of ["sb_secret_abc123", "hunter2", "0x4secret", "rapid-secret", "AIza-secret", "vapid-secret", "cron-secret"]) {
    assert.ok(!text.includes(secret), secret);
  }
});

test("asks for the Grievance Officer's name the law requires", () => {
  const [p] = problems({ ...ready, NEXT_PUBLIC_GRIEVANCE_OFFICER: undefined });
  assert.equal(p.setting, "NEXT_PUBLIC_GRIEVANCE_OFFICER");
});

test("only the SMS service picked for login codes must be set up", () => {
  // VerifyNow in use, 2Factor not set: fine.
  assert.deepEqual(problems(ready), []);
  // Switched to 2Factor without its key: an error naming the setting to add.
  const [p] = checkConfig(ready, { otpProvider: "twofactor" }).filter((c) => c.status !== "ok");
  assert.equal(p.setting, "TWOFACTOR_API_KEY");
  assert.equal(p.status, "error");
  // 2Factor set up and in use, VerifyNow keys gone: still fine.
  const twoFactorOnly = { ...ready, VERIFYNOW_CUSTOMER_ID: "", VERIFYNOW_PASSWORD: "", TWOFACTOR_API_KEY: "2f-secret" };
  assert.deepEqual(checkConfig(twoFactorOnly, { otpProvider: "twofactor" }).filter((c) => c.status !== "ok"), []);
  assert.ok(!JSON.stringify(checkConfig(twoFactorOnly, { otpProvider: "twofactor" })).includes("2f-secret"));
});

test("DigiLocker ID check needs both settings or neither", () => {
  assert.equal(problems({ ...ready, EKYC_CUSTOMER_ID: "x" })[0].setting, "EKYC_API_KEY");
  assert.equal(problems({ ...ready, EKYC_CUSTOMER_ID: "x", EKYC_API_KEY: "y" }).length, 0);
});
