import assert from "node:assert/strict";
import { test } from "node:test";
import { isAdminLogin } from "./admin.ts";

// `phone` is the verified number from phone_logins; `email` is the login's own address.
const phoneUser = { email: "919876543210@phone.airbuddy.app", phone: "9876543210" };
const googleUser = { email: "Owner@Gmail.com", phone: null };

test("matches a mobile number in any common format", () => {
  assert.ok(isAdminLogin(phoneUser, "98765 43210"));
  assert.ok(isAdminLogin(phoneUser, "owner@gmail.com, +91 9876543210"));
  assert.ok(isAdminLogin({ phone: "+919876543210" }, "9876543210"));
});

test("matches a Google email, ignoring case", () => {
  assert.ok(isAdminLogin(googleUser, "9876543210,owner@gmail.com"));
});

test("nobody is admin when the setting is empty or doesn't match", () => {
  assert.ok(!isAdminLogin(phoneUser, undefined));
  assert.ok(!isAdminLogin(phoneUser, ""));
  assert.ok(!isAdminLogin(phoneUser, "9876543211"));
  assert.ok(!isAdminLogin(googleUser, "someone@gmail.com"));
  assert.ok(!isAdminLogin(null, "9876543210"));
});

test("a phone login's stand-in email can't be used to sneak in", () => {
  // The stand-in address is never typed into ADMIN_LOGINS, but even if it were, the number must match.
  assert.ok(!isAdminLogin({ email: "919876543210@phone.airbuddy.app", phone: null }, "9876543210"));
});

test("a login with no verified number is not admin, whatever its profile data says", () => {
  // Riders can write any phone into their own user_metadata from the browser, so only the
  // verified number (phone_logins) is passed in. Without one, a number entry never matches.
  assert.ok(!isAdminLogin({ email: "someone@gmail.com", phone: null }, "9876543210"));
  assert.ok(!isAdminLogin({ email: "someone@gmail.com" }, "9876543210"));
});
