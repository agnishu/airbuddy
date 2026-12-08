import assert from "node:assert/strict";
import { test } from "node:test";
import { checkConfig } from "./configCheck.ts";
import { parseLimitName, parseLimitValue, resolveLimit, settingKey } from "./limits.ts";

test("a limit saved on the dashboard wins, then Vercel, then the built-in default", () => {
  const env = { FLIGHT_LOOKUPS_PER_MONTH: "2400" };
  assert.deepEqual(resolveLimit("flight_lookups_monthly", "5000", env), { value: 5000, source: "dashboard" });
  assert.deepEqual(resolveLimit("flight_lookups_monthly", null, env), { value: 2400, source: "vercel" });
  assert.deepEqual(resolveLimit("flight_lookups_monthly", null, {}), { value: 180, source: "default" });
  assert.deepEqual(resolveLimit("otp_daily", undefined, {}), { value: 500, source: "default" });
  assert.deepEqual(resolveLimit("id_checks_per_rider_daily", undefined, {}), { value: 3, source: "default" });
});

test("a broken saved value or Vercel value is ignored rather than switching the limit off", () => {
  assert.deepEqual(resolveLimit("otp_daily", "abc", { OTP_DAILY_LIMIT: "800" }), { value: 800, source: "vercel" });
  assert.deepEqual(resolveLimit("otp_daily", "0", {}), { value: 500, source: "default" });
  assert.deepEqual(resolveLimit("otp_daily", "-5", { OTP_DAILY_LIMIT: "0" }), { value: 500, source: "default" });
});

test("only whole numbers from 1 up to the limit's maximum can be saved", () => {
  assert.equal(parseLimitValue("flight_lookups_monthly", "2,400"), 2400);
  assert.equal(parseLimitValue("flight_lookups_monthly", " 2400 "), 2400);
  assert.equal(parseLimitValue("flight_lookups_monthly", "0"), null);
  assert.equal(parseLimitValue("flight_lookups_monthly", "12.5"), null);
  assert.equal(parseLimitValue("flight_lookups_monthly", "1e9"), null);
  assert.equal(parseLimitValue("id_checks_per_rider_daily", "101"), null);
  assert.equal(parseLimitValue("otp_daily", null), null);
});

test("only known limits can be changed, each under its own settings key", () => {
  assert.equal(parseLimitName("otp_daily"), "otp_daily");
  assert.equal(parseLimitName("otp_provider"), null);
  assert.equal(parseLimitName(undefined), null);
  assert.equal(settingKey("otp_daily"), "limit:otp_daily");
});

test("the settings check reports the limit actually in use", () => {
  const env = { RAPIDAPI_KEY: "k", FLIGHT_LOOKUPS_PER_MONTH: "180" };
  const flight = checkConfig(env, { limits: { flight_lookups_monthly: { value: 2400, source: "dashboard" } } }).find((c) => c.area === "Flights");
  assert.equal(flight?.status, "ok");
  assert.match(flight!.note, /2400 lookups a month, set on this page/);
  const low = checkConfig(env).find((c) => c.area === "Flights");
  assert.equal(low?.status, "warn");
  assert.match(low!.note, /under Limits above/);
});
