"use client";

import { useState, useSyncExternalStore } from "react";
import { GetStartedButton } from "@/components/InstallPrompt";
import { AirportPicker } from "./trips/new/AirportPicker";
import { toLocalInput } from "./trips/new/LeaveTimePicker";
import type { Direction } from "@/lib/rideTime";
import { newTripHref } from "@/lib/tripLink";

export type AirportCount = { iata: string; city: string; direction: Direction; riders: number };

const noSubscribe = () => () => {};

function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * The home page's first step, before signing in: which way, which airport and which day. Shows how
 * many people are looking for a ride buddy there, then "Find a ride buddy" signs the visitor in and
 * opens Add a trip with those filled in. Everything here is optional.
 */
export function HomeTripStart({ counts }: { counts: AirportCount[] }) {
  const today = useSyncExternalStore(noSubscribe, () => toLocalInput(new Date()).slice(0, 10), () => "");
  const [direction, setDirection] = useState<Direction>("to_airport");
  const [airport, setAirport] = useState("");
  const [date, setDate] = useState<string | null>(null);

  const riders = airport ? (counts.find((c) => c.iata === airport && c.direction === direction)?.riders ?? 0) : null;
  const way = direction === "to_airport" ? "to" : "from";
  const picked = !!airport || !!date || direction !== "to_airport";
  const href = picked ? newTripHref({ direction, airport: airport || undefined, date: date ?? undefined }) : "/login";
  const days = today ? [0, 1, 2].map((n) => addDays(today, n)) : [];
  const dayName = (d: string, i: number) =>
    i === 0 ? "Today" : i === 1 ? "Tomorrow" : new Date(`${d}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", timeZone: "UTC" });

  return (
    <div className="card space-y-4" role="region" aria-label="Start with your trip">
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-200 p-1">
        {(["to_airport", "from_airport"] as const).map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={direction === d}
            onClick={() => setDirection(d)}
            className={`rounded-xl py-2.5 text-sm font-semibold ${direction === d ? "bg-white shadow-sm" : "text-slate-600"}`}
          >
            {d === "to_airport" ? "To the airport" : "From the airport"}
          </button>
        ))}
      </div>

      <div>
        <label className="label" htmlFor="home-airport">
          Which airport?
        </label>
        <AirportPicker id="home-airport" value={airport} onChange={setAirport} required={false} />
      </div>

      {days.length > 0 && (
        <div role="group" aria-label="When are you flying?">
          <p className="label">When are you flying?</p>
          <div className="flex flex-wrap gap-2">
            {days.map((d, i) => (
              <button
                key={d}
                type="button"
                aria-pressed={date === d}
                onClick={() => setDate(date === d ? null : d)}
                className={`rounded-full border px-3.5 py-2 text-sm font-medium ${
                  date === d ? "border-sky-700 bg-sky-700 text-white" : "border-slate-300 bg-white text-slate-700"
                }`}
              >
                {dayName(d, i)}
              </button>
            ))}
            <span className="self-center text-xs text-slate-500">or later, on the next step</span>
          </div>
        </div>
      )}

      {riders !== null && (
        <p role="status" data-testid="home-rider-count" className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">
          {riders === 0 ? (
            <>
              No one is looking for a ride {way} {airport} yet. <strong>Be the first</strong>, and invite a friend flying then.
            </>
          ) : (
            <>
              <strong>
                {riders} {riders === 1 ? "person is" : "people are"}
              </strong>{" "}
              looking for a ride buddy {way} {airport} right now.
            </>
          )}
        </p>
      )}

      <div>
        <GetStartedButton href={href} className="btn-primary w-full">
          Find a ride buddy
        </GetStartedButton>
        <p className="mt-2 text-center text-xs text-slate-500">Free. Sign in with your mobile number or Google next.</p>
      </div>
    </div>
  );
}
