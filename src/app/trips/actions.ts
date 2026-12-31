"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { deliverPending } from "@/lib/push";
import { redirect } from "next/navigation";
import { friendlyError } from "@/lib/friendlyError";
import { FlightLookupError, lookupFlight } from "@/lib/flights";
import { OVER_ADDRESS_LIMIT, withinAddressLimit } from "@/lib/addressQuota";
import { findAirport, placeDetails, PlacesError, reverseGeocode } from "@/lib/places";
import { kerbsideTime, normalizeFlightNumber, type Direction } from "@/lib/rideTime";
import { checkBoardingPass, flightKey, parseBoardingPass, passDays, type PassCheck } from "@/lib/boardingPass";
import { createServiceClient, requireUser } from "@/lib/supabase/server";
import { logNote } from "@/lib/errorLog";

export async function getPlace(placeId: string, sessionToken: string) {
  const { user } = await requireUser();
  if (!(await withinAddressLimit(user.id, "place_details"))) return { error: OVER_ADDRESS_LIMIT };
  try {
    return { place: await placeDetails(placeId, sessionToken) };
  } catch (e) {
    return { error: e instanceof PlacesError ? e.message : "Couldn't load that address." };
  }
}

/** Address and area suggestions for the rider's current location. */
export async function getAddressAt(lat: number, lng: number) {
  const { user } = await requireUser();
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (!(await withinAddressLimit(user.id, "reverse_geocode"))) return null;
  return reverseGeocode(lat, lng);
}

/**
 * How many other people are looking for a ride buddy at this airport, going this way.
 * Only the airport and direction count, not address or time. Null if it can't be read.
 */
export async function airportRiderCount(airportIata: string, direction: Direction): Promise<number | null> {
  const { supabase } = await requireUser();
  if (!/^[A-Za-z]{3}$/.test(airportIata) || (direction !== "to_airport" && direction !== "from_airport")) return null;
  const { data, error } = await supabase.rpc("airport_rider_count", { p_airport: airportIata.toUpperCase(), p_direction: direction });
  if (error || typeof data !== "number") return null;
  return data;
}

export type NewTrip = {
  direction: Direction;
  flightNumber: string;
  flightDate: string;
  /** Which leg of the looked-up flight, or null when the rider typed the details. */
  legIndex: number | null;
  /** The leg picked on Find my flight, so saving uses the board's copy instead of a new lookup. */
  route?: { from: string; to: string };
  manual?: { airportIata: string; terminal: string; flightTime: string; isInternational: boolean };
  /** Trips to the airport only: when the rider wants to leave. */
  leaveBy?: string;
  address: string;
  area: string;
  lat: number;
  lng: number;
  seats: number;
  bags: number;
  sameGenderOnly: boolean;
  verifiedOnly?: boolean;
};

const HOUR = 3_600_000;

