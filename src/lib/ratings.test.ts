import { test } from "node:test";
import assert from "node:assert/strict";
import { dueForCard, parseRating, ratingSummary, type RideToRate } from "./ratings.ts";

function form(entries: [string, string][]) {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
}

test("rating summary shows only from 2 rides", () => {
  assert.equal(ratingSummary(null), null);
  assert.equal(ratingSummary({ rides: 1, up: 1, tags: [] }), null);
  assert.equal(ratingSummary({ rides: 4, up: 3, tags: ["On time"] }), "Shared 4 rides · 3 👍");
});

test("the card shows about 3 hours after pickup", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const ride = (pickup: string): RideToRate => ({
    request_id: pickup, partner_first_name: "Bela", partner_photo_url: null, pickup_at: pickup, direction: "to_airport", airport_iata: "BLR",
  });
  const due = dueForCard([ride("2026-12-10T08:30:00Z"), ride("2026-12-10T10:00:00Z")], now);
  assert.deepEqual(due.map((r) => r.request_id), ["2026-12-10T08:30:00Z"]);
});

test("reading the rating form", () => {
  assert.deepEqual(parseRating(form([])), { error: "Choose if you shared the ride." });
  assert.deepEqual(parseRating(form([["shared", "yes"]])), { error: "Choose thumbs up or down." });
  assert.deepEqual(
    parseRating(form([["shared", "yes"], ["thumb", "up"], ["tags", "Friendly"], ["tags", "On time"], ["tags", "Made up"], ["comment", "  great  "]])),
    { shared: "yes", thumbsUp: true, tags: ["On time", "Friendly"], comment: "great" },
  );
  // Tags only go with a thumbs up; no-shows have no thumb.
  assert.deepEqual(parseRating(form([["shared", "yes"], ["thumb", "down"], ["tags", "Friendly"]])), { shared: "yes", thumbsUp: false, tags: [], comment: null });
  assert.deepEqual(parseRating(form([["shared", "no_show"], ["thumb", "up"], ["comment", "never came"]])), { shared: "no_show", thumbsUp: null, tags: [], comment: "never came" });
  assert.ok("error" in parseRating(form([["shared", "no"], ["comment", "x".repeat(501)]])));
});
