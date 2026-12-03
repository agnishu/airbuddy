import "server-only";
import { googleErrorReason } from "@/lib/googleErrors";
import { areaCandidates, osmAreaCandidates, osmShortAddress } from "@/lib/placeAreas";
import { externalUrl } from "@/lib/externalUrl";
import { logError } from "@/lib/errorLog";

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
  const res = await fetch(externalUrl(`${API}/places:autocomplete`), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey() },
    // Indian spellings and results first; addresses elsewhere still show up.
    body: JSON.stringify({ input, sessionToken, regionCode: "in", languageCode: "en" }),
    cache: "no-store",
  });
  if (!res.ok) {
    const { reason, hint, message } = googleErrorReason(await res.json().catch(() => null));
    await logError(`[places] autocomplete returned HTTP ${res.status} ${reason}: ${hint}. Google says: ${message}`);
    // Riders see the short code too, so a screenshot is enough to diagnose setup problems.
    throw new PlacesError(`Address search isn't working right now (${reason}). Use your current location instead.`);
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
  const res = await fetch(externalUrl(url), {
    headers: { "X-Goog-Api-Key": apiKey(), "X-Goog-FieldMask": "location,formattedAddress,addressComponents" },
    cache: "no-store",
  });
  if (!res.ok) {
    const { reason, hint, message } = googleErrorReason(await res.json().catch(() => null));
    await logError(`[places] place details returned HTTP ${res.status} ${reason}: ${hint}. Google says: ${message}`);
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

type Located = Omit<Place, "lat" | "lng"> & { source: "google" | "osm" };

/**
 * The street address and area names for a point. Tries Google's Geocoding API first (enable it on the
 * same key as Places), then OpenStreetMap's free Nominatim service. Returns null when neither has an
 * answer, so riders type the area themselves.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<Located | null> {
  return (await googleReverse(lat, lng)) ?? (await osmReverse(lat, lng));
}

async function googleReverse(lat: number, lng: number): Promise<Located | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("latlng", `${lat},${lng}`);
  url.searchParams.set("language", "en");
  url.searchParams.set("key", key);
  try {
    const res = await fetch(externalUrl(url), { cache: "no-store", signal: AbortSignal.timeout(5000) });
    const data = await res.json();
    if (data.status !== "OK" || !data.results?.length) {
      // REQUEST_DENIED usually means the Geocoding API isn't enabled or billing isn't set up.
      if (data.status !== "ZERO_RESULTS") await logError(`[places] Google reverse geocode: ${data.status} ${data.error_message ?? ""}`);
      return null;
    }
    type Result = { formatted_address: string; address_components: { long_name: string; types: string[] }[] };
    const results = data.results as Result[];
    // Area names can sit on any of the results (street, neighbourhood, city), so all are considered.
    const areas = areaCandidates(results.flatMap((r) => r.address_components.map((c) => ({ name: c.long_name, types: c.types }))));
    return { address: results[0].formatted_address, area: areas[0] ?? "", areas, source: "google" };
  } catch (e) {
    await logError("[places] Google reverse geocode failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

// Nominatim's usage policy asks for an identifying User-Agent and at most one request per second,
// which one tap per trip stays well within. https://operations.osmfoundation.org/policies/nominatim/
async function osmReverse(lat: number, lng: number): Promise<Located | null> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("zoom", "18");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", "en");
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  try {
    const res = await fetch(externalUrl(url), {
      headers: { "User-Agent": `Airbuddy/1.0${site ? ` (${site})` : ""}`, Referer: site || "https://airbuddy.app" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      await logError(`[places] OpenStreetMap reverse geocode returned HTTP ${res.status}`);
      return null;
    }
    const data = await res.json();
    if (!data?.address) return null;
    const areas = osmAreaCandidates(data.address);
    return { address: osmShortAddress(data.address, data.display_name ?? ""), area: areas[0] ?? "", areas, source: "osm" };
  } catch (e) {
    await logError("[places] OpenStreetMap reverse geocode failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Best-effort airport coordinates from its code, for when the flight service has none. */
export async function findAirport(iata: string): Promise<{ lat: number; lng: number } | null> {
  if (!process.env.GOOGLE_MAPS_API_KEY) return null;
  try {
    const res = await fetch(externalUrl(`${API}/places:searchText`), {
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