export async function createTrip(input: NewTrip): Promise<{ error: string }> {
  const { supabase, user } = await requireUser();
  const toAirport = input.direction === "to_airport";

  let airportIata: string, airportName: string | null, terminal: string | null;
  let flightTime: Date, isInternational: boolean;
  let airport: { lat: number; lng: number } | null = null;

  if (input.legIndex !== null) {
    let flights;
    try {
      flights = await lookupFlight(input.flightNumber, input.flightDate, user.id, { route: input.route });
    } catch (e) {
      return { error: e instanceof FlightLookupError ? e.message : "Flight lookup failed." };
    }
    const route = input.route;
    const flight =
      (route && flights.find((f) => f.departure.iata === route.from && f.arrival.iata === route.to)) || flights[input.legIndex];
    if (!flight) return { error: "That flight couldn't be found. Look it up again." };
    const end = toAirport ? flight.departure : flight.arrival;
    airportIata = end.iata;
    airportName = end.name;
    terminal = end.terminal;
    flightTime = new Date(end.time);
    isInternational = flight.isInternational;
    if (end.lat !== null && end.lng !== null) airport = { lat: end.lat, lng: end.lng };
  } else {
    const m = input.manual;
    if (!m || !/^[A-Za-z]{3}$/.test(m.airportIata) || Number.isNaN(Date.parse(m.flightTime))) {
      return { error: "Choose the airport from the list and enter the flight time." };
    }
    airportIata = m.airportIata.toUpperCase();
    airportName = null;
    terminal = m.terminal.trim().slice(0, 10) || null;
    flightTime = new Date(m.flightTime);
    isInternational = m.isInternational;
  }

  let rideTime: Date;
  if (toAirport) {
    rideTime = new Date(input.leaveBy ?? "");
    const before = flightTime.getTime() - rideTime.getTime();
    if (Number.isNaN(before) || before < 0.5 * HOUR || before > 8 * HOUR) {
      return { error: "Pick a leave-by time between 30 minutes and 8 hours before your flight." };
    }
  } else {
    rideTime = kerbsideTime(flightTime, isInternational);
  }
  // No trips in the past. A few minutes' grace covers slow submits; arrivals that already
  // landed can still look for a buddy while they wait for bags.
  if (toAirport && rideTime.getTime() < Date.now() - 5 * 60_000) return { error: "Your leave-by time has already passed." };
  if (toAirport && flightTime.getTime() < Date.now()) return { error: "That flight has already left." };
  if (!toAirport && rideTime.getTime() < Date.now() - 30 * 60_000) return { error: "That flight landed too long ago to find a buddy." };
  // Dates are local to the airport; 14 hours back covers every time zone.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.flightDate) || input.flightDate < new Date(Date.now() - 14 * HOUR).toISOString().slice(0, 10)) {
    return { error: "Pick today or a later date." };
  }

  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng) || !input.address.trim()) {
    return { error: "Choose your address from the list, or use your current location." };
  }
  const area = input.area.trim().slice(0, 60);
  if (!area) return { error: "Add your area or neighbourhood, for example Indiranagar." };

  // Used to fill in the airport when the riders book their cab.
  airport ??= await findAirport(airportIata);

  const { data, error } = await supabase
    .from("trips")
    .insert({
      user_id: user.id,
      direction: input.direction,
      flight_number: normalizeFlightNumber(input.flightNumber),
      flight_date: input.flightDate,
      airport_iata: airportIata,
      airport_name: airportName,
      airport_lat: airport?.lat ?? null,
      airport_lng: airport?.lng ?? null,
      terminal,
      is_international: isInternational,
      flight_source: input.legIndex === null ? "manual" : "lookup",
      flight_time: flightTime.toISOString(),
      ride_time: rideTime.toISOString(),
      address: input.address.trim().slice(0, 300),
      area,
      location: `SRID=4326;POINT(${input.lng} ${input.lat})`,
      seats: Math.min(3, Math.max(1, Math.round(input.seats))),
      bags: Math.min(4, Math.max(0, Math.round(input.bags))),
      same_gender_only: input.sameGenderOnly,
      // Only sent when ticked, so trips still save if the database update hasn't been run yet.
      ...(input.verifiedOnly === true ? { verified_only: true } : {}),
    })
    .select("id")
    .single();

  if (error || !data) {
    // Limits set by the database (how many trips, how far ahead) explain themselves.
    const text = friendlyError(error?.message);
    return { error: text.startsWith("Something went wrong") ? "Couldn't save your trip. Please try again." : text };
  }
  // Riders already waiting for a match hear about this trip.
  after(deliverPending);
  redirect(`/trips/${data.id}`);
}

export async function cancelTrip(tripId: string) {
  const { supabase, user } = await requireUser();
  await supabase.from("trips").update({ status: "cancelled" }).eq("id", tripId).eq("user_id", user.id);
  redirect("/trips");
}

/** Takes (or turns down) the new leave-home time suggested after the rider's flight changed. */
export async function takeSuggestedTime(tripId: string, accept: boolean) {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("use_suggested_ride_time", { p_trip: tripId, p_accept: accept });
  if (error) redirect(`/trips/${tripId}?error=${encodeURIComponent(friendlyError(error.message))}`);
  after(deliverPending);
  revalidatePath(`/trips/${tripId}`);
  revalidatePath("/trips");
}

/** Brings back a ride or request that a cancelled flight cancelled. */
export async function reinstateMatch(tripId: string, requestId: string) {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("reinstate_match", { p_request_id: requestId });
  if (error) redirect(`/trips/${tripId}?error=${encodeURIComponent(friendlyError(error.message))}`);
  after(deliverPending);
  revalidatePath("/trips");
  if (data === "pending") redirect(`/trips/${tripId}?notice=${encodeURIComponent("Request reinstated.")}`);
  redirect(`/chat/${requestId}`);
}

