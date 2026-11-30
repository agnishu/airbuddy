export type AddressComponent = { name: string; types: string[] };

// Most useful first: the neighbourhood riders would say ("Indiranagar"), then finer and coarser names.
const AREA_TYPES = ["sublocality_level_1", "neighborhood", "sublocality_level_2", "sublocality", "locality"];

/** Area names to suggest for an address, best first, without repeats. */
export function areaCandidates(components: AddressComponent[], max = 4): string[] {
  const names: string[] = [];
  for (const type of AREA_TYPES) {
    for (const c of components) {
      const name = c.name.trim();
      if (c.types.includes(type) && name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
    }
  }
  return names.slice(0, max);
}

/** OpenStreetMap (Nominatim) address fields, most local first, mapped to the area names we suggest. */
const OSM_AREA_KEYS = ["neighbourhood", "suburb", "quarter", "city_district", "city", "town", "village"];

export function osmAreaCandidates(address: Record<string, string> | undefined, max = 4): string[] {
  const names: string[] = [];
  for (const key of OSM_AREA_KEYS) {
    const name = address?.[key]?.trim();
    if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  return names.slice(0, max);
}

/** A short street address from Nominatim's fields, e.g. "12th Main Road, Indiranagar, Bengaluru". */
export function osmShortAddress(address: Record<string, string> | undefined, fallback: string) {
  const parts = ["house_number", "road", "neighbourhood", "suburb", "city", "town", "village"]
    .map((k) => address?.[k]?.trim())
    .filter((v): v is string => Boolean(v));
  const unique = parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  return unique.length >= 2 ? unique.join(", ") : fallback;
}
