import "server-only";
import { areaCandidates } from "@/lib/placeAreas";

const API = "https://places.googleapis.com/v1";

export type Suggestion = { placeId: string; main: string; secondary: string };
export type Place = { address: string; area: string; areas: string[]; lat: number; lng: number };

export class PlacesError extends Error {}

function apiKey() {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) throw new PlacesError("Address search isn't set up yet. Use your current location instead.");
  return key;
}

/** Address suggestions as the rider types. Calls within one sessionToken are billed as one session. */
export async function autocomplete(input: string, sessionToken: string): Promise<Suggestion[]> {
  const res = await fetch(`${API}/places:autocomplete`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey() },
    // Indian spellings and results first; addresses elsewhere still show up.
    body: JSON.stringify({ input, sessionToken, regionCode: "in", languageCode: "en" }),
    cache: "no-store",
  });
  if (!res.ok) {
    console.error(`[places] autocomplete returned HTTP ${res.status}`);
    throw new PlacesError("Address search failed. Try again.");
  }
  const data = await res.json();
  type Prediction = {
    placeId: string;
    text?: { text: string };
    structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } };
  };
  return (data.suggestions ?? []).flatMap((s: { placePrediction?: Prediction }) => {
    const p = s.placePrediction;
    if (!p) return [];
    return [
      {
        placeId: p.placeId,
        main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
        secondary: p.structuredFormat?.secondaryText?.text ?? "",
      },
    ];
  });
}

/** Coordinates and neighbourhood name for a chosen suggestion. Ends the billing session. */
export async function placeDetails(placeId: string, sessionToken?: string): Promise<Place> {
  const url = new URL(`${API}/places/${encodeURIComponent(placeId)}`);
  if (sessionToken) url.searchParams.set("sessionToken", sessionToken);
  const res = await fetch(url, {
    headers: { "X-Goog-Api-Key": apiKey(), "X-Goog-FieldMask": "location,formattedAddress,addressComponents" },
    cache: "no-store",
  });
  if (!res.ok) {
    console.error(`[places] place details returned HTTP ${res.status}`);
    throw new PlacesError("Couldn't load that address. Pick it again.");
  }
  const data = await res.json();
  type Component = { longText: string; types: string[] };
  const areas = areaCandidates(((data.addressComponents ?? []) as Component[]).map((c) => ({ name: c.longText, types: c.types })));
  return {
    address: data.formattedAddress ?? "",
    area: areas[0] ?? "",
    areas,
    lat: data.location?.latitude,
    lng: data.location?.longitude,
  };
}

/**
 * The street address and area names for a point, from the Geocoding API (enable it on the same key).
 * Returns null when the key isn't set or Google has nothing, so riders type the area themselves.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<Omit<Place, "lat" | "lng"> | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("latlng", `${lat},${lng}`);
  url.searchParams.set("language", "en");
  url.searchParams.set("key", key);
  try {
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json();
    if (data.status !== "OK" || !data.results?.length) {
      if (data.status !== "ZERO_RESULTS") console.error(`[places] reverse geocode: ${data.status} ${data.error_message ?? ""}`);
      return null;
    }
    type Result = { formatted_address: string; address_components: { long_name: string; types: string[] }[] };
    const results = data.results as Result[];
    // Area names can sit on any of the results (street, neighbourhood, city), so all are considered.
    const areas = areaCandidates(results.flatMap((r) => r.address_components.map((c) => ({ name: c.long_name, types: c.types }))));
    return { address: results[0].formatted_address, area: areas[0] ?? "", areas };
  } catch {
    return null;
  }
}

/** Best-effort airport coordinates from its code, for when the flight service has none. */
export async function findAirport(iata: string): Promise<{ lat: number; lng: number } | null> {
  if (!process.env.GOOGLE_MAPS_API_KEY) return null;
  try {
    const res = await fetch(`${API}/places:searchText`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey(),
        "X-Goog-FieldMask": "places.location",
      },
      body: JSON.stringify({ textQuery: `${iata} airport`, includedType: "airport", pageSize: 1 }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const location = (await res.json()).places?.[0]?.location;
    return location ? { lat: location.latitude, lng: location.longitude } : null;
  } catch {
    return null;
  }
}
