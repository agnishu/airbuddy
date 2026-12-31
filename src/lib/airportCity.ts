import "server-only";
import rows from "./airports.json";
import type { AirportRow } from "./airportSearch";

const cities = new Map((rows as AirportRow[]).map((r) => [r[0], r[2]]));

/** "Bengaluru airport" for BLR, falling back to the code when the airport isn't in our list. */
export function airportLabel(iata: string) {
  const city = cities.get(iata.toUpperCase());
  return city ? `${city} airport` : iata;
}

/** City name for an airport code ("Bengaluru" for BLR), or null when it isn't in our list. */
export function airportCity(iata: string) {
  return cities.get(iata.toUpperCase()) ?? null;
}

const names = new Map((rows as AirportRow[]).map((r) => [r[0], r[1]]));

/** The airport as Find my flight's place, so a link can open its board ready to pick from. */
export function airportPlace(iata: string): { label: string; airports: { iata: string; name: string }[] } | null {
  const code = iata.toUpperCase();
  const city = cities.get(code);
  if (!city) return null;
  return { label: city, airports: [{ iata: code, name: names.get(code) ?? code }] };
}
