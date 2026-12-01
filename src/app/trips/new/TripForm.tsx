"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import type { Flight } from "@/lib/flightParse";
import { suggestedLeaveBy, type Direction } from "@/lib/rideTime";
import { createTrip } from "../actions";
import { AddressInput, type ChosenAddress } from "./AddressInput";
import { AirportPicker } from "./AirportPicker";

/** "2026-11-01T06:00" in the viewer's time zone, as a datetime-local input expects. */
function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const noSubscribe = () => () => {};

function formatTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function TripForm({ defaultSameGender, today: serverToday }: { defaultSameGender: boolean; today: string }) {
  // "Now" in the rider's own time zone, so past dates and times can't be picked. Read after
  // the page loads so the server-rendered HTML and the browser agree.
  const now = useSyncExternalStore(noSubscribe, () => toLocalInput(new Date()).slice(0, 15), () => "");
  const today = now.slice(0, 10) || serverToday;
  const [direction, setDirection] = useState<Direction>("to_airport");
  const [flightNumber, setFlightNumber] = useState("");
  const [flightDate, setFlightDate] = useState(today);
  const [flights, setFlights] = useState<Flight[] | null>(null);
  const [legIndex, setLegIndex] = useState<number | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const [manual, setManual] = useState(false);
  const [manualAirport, setManualAirport] = useState("");
  const [manualTerminal, setManualTerminal] = useState("");
  const [manualTime, setManualTime] = useState("");
  const [manualIntl, setManualIntl] = useState(false);
  const [leaveBy, setLeaveBy] = useState("");
  const [address, setAddress] = useState<ChosenAddress | null>(null);
  const [seats, setSeats] = useState(1);
  const [bags, setBags] = useState(1);
  const [sameGender, setSameGender] = useState(defaultSameGender);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const toAirport = direction === "to_airport";
  const flight = legIndex === null ? undefined : flights?.[legIndex];
  const flightEnd = flight ? (toAirport ? flight.departure : flight.arrival) : null;

  function resetFlight() {
    setFlights(null);
    setLegIndex(null);
    setLookupError(null);
    setLeaveBy("");
  }

  function applyFlightTime(iso: string) {
    if (toAirport) setLeaveBy(toLocalInput(suggestedLeaveBy(new Date(iso))));
  }

  async function lookUp() {
    setLooking(true);
    setLookupError(null);
    try {
      const res = await fetch(`/api/flight?number=${encodeURIComponent(flightNumber)}&date=${flightDate}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.flights.length === 0) throw new Error("No flight found with that number on that date.");
      setFlights(data.flights);
      // One leg: use it. Several (a through flight): the rider picks theirs.
      if (data.flights.length === 1) {
        setLegIndex(0);
        const only: Flight = data.flights[0];
        applyFlightTime(toAirport ? only.departure.time : only.arrival.time);
      } else setLegIndex(null);
    } catch (e) {
      setFlights(null);
      setLookupError(e instanceof Error && e.message ? e.message : "Flight lookup failed.");
    } finally {
      setLooking(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!manual && flights && flights.length > 1 && !flight) return setError("Choose which route of the flight you're on.");
    if (!manual && !flight) return setError("Look up your flight first.");
    if (manual && !manualAirport) return setError("Choose the airport from the list.");
    if (!address) return setError("Choose your address.");
    if (toAirport && !leaveBy) return setError("Choose when you want to leave.");
    if (flightDate < today) return setError("Pick today or a later date.");
    if (toAirport && new Date(leaveBy).getTime() < Date.now() - 5 * 60_000) return setError("Your leave-by time has already passed.");
    if (manual && toAirport && manualTime && new Date(manualTime).getTime() < Date.now()) {
      return setError("That departure time has already passed.");
    }
    startSaving(async () => {
      const result = await createTrip({
        direction,
        flightNumber,
        flightDate,
        legIndex: manual ? null : legIndex,
        manual: manual
          ? {
              airportIata: manualAirport,
              terminal: manualTerminal,
              flightTime: manualTime ? new Date(manualTime).toISOString() : "",
              isInternational: manualIntl,
            }
          : undefined,
        leaveBy: toAirport ? new Date(leaveBy).toISOString() : undefined,
        address: address.address,
        area: address.area,
        lat: address.lat,
        lng: address.lng,
        seats,
        bags,
        sameGenderOnly: sameGender,
      });
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-200 p-1">
        {(["to_airport", "from_airport"] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => {
              setDirection(d);
              resetFlight();
            }}
            className={`rounded-xl py-2.5 text-sm font-semibold ${direction === d ? "bg-white shadow-sm" : "text-slate-600"}`}
          >
            {d === "to_airport" ? "To the airport" : "From the airport"}
          </button>
        ))}
      </div>

      <section className="space-y-3">
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <div>
            <label className="label" htmlFor="flight">
              Flight number
            </label>
            <input
              id="flight"
              className="field uppercase"
              placeholder="6E123"
              value={flightNumber}
              onChange={(e) => {
                setFlightNumber(e.target.value);
                resetFlight();
              }}
              required
              autoCapitalize="characters"
            />
          </div>
          <div>
            <label className="label" htmlFor="date">
              {toAirport ? "Departure date" : "Departure date of flight"}
            </label>
            <input
              id="date"
              type="date"
              className="field"
              value={flightDate}
              min={today}
              onChange={(e) => {
                setFlightDate(e.target.value);
                resetFlight();
              }}
              required
            />
          </div>
        </div>

        {!manual && (
          <button type="button" onClick={lookUp} disabled={!flightNumber || looking} className="btn-secondary w-full">
            {looking ? "Looking up…" : "Look up flight"}
          </button>
        )}

        {lookupError && (
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            {lookupError}{" "}
            <button type="button" className="font-semibold underline" onClick={() => setManual(true)}>
              Enter details by hand
            </button>
          </div>
        )}

        {flights && flights.length > 1 && (
          <fieldset className="space-y-2">
            <legend className="label">This flight number flies more than one route that day. Which one are you on?</legend>
            {flights.map((f, i) => (
              <label
                key={i}
                className={`card flex cursor-pointer items-start gap-3 py-3 text-sm ${legIndex === i ? "border-sky-500 ring-1 ring-sky-500" : ""}`}
              >
                <input
                  type="radio"
                  name="leg"
                  className="mt-0.5 h-5 w-5 accent-sky-700"
                  checked={legIndex === i}
                  onChange={() => {
                    setLegIndex(i);
                    applyFlightTime(toAirport ? f.departure.time : f.arrival.time);
                  }}
                />
                <span>
                  <span className="block font-semibold">
                    {f.departure.city || f.departure.iata} ({f.departure.iata}) → {f.arrival.city || f.arrival.iata} ({f.arrival.iata})
                  </span>
                  <span className="block text-slate-600">
                    Departs {formatTime(f.departure.time)} · lands {formatTime(f.arrival.time)}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {flight && flightEnd && (
          <div className="card text-sm">
            <p className="font-semibold">
              {flight.airline} {flight.number}: {flight.departure.iata} → {flight.arrival.iata}
            </p>
            <p className="mt-1 text-slate-600">
              {toAirport ? "Departs" : "Lands"} {flightEnd.name}
              {flightEnd.terminal ? `, Terminal ${flightEnd.terminal}` : ""} at {formatTime(flightEnd.time)}
            </p>
            {!toAirport && (
              <p className="mt-1 text-slate-600">
                We&apos;ll match you for about {flight.isInternational ? "75" : "45"} minutes after landing, and update it if the
                flight is delayed.
              </p>
            )}
          </div>
        )}

        {manual && (
          <div className="card space-y-3">
            <div>
              <label className="label" htmlFor="airport">
                {toAirport ? "Departure airport" : "Arrival airport"}
              </label>
              <AirportPicker value={manualAirport} onChange={setManualAirport} />
            </div>
            <div>
              <label className="label" htmlFor="terminal">
                Terminal (if you know it)
              </label>
              <input id="terminal" className="field" placeholder="1" value={manualTerminal} onChange={(e) => setManualTerminal(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="ftime">
                {toAirport ? "Departure time" : "Landing time"}
              </label>
              <input
                id="ftime"
                type="datetime-local"
                className="field"
                min={toAirport && now ? `${now}0` : undefined}
                value={manualTime}
                onChange={(e) => {
                  setManualTime(e.target.value);
                  if (e.target.value) applyFlightTime(new Date(e.target.value).toISOString());
                }}
                required
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={manualIntl} onChange={(e) => setManualIntl(e.target.checked)} className="h-5 w-5 accent-sky-700" />
              International flight
            </label>
          </div>
        )}
      </section>

      <AddressInput label={toAirport ? "Pickup address" : "Drop-off address"} value={address} onChange={setAddress} />

      {toAirport && (
        <div>
          <label className="label" htmlFor="leave">
            Leave by
          </label>
          <input id="leave" type="datetime-local" className="field" min={now ? `${now}0` : undefined} value={leaveBy} onChange={(e) => setLeaveBy(e.target.value)} required />
          <p className="mt-1 text-xs text-slate-500">We suggest 2.5 hours before departure. You&apos;ll match riders leaving within an hour of this.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label" htmlFor="seats">
            Seats needed
          </label>
          <select id="seats" className="field" value={seats} onChange={(e) => setSeats(Number(e.target.value))}>
            {[1, 2].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="bags">
            Large bags
          </label>
          <select id="bags" className="field" value={bags} onChange={(e) => setBags(Number(e.target.value))}>
            {[0, 1, 2, 3].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
      </div>

      <label className="card flex items-start gap-3">
        <input type="checkbox" checked={sameGender} onChange={(e) => setSameGender(e.target.checked)} className="mt-0.5 h-5 w-5 accent-sky-700" />
        <span>
          <span className="block font-medium">Same-gender riders only</span>
          <span className="text-sm text-slate-500">Only match with riders of the same gender as you.</span>
        </span>
      </label>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <button className="btn-primary w-full" disabled={saving}>
        {saving ? "Saving…" : "Find ride buddies"}
      </button>
    </form>
  );
}
