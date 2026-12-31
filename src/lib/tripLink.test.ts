import { test } from "node:test";
import assert from "node:assert/strict";
import { inviteText, newTripHref, readTripStart } from "./tripLink.ts";

test("a trip link carries direction, airport, date and invite", () => {
  assert.equal(newTripHref({}), "/trips/new");
  assert.equal(
    newTripHref({ direction: "from_airport", airport: "blr", date: "2027-01-03", invite: "11111111-2222-3333-4444-555555555555" }),
    "/trips/new?dir=from_airport&airport=BLR&date=2027-01-03&invite=11111111-2222-3333-4444-555555555555",
  );
});

test("reading a trip link drops bad or past values", () => {
  const today = "2027-01-02";
  assert.deepEqual(readTripStart({ dir: "to_airport", airport: "del", date: "2027-01-05" }, today), {
    direction: "to_airport",
    airport: "DEL",
    date: "2027-01-05",
    invite: undefined,
  });
  assert.deepEqual(readTripStart({ dir: "sideways", airport: "DELHI", date: "2027-01-01", invite: "x" }, today), {
    direction: undefined,
    airport: undefined,
    date: undefined,
    invite: undefined,
  });
  assert.equal(readTripStart({ date: ["2027-01-05"] }, today).date, undefined);
});

test("the invite message says where, when and the link", () => {
  assert.equal(
    inviteText({ direction: "to_airport", airport: "BLR", day: "Fri 3 Jan", time: "6:00 PM", area: "Indiranagar", url: "https://x/invite/1" }),
    "I'm going to BLR airport on Fri 3 Jan, leaving Indiranagar around 6:00 PM. Want to share the cab and split the fare? Add your trip on Airbuddy: https://x/invite/1",
  );
  assert.match(
    inviteText({ direction: "from_airport", airport: "BLR", day: "Fri 3 Jan", time: "6:00 PM", area: "HSR", url: "u" }),
    /^I'm landing at BLR on Fri 3 Jan and heading to HSR around 6:00 PM\./,
  );
});
