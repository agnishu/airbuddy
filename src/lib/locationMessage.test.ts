import { test } from "node:test";
import assert from "node:assert/strict";
import { latestLocation, locationMessage, parseLocation } from "./locationMessage.ts";

test("a pin with an address reads back", () => {
  const body = locationMessage(12.9784123, 77.6408, "  12th Main Rd,\n Indiranagar ");
  assert.equal(body, "📍 My location: 12th Main Rd, Indiranagar\nhttps://maps.google.com/?q=12.97841,77.64080");
  assert.deepEqual(parseLocation(body), { lat: 12.97841, lng: 77.6408, address: "12th Main Rd, Indiranagar" });
});

test("a pin without an address reads back", () => {
  assert.deepEqual(parseLocation(locationMessage(-33.9, 151.2)), { lat: -33.9, lng: 151.2, address: null });
});

test("ordinary messages and look-alikes aren't pins", () => {
  assert.equal(parseLocation("Where exactly are you?"), null);
  assert.equal(parseLocation("see https://maps.google.com/?q=12.9,77.6"), null);
  assert.equal(parseLocation("📍 My location\nhttps://evil.example/?q=12.9,77.6"), null);
  assert.equal(parseLocation("📍 My location\nhttps://maps.google.com/?q=99.1,77.6"), null);
});

test("latest pin from the right rider", () => {
  const msgs = [
    { sender_id: "a", kind: "text", body: locationMessage(1, 2, "old") },
    { sender_id: "b", kind: "text", body: locationMessage(3, 4, "mine") },
    { sender_id: "a", kind: "text", body: locationMessage(5, 6, "new") },
    { sender_id: "a", kind: "text", body: "Sounds good!" },
  ];
  assert.equal(latestLocation(msgs, (id) => id === "a")?.address, "new");
  assert.equal(latestLocation(msgs, (id) => id === "c"), null);
  assert.equal(latestLocation(msgs, (id) => id !== "a")?.address, "mine");
});
