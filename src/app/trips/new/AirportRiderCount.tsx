"use client";

import { useEffect, useState } from "react";
import type { Direction } from "@/lib/rideTime";
import { airportRiderCount } from "../actions";

/**
 * "12 people are looking for a ride buddy at BLR": just a count, by airport and direction only.
 * With no one there yet, it invites the rider to be the first. Shows nothing while loading or if
 * the count can't be read.
 */
export function AirportRiderCount({ airport, direction }: { airport: string; direction: Direction }) {
  const key = `${airport.toUpperCase()}|${direction}`;
  const [result, setResult] = useState<{ key: string; count: number | null } | null>(null);

  useEffect(() => {
    let live = true;
    airportRiderCount(airport, direction)
      .then((count) => live && setResult({ key, count }))
      .catch(() => live && setResult({ key, count: null }));
    return () => {
      live = false;
    };
  }, [airport, direction, key]);

  if (!result || result.key !== key || result.count === null) return null;
  const code = airport.toUpperCase();
  const way = direction === "to_airport" ? "to" : "from";
  const count = result.count;

  return (
    <p
      role="status"
      data-testid="airport-rider-count"
      className="flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900"
    >
      <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5 shrink-0 text-sky-700">
        <path d="M7 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.5 1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM1.6 16.2A5.5 5.5 0 0 1 12.4 16a1 1 0 0 1-1 1.1H2.6a1 1 0 0 1-1-.9Zm12.3.9h3.5a1 1 0 0 0 1-1.1 4.5 4.5 0 0 0-6.4-3.5 7 7 0 0 1 1.9 4.6Z" />
      </svg>
      {count === 0 ? (
        <span>
          No one is looking for a ride {way} {code} yet. <strong>Be the first!</strong>
        </span>
      ) : (
        <span>
          <strong>
            {count} {count === 1 ? "person is" : "people are"}
          </strong>{" "}
          looking for a ride buddy {way} {code}.
        </span>
      )}
    </p>
  );
}
