export type FlightEnd = {
  iata: string;
  name: string;
  city: string;
  countryCode: string;
  /** Airport coordinates, when the flight service provides them. */
  lat: number | null;
  lng: number | null;
  terminal: string | null;
  /** ISO timestamp: live estimate when known, otherwise scheduled. */
  time: string;
  scheduledTime: string;
};

export type Flight = {
  number: string;
  airline: string;
  status: string;
  departure: FlightEnd;
  arrival: FlightEnd;
  isInternational: boolean;
};

// AeroDataBox returns times like "2026-11-01 03:00Z" or "2026-11-01 08:30+05:30".
function toIso(value: unknown) {
  if (typeof value !== "string") return null;
  const date = new Date(value.replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

type RawEnd = {
  airport?: {
    iata?: string;
    name?: string;
    shortName?: string;
    municipalityName?: string;
    countryCode?: string;
    location?: { lat?: number; lon?: number };
  };
  scheduledTime?: { utc?: string };
  revisedTime?: { utc?: string };
  predictedTime?: { utc?: string };
  terminal?: string;
};

function parseEnd(raw: RawEnd | undefined): FlightEnd | null {
  const scheduled = toIso(raw?.scheduledTime?.utc);
  if (!raw?.airport?.iata || !scheduled) return null;
  return {
    iata: raw.airport.iata,
    name: raw.airport.shortName ?? raw.airport.name ?? raw.airport.iata,
    city: raw.airport.municipalityName ?? "",
    countryCode: raw.airport.countryCode ?? "",
    lat: typeof raw.airport.location?.lat === "number" ? raw.airport.location.lat : null,
    lng: typeof raw.airport.location?.lon === "number" ? raw.airport.location.lon : null,
    terminal: raw.terminal ?? null,
    time: toIso(raw.revisedTime?.utc) ?? toIso(raw.predictedTime?.utc) ?? scheduled,
    scheduledTime: scheduled,
  };
}

/**
 * Every leg the flight number flies that day, earliest first. A through flight (BLR → DEL → LHR)
 * gives one entry per leg; the same leg listed twice (codeshares, repeated records) appears once.
 */
export function parseFlights(payload: unknown): Flight[] {
  if (!Array.isArray(payload)) return [];
  const seen = new Set<string>();
  const flights: Flight[] = payload.flatMap((raw) => {
    const departure = parseEnd(raw?.departure);
    const arrival = parseEnd(raw?.arrival);
    if (!departure || !arrival) return [];
    return [
      {
        number: String(raw.number ?? "").replace(/\s/g, ""),
        airline: raw.airline?.name ?? "",
        status: raw.status ?? "",
        departure,
        arrival,
        isInternational: departure.countryCode !== arrival.countryCode,
      },
    ];
  });
  return flights
    .filter((f) => {
      const key = `${f.departure.iata}-${f.arrival.iata}-${f.departure.scheduledTime}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.departure.scheduledTime.localeCompare(b.departure.scheduledTime));
}
