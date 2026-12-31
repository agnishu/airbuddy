import { test } from "node:test";
import assert from "node:assert/strict";
import { boardKey, boardLegs, searchBoard, topPlaces, filterBoard, halfOf, halfWindow, parseBoard, slotAt, stillRelevant } from "./flightBoard.ts";

const end = (iata: string, city: string, local: string, utc: string, terminal?: string) => ({
  airport: { iata, municipalityName: city, name: `${city} airport` },
  scheduledTime: { local, utc },
  ...(terminal ? { terminal } : {}),
});

const blrDel = {
  number: "6E 2131",
  status: "Expected",
  codeshareStatus: "IsOperator",
  isCargo: false,
  airline: { name: "IndiGo", iata: "6E" },
  departure: end("BLR", "Bengaluru", "2026-12-17 10:00+05:30", "2026-12-17 04:30Z", "1"),
  arrival: end("DEL", "Delhi", "2026-12-17 12:45+05:30", "2026-12-17 07:15Z"),
};

test("departures board: operating flight with its codeshares, no cargo", () => {
  const payload = {
    departures: [
      blrDel,
      { ...blrDel, number: "QR 4774", codeshareStatus: "IsCodeshared", airline: { name: "Qatar Airways", iata: "QR" } },
      { ...blrDel, number: "FX 1", isCargo: true },
      {
        ...blrDel,
        number: "AI 505",
        status: "Canceled",
        airline: { name: "Air India", iata: "AI" },
        departure: end("BLR", "Bengaluru", "2026-12-17 06:10+05:30", "2026-12-17 00:40Z", "2"),
        arrival: end("BOM", "Mumbai", "2026-12-17 07:50+05:30", "2026-12-17 02:20Z"),
      },
    ],
  };
  const rows = parseBoard(payload, "to_airport");
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => [r.number, r.time, r.place, r.placeIata, r.flightDate, r.cancelled, r.alsoAs.join()]),
    [
      ["AI505", "06:10", "Mumbai", "BOM", "2026-12-17", true, ""],
      ["6E2131", "10:00", "Delhi", "DEL", "2026-12-17", false, "QR4774"],
    ],
  );
  assert.equal(rows[1].terminal, "1");
  assert.equal(rows[1].airlineCode, "6E");
});

test("arrivals board: time is landing time, date is the day it took off", () => {
  const overnight = {
    ...blrDel,
    number: "BA 119",
    airline: { name: "British Airways", iata: "BA" },
    departure: end("LHR", "London", "2026-12-16 21:00+00:00", "2026-12-16 21:00Z"),
    arrival: end("BLR", "Bengaluru", "2026-12-17 11:45+05:30", "2026-12-17 06:15Z", "2"),
  };
  const [row] = parseBoard({ arrivals: [overnight] }, "from_airport");
  assert.equal(row.time, "11:45");
  assert.equal(row.place, "London");
  assert.equal(row.flightDate, "2026-12-16");
  assert.deepEqual(parseBoard({ departures: [overnight] }, "from_airport"), []);
  assert.deepEqual(parseBoard(null, "to_airport"), []);
});

test("two airlines from the same city at the same minute both show", () => {
  // 31 Dec 2026: Air India AI2515 and IndiGo 6E846 both landed from Delhi at 00:55; AI2515 was lost.
  const at = (number: string, name: string, iata: string, status?: string) => ({
    ...blrDel,
    number,
    ...(status ? { codeshareStatus: status } : {}),
    airline: { name, iata },
    departure: end("DEL", "Delhi", "2026-12-30 22:00+05:30", "2026-12-30 16:30Z", "3"),
    arrival: end("BLR", "Bengaluru", "2026-12-31 00:55+05:30", "2026-12-30 19:25Z", "2"),
  });
  const rows = parseBoard(
    {
      arrivals: [
        at("6E 846", "IndiGo", "6E", "IsOperator"),
        at("AI 2515", "Air India", "AI", "Unknown"),
        at("TK 4562", "Turkish Airlines", "TK", "IsCodeshared"),
        at("AI 2515", "Air India", "AI"),
      ],
    },
    "from_airport",
  );
  assert.deepEqual(
    rows.map((r) => [r.number, r.time, r.flightDate, r.alsoAs.join()]),
    [
      ["6E846", "00:55", "2026-12-30", "TK4562"],
      ["AI2515", "00:55", "2026-12-30", ""],
    ],
  );
});

