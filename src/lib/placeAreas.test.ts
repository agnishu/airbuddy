import assert from "node:assert/strict";
import { test } from "node:test";
import { areaCandidates } from "./placeAreas.ts";

test("neighbourhood first, then finer and coarser names, no repeats", () => {
  const components = [
    { name: "12th Main Rd", types: ["route"] },
    { name: "HAL 2nd Stage", types: ["sublocality_level_2", "sublocality", "political"] },
    { name: "Indiranagar", types: ["sublocality_level_1", "sublocality", "political"] },
    { name: "Bengaluru", types: ["locality", "political"] },
    { name: "bengaluru", types: ["locality", "political"] },
  ];
  assert.deepEqual(areaCandidates(components), ["Indiranagar", "HAL 2nd Stage", "Bengaluru"]);
});

test("no area types gives no suggestions", () => {
  assert.deepEqual(areaCandidates([{ name: "560038", types: ["postal_code"] }]), []);
});

import { osmAreaCandidates, osmShortAddress } from "./placeAreas.ts";

const osm = {
  road: "12th Main Road",
  neighbourhood: "HAL 2nd Stage",
  suburb: "Indiranagar",
  city: "Bengaluru",
  state: "Karnataka",
  postcode: "560038",
};

test("OpenStreetMap areas: most local first", () => {
  assert.deepEqual(osmAreaCandidates(osm), ["HAL 2nd Stage", "Indiranagar", "Bengaluru"]);
  assert.deepEqual(osmAreaCandidates(undefined), []);
});

test("OpenStreetMap short address", () => {
  assert.equal(osmShortAddress(osm, "x"), "12th Main Road, HAL 2nd Stage, Indiranagar, Bengaluru");
  assert.equal(osmShortAddress({ state: "Karnataka" }, "Somewhere, Karnataka, India"), "Somewhere, Karnataka, India");
});
