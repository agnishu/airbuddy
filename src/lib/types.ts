import type { Direction } from "./rideTime";

export type Trip = {
  id: string;
  direction: Direction;
  flight_number: string;
  airport_iata: string;
  airport_name: string | null;
  terminal: string | null;
  flight_time: string;
  ride_time: string;
  area: string;
  status: "open" | "matched" | "cancelled";
  boarding_pass_verified_at?: string | null;
  seats?: number;
  bags?: number;
  flight_source?: "lookup" | "manual" | null;
};

export type Match = {
  trip_id: string;
  first_name: string;
  photo_url: string | null;
  area: string;
  distance_band: string;
  minutes_apart: number;
  terminal: string | null;
  same_terminal: boolean;
  ride_time: string;
  score: number;
  boarding_pass_verified: boolean;
  seats: number;
  bags: number;
  /** False when the flight was typed in by hand and not yet found by the flight service. Missing until the 2026-12-08 SQL is run. */
  flight_checked?: boolean;
  /** True when the rider verified their ID through DigiLocker. Missing until the 2026-12-08 ID SQL is run. */
  id_verified?: boolean;
};

/** A ride outside the rider's own filters (find_other_rides). Both flags false: they asked you outside their own filter. */
export type OtherRide = Match & {
  not_same_gender: boolean;
  not_verified: boolean;
};

export type RequestStatus = "pending" | "accepted" | "declined" | "expired" | "confirmed" | "cancelled";

/** One of the closest riders when nobody matches (find_closest_rides): up to 20 km and 3 hours apart. */
export type ClosestRide = Match & {
  km: number;
};
