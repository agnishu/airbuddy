import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { searchAirports, type AirportRow } from "./airportSearch.ts";

const rows = JSON.parse(readFileSync(new URL("./airports.json", import.meta.url), "utf8")) as AirportRow[];
const codes = (q: string) => searchAirports(rows, q).map((a) => a.iata);

test("finds airports by today's and old city names", () => {
  assert.equal(codes("Bengaluru")[0], "BLR");
  assert.equal(codes("bangalore")[0], "BLR");
  assert.equal(codes("Mumbai")[0], "BOM");
  assert.equal(codes("bombay")[0], "BOM");
  assert.equal(codes("Chennai")[0], "MAA");
  assert.equal(codes("Kochi")[0], "COK");
  assert.equal(codes("Delhi")[0], "DEL");
  assert.equal(codes("Hyderabad")[0], "HYD");
});

test("finds airports by code and by airport name", () => {
  assert.equal(codes("blr")[0], "BLR");
  assert.equal(codes("kempegowda")[0], "BLR");
  assert.equal(codes("dubai")[0], "DXB");
  assert.ok(codes("goa").includes("GOI") && codes("goa").includes("GOX"));
});

test("short queries return nothing", () => {
  assert.deepEqual(codes("b"), []);
});
