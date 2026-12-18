import assert from "node:assert/strict";
import { test } from "node:test";
import { friendlyError } from "./friendlyError.ts";

test("maps known database errors to plain words", () => {
  assert.equal(friendlyError("not a match"), "This rider's trip has changed, so you can't ask them any more.");
  assert.equal(friendlyError("request not found or expired"), "This request has run out or was withdrawn.");
  assert.match(friendlyError('duplicate key value violates unique constraint "match_requests_from_trip_id_to_trip_id_key"'), /already asked/);
  assert.equal(friendlyError("ride time has passed"), "This ride has already started, so you can't ask any more.");
});

test("passes through messages written for riders", () => {
  assert.equal(friendlyError("add a profile photo first, so your ride buddy can recognise you"), "Add a profile photo first, so your ride buddy can recognise you.");
});

test("hides technical errors", () => {
  assert.equal(friendlyError("new row violates row-level security policy for table \"messages\""), "Something went wrong. Please try again.");
  assert.equal(friendlyError(undefined), "Something went wrong. Please try again.");
});

test("explains the trip limits set by the database", () => {
  assert.equal(
    friendlyError("You can have up to 4 upcoming trips at a time. Cancel one you no longer need first."),
    "You can have up to 4 upcoming trips at a time. Cancel one you no longer need first.",
  );
  assert.equal(friendlyError("You've added a lot of trips today. Try again tomorrow."), "You've added a lot of trips today. Try again tomorrow.");
  assert.equal(friendlyError("Trips can be added up to 90 days ahead."), "Trips can be added up to 90 days ahead.");
});