export async function requestMatch(fromTripId: string, toTripId: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("request_match", { p_from_trip_id: fromTripId, p_to_trip_id: toTripId });
  if (error) redirect(`/trips/${fromTripId}?error=${encodeURIComponent(friendlyError(error.message))}`);
  after(deliverPending);
  revalidatePath(`/trips/${fromTripId}`);
}

/** Asks again from a chat whose request ran out; the old chat goes away, so this returns to the trip. */
export async function askAgainFromChat(fromTripId: string, toTripId: string) {
  await requestMatch(fromTripId, toTripId);
  redirect(`/trips/${fromTripId}`);
}

export async function respondToRequest(tripId: string, requestId: string, accept: boolean) {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("respond_to_request", { p_request_id: requestId, p_accept: accept });
  if (error) redirect(`/trips/${tripId}?error=${encodeURIComponent(friendlyError(error.message))}`);
  after(deliverPending);
  if (accept) redirect(`/chat/${requestId}`);
  revalidatePath(`/trips/${tripId}`);
}

/**
 * Checks boarding pass barcodes read in the rider's browser against their profile name and this
 * trip's flight, date and airport. Only the result is kept; the pass itself is never stored.
 */
export async function verifyBoardingPass(tripId: string, barcodes: string[]): Promise<{ ok: true } | { error: string }> {
  const { supabase, user } = await requireUser();
  const texts = barcodes.filter((b) => typeof b === "string").slice(0, 5).map((b) => b.slice(0, 2000));
  const [{ data: trip }, { data: profile }] = await Promise.all([
    supabase
      .from("trips")
      .select("id, direction, flight_number, flight_date, airport_iata, status")
      .eq("id", tripId)
      .eq("user_id", user.id)
      .single(),
    supabase.from("profiles").select("full_name").eq("id", user.id).single(),
  ]);
  if (!trip || trip.status === "cancelled") return { error: "Trip not found." };
  if (!profile?.full_name) return { error: "Add your name to your profile first." };

  const rank = { ok: 3, name: 2, flight: 1, unreadable: 0 };
  let best: PassCheck = { ok: false, reason: "unreadable" };
  for (const text of texts) {
    const result = checkBoardingPass(text, {
      profileName: profile.full_name,
      flightNumber: trip.flight_number,
      flightDate: trip.flight_date,
      airportIata: trip.airport_iata,
      direction: trip.direction,
    });
    if (rank[result.ok ? "ok" : result.reason] > rank[best.ok ? "ok" : best.reason]) best = result;
  }
  if (!best.ok) {
    // Keep why it failed (never the name or booking code), so a rider's "it didn't work" can be traced.
    const legs = texts
      .flatMap((t) => parseBoardingPass(t)?.legs ?? [])
      .map((l) => `${flightKey(l.carrier, l.flight)} ${l.from}-${l.to} day ${l.julianDate}`);
    const note = `[boarding-pass] Scan failed (${best.reason}) for trip ${trip.id}: ${trip.flight_number} ${trip.direction} ${trip.airport_iata} on ${trip.flight_date} (day ${passDays({ flightDate: trip.flight_date, direction: trip.direction }).join(" or ")}); pass ${legs.length ? legs.join(", ") : "not readable"}`;
    after(() => logNote(note));
    return {
      error: {
        unreadable: "That doesn't look like a boarding pass barcode. Try a sharper photo of the barcode, or the PDF from the airline.",
        flight: `This boarding pass is for a different flight, date or airport than this trip (${trip.flight_number} on ${trip.flight_date}).`,
        name: `The name on this boarding pass doesn't match your profile name, ${profile.full_name}. Contact us if your profile name is wrong.`,
      }[best.reason],
    };
  }

  const { error } = await createServiceClient()
    .from("trips")
    .update({ boarding_pass_verified_at: new Date().toISOString() })
    .eq("id", tripId)
    .eq("user_id", user.id);
  if (error) return { error: "Couldn't save the result. Please try again." };
  revalidatePath(`/trips/${tripId}`);
  return { ok: true };
}
