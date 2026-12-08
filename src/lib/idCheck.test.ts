import { test } from "node:test";
import assert from "node:assert/strict";
import { changeNote, idGender, readIdDetails, readLink, readStatus, shapeOf, tidyName } from "./idCheck.ts";

test("reads the DigiLocker link from a nested answer", () => {
  const body = { api_status: "SUCCESS", api_data: { response_code: 200, api_data: { url: "https://digilocker.gov.in/x?y=1", reference_id: 12345, redirect_url: "https://airbuddy.co.in/profile/verify-id" } } };
  assert.deepEqual(readLink(body), { url: "https://digilocker.gov.in/x?y=1", reference: "12345" });
  assert.equal(readLink({ api_status: "FAILED" }), null);
  // The end-to-end tests' stand-in DigiLocker runs on plain http on this machine; nothing else may.
  assert.deepEqual(readLink({ url: "http://127.0.0.1:4010/digilocker/consent?ref=1", reference_id: "1" }), { url: "http://127.0.0.1:4010/digilocker/consent?ref=1", reference: "1" });
  assert.equal(readLink({ url: "http://evil.example/x", reference_id: "1" }), null);
});

test("status skips the envelope's SUCCESS", () => {
  assert.equal(readStatus({ api_status: "SUCCESS", api_data: { status: "authenticated" } }), "AUTHENTICATED");
  assert.equal(readStatus({ status: "SUCCESS", data: { status: "PENDING" } }), "PENDING");
  assert.equal(readStatus({ status: "SUCCESS" }), null);
});

test("Aadhaar genders", () => {
  assert.equal(idGender("F"), "female");
  assert.equal(idGender("Male"), "male");
  assert.equal(idGender("T"), "other");
  assert.equal(idGender(""), null);
});

test("names are tidied, not rewritten", () => {
  assert.equal(tidyName("RAHUL  KUMAR SHARMA"), "Rahul Kumar Sharma");
  assert.equal(tidyName("priya d'souza"), "Priya D'Souza");
  assert.equal(tidyName("Anand McKenzie"), "Anand McKenzie");
  assert.equal(tidyName("  "), null);
});

test("name and gender come from the same part of the answer", () => {
  const body = { api_data: { company_name: "Airbuddy", api_data: { name: "ASHA RAO", gender: "F", dob: "01-01-1990", uid: "xxxxxxxx1234" } } };
  assert.deepEqual(readIdDetails(body), { name: "Asha Rao", gender: "female" });
  assert.equal(readIdDetails({ name: "X" }), null);
});

test("shape never includes values", () => {
  assert.deepEqual(shapeOf({ name: "ASHA", n: 1, a: [{ x: "y" }] }), { name: "string", n: "number", a: [{ x: "string" }] });
});

test("change note", () => {
  assert.equal(changeNote({ name: "Asha Rao", gender: "female", nameChanged: true, genderChanged: false }), "We've updated your name to Asha Rao, to match your ID.");
  assert.equal(changeNote({ name: "A", gender: "male", nameChanged: false, genderChanged: false }), null);
});