test("slots, halves and filters", () => {
  assert.equal(slotAt(3), "early");
  assert.equal(slotAt(11), "morning");
  assert.equal(slotAt(12), "afternoon");
  assert.equal(slotAt(23), "evening");
  assert.equal(halfOf("morning"), 0);
  assert.equal(halfOf("evening"), 1);
  assert.deepEqual(halfWindow("2026-12-17", 1), { from: "2026-12-17T12:00", to: "2026-12-17T23:59" });
  assert.equal(boardKey("blr", "from_airport", 1), "BOARD:BLR:A:1");

  const rows = parseBoard({ departures: [blrDel] }, "to_airport");
  assert.equal(filterBoard(rows, "morning", null).length, 1);
  assert.equal(filterBoard(rows, "morning", "6E").length, 1);
  assert.equal(filterBoard(rows, "morning", "AI").length, 0);
  assert.equal(filterBoard(rows, "morning", "other").length, 0);
  assert.equal(filterBoard(rows, "afternoon", null).length, 0);
});

test("gone flights are hidden", () => {
  const rows = parseBoard({ departures: [blrDel] }, "to_airport");
  assert.equal(stillRelevant(rows, "to_airport", new Date("2026-12-17T04:00:00Z")).length, 1);
  assert.equal(stillRelevant(rows, "to_airport", new Date("2026-12-17T05:00:00Z")).length, 0);
  // Arrivals stay for two hours after landing.
  assert.equal(stillRelevant(rows, "from_airport", new Date("2026-12-17T06:00:00Z")).length, 1);
});

test("search by city, code, flight number or airline", () => {
  const rows = parseBoard({ departures: [blrDel, { ...blrDel, number: "QR 4774", codeshareStatus: "IsCodeshared", airline: { name: "Qatar Airways", iata: "QR" } }] }, "to_airport");
  for (const q of ["del", "Delhi", "DEL", "6E 2131", "6e2131", "qr4774", "indigo", " "]) assert.equal(searchBoard(rows, q).length, 1, q);
  for (const q of ["mumbai", "elhi", "AI"]) assert.equal(searchBoard(rows, q).length, 0, q);
});

test("busiest destinations first", () => {
  const to = (iata: string, city: string, n: number) =>
    ({
      ...blrDel,
      number: `6E ${n}`,
      departure: end("BLR", "Bengaluru", `2026-12-17 10:0${n}+05:30`, `2026-12-17 04:3${n}Z`),
      arrival: end(iata, city, "2026-12-17 12:45+05:30", "2026-12-17 07:15Z"),
    });
  const rows = parseBoard({ departures: [to("DEL", "Delhi", 1), to("BOM", "Mumbai", 2), to("DEL", "Delhi", 3), to("HYD", "Hyderabad", 4)] }, "to_airport");
  assert.deepEqual(topPlaces(rows, 2).map((p) => [p.iata, p.count]), [["DEL", 2], ["HYD", 1]]);
});

test("board legs: kept in the lookup's shape, the board's own airport filled in, no cargo", async () => {
  const { parseFlights } = await import("./flightParse.ts");
  const noOwnAirport = { ...blrDel, number: "SG 8169", departure: { scheduledTime: blrDel.departure.scheduledTime, terminal: "1" } };
  const legs = boardLegs({ departures: [blrDel, { ...blrDel, number: "FX 1", isCargo: true }, noOwnAirport] }, "to_airport", "BLR");
  assert.deepEqual(legs.map((l) => l.number), ["6E2131", "SG8169"]);
  const [flight] = parseFlights([legs[1]]);
  assert.equal(flight.departure.iata, "BLR");
  assert.equal(flight.departure.terminal, "1");
  assert.equal(flight.arrival.iata, "DEL");
  assert.equal(flight.departure.time, "2026-12-17T04:30:00.000Z");
});
