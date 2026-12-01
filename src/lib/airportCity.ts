import "server-only";
import rows from "./airports.json";
import type { AirportRow } from "./airportSearch";

const cities = new Map((rows as AirportRow[]).map((r) => [r[0], r[2]]));

/** "Bengaluru airport" for BLR, falling back to the code when the airport isn't in our list. */
export function airportLabel(iata: string) {
  const city = cities.get(iata.toUpperCase());
  return city ? `${city} airport` : iata;
}
