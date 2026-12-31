import "server-only";
import { airportCity } from "./airportCity";
import type { Direction } from "./rideTime";
import { createServiceClient } from "./supabase/server";

export type InviteTrip = {
  id: string;
  firstName: string;
  direction: Direction;
  airportIata: string;
  /** "Bengaluru", or the code when the airport isn't in our list. */
  airportCity: string;
  flightDate: string;
  rideTime: string;
  area: string;
};

/**
 * The trip behind an invite link, with only what the rider chose to share by sending it: first
 * name, airport, day, time and area. Null once the trip is cancelled, taken or has left.
 */
export async function getInviteTrip(id: string): Promise<InviteTrip | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await createServiceClient()
    .from("trips")
    .select("id, user_id, direction, airport_iata, flight_date, ride_time, area, status")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.status !== "open" || new Date(data.ride_time).getTime() < Date.now()) return null;
  const { data: profile } = await createServiceClient()
    .from("profiles")
    .select("full_name, paused")
    .eq("id", data.user_id)
    .maybeSingle();
  if (!profile || profile.paused) return null;
  return {
    id: data.id,
    firstName: String(profile.full_name ?? "").split(" ")[0] || "A rider",
    direction: data.direction,
    airportIata: data.airport_iata,
    airportCity: airportCity(data.airport_iata) ?? data.airport_iata,
    flightDate: data.flight_date,
    rideTime: data.ride_time,
    area: data.area,
  };
}
