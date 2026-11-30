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
