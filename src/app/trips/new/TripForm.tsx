"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import type { Flight } from "@/lib/flightParse";
import { looksLikeFlightNumber, normalizeFlightNumber, suggestedLeaveBy, type Direction } from "@/lib/rideTime";
import { createTrip } from "../actions";
import { AddressInput, type ChosenAddress } from "./AddressInput";
import { AirportPicker } from "./AirportPicker";
import { FindMyFlight, Spinner, type BoardPlace } from "./FindMyFlight";
import type { BoardFlight } from "@/lib/flightBoard";
import { AirportRiderCount } from "./AirportRiderCount";
import { SafetyNote } from "@/components/SafetyNote";
import { BigTime } from "@/components/BigTime";
import { LeaveTimePicker, toLocalInput } from "./LeaveTimePicker";


const noSubscribe = () => () => {};

function formatTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** The flight's own time, for the leave-by card: looked up, or typed by hand. */
function flightIsoOf(time: string | undefined) {
  if (!time) return null;
  const d = new Date(time);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Filled in from a link: an invite or the home page. The place opens Find my flight on that airport. */
export type TripFormStart = { direction?: Direction; date?: string; place?: BoardPlace };

export function TripForm({
  defaultSameGender,
  today: serverToday,
  initial = {},
}: {
  defaultSameGender: boolean;
  today: string;
  initial?: TripFormStart;
}) {
  // "Now" in the rider's own time zone, so past dates and times can't be picked. Read after
  // the page loads so the server-rendered HTML and the browser agree.
  const now = useSyncExternalStore(noSubscribe, () => toLocalInput(new Date()).slice(0, 15), () => "");
  const today = now.slice(0, 10) || serverToday;
  const [direction, setDirection] = useState<Direction>(initial.direction ?? "to_airport");
  const [flightNumber, setFlightNumber] = useState("");
  const [flightDate, setFlightDate] = useState(initial.date ?? today);
  const [flights, setFlights] = useState<Flight[] | null>(null);
  const [legIndex, setLegIndex] = useState<number | null>(null);
  // A rider who picked a route can reopen the list with "Change route".
  const [pickingLeg, setPickingLeg] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const [manual, setManual] = useState(false);
  // "Find my flight": the airport board, for riders who don't know their flight number.
  // Find my flight is the default; typing the number is the rider's choice.
  const [typing, setTyping] = useState(false);
  const finding = !typing && !manual;
  // Bumped by "Change" on the flight card, so lookups after it count as new.
  const [round, setRound] = useState(0);
  // The leg picked on the board: its saved copy is used, so the pick costs no lookup.
  const [boardRoute, setBoardRoute] = useState<{ from: string; to: string } | null>(null);
  const [manualAirport, setManualAirport] = useState("");
  const [manualTerminal, setManualTerminal] = useState("");
  const [manualTime, setManualTime] = useState("");
  const [manualIntl, setManualIntl] = useState(false);
  const [leaveBy, setLeaveBy] = useState("");
  const [address, setAddress] = useState<ChosenAddress | null>(null);
  const [seats, setSeats] = useState(1);
  const [bags, setBags] = useState(1);
  const [sameGender, setSameGender] = useState(defaultSameGender);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [showSafety, setShowSafety] = useState(false);
  const closeSafety = () => setShowSafety(false);

  const toAirport = direction === "to_airport";
  const flight = legIndex === null ? undefined : flights?.[legIndex];
  const flightEnd = flight ? (toAirport ? flight.departure : flight.arrival) : null;
  const showLegChoice = !!flights && flights.length > 1 && (!flight || pickingLeg);
  // Every option flies the same route, so they differ only by day (e.g. an overnight flight looked up by its landing day).
  const sameRoute = !!flights && flights.length > 1 && flights.every((f) => f.departure.iata === flights[0].departure.iata && f.arrival.iata === flights[0].arrival.iata);
  // The airport this trip is at, once known: from the looked-up flight, or picked by hand.
  const knownAirport = manual ? manualAirport : !showLegChoice ? flightEnd?.iata : undefined;

  /**
   * Once the flight is settled, take the rider to the next thing to fill in: the address box, or
   * (if that's done) the leave-by time. Runs after React has drawn the form, so the field is there.
   * `onlyIfIdle` skips it when the rider has meanwhile moved on to another field, so we never
   * pull them away from something they're typing.
   */
  function goToNextField({ onlyIfIdle = false } = {}) {
    setTimeout(() => {
      const active = document.activeElement;
      if (onlyIfIdle && active && active !== document.body && active.id !== "flight") return;
      const next =
        document.getElementById("address") ??
        document.getElementById("leave-card") ??
        document.getElementById("address-label");
      if (!next) return;
      next.scrollIntoView({ behavior: "smooth", block: "center" });
      if (next instanceof HTMLInputElement) next.focus({ preventScroll: true });
      else (active as HTMLElement | null)?.blur?.();
    }, 50);
  }

  /** Keep the flight card (or, while it's being found, the "Finding…" line) steady in view. */
  function showFlightCard() {
    setTimeout(() => {
      const card = document.getElementById("flight-card") ?? document.getElementById("flight-status");
      if (!card) return;
      const r = card.getBoundingClientRect();
      if (r.top < 80 || r.bottom > window.innerHeight) card.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  }

  function pickLeg(i: number) {
    const f = flights?.[i];
    if (!f) return;
    setLegIndex(i);
    setPickingLeg(false);
    applyFlightTime(toAirport ? f.departure.time : f.arrival.time);
    goToNextField();
  }

  /**
   * "Change" on the flight card: back to the start, with an empty flight number and "Find my
   * flight", so the rider can type another number or browse the board.
   */
  function changeFlight() {
    setFlightNumber("");
    resetFlight();
    // A fresh start: the same number typed again is looked up again.
    setRound((r) => r + 1);
    if (!typing) return;
    setTimeout(() => {
      const input = document.getElementById("flight") as HTMLInputElement | null;
      input?.scrollIntoView({ behavior: "smooth", block: "center" });
      input?.focus({ preventScroll: true });
    }, 50);
  }

  function typeNumber() {
    setTyping(true);
    setTimeout(() => {
      const input = document.getElementById("flight") as HTMLInputElement | null;
      input?.focus({ preventScroll: true });
    }, 50);
  }

  function resetFlight() {
    setBoardRoute(null);
    setFlights(null);
    setLegIndex(null);
    setPickingLeg(false);
    setLookupError(null);
    setLeaveBy("");
  }

  function applyFlightTime(iso: string) {
    if (toAirport) setLeaveBy(toLocalInput(suggestedLeaveBy(new Date(iso))));
  }

  const lookupKey = `${normalizeFlightNumber(flightNumber)}|${flightDate}|${direction}|${round}`;
  const lastLookup = useRef("");
  const canLookUp = !manual && !flights && !looking && looksLikeFlightNumber(flightNumber) && !!flightDate;

  /**
   * Finds the flight by number. `route` (from Find my flight) says which leg the rider is on, so a
   * through flight doesn't ask again.
   */
  async function lookUp(number = flightNumber, date = flightDate, route?: { from: string; to: string }) {
    const key = `${normalizeFlightNumber(number)}|${date}|${direction}|${round}`;
    if (key === lastLookup.current && flights) return;
    lastLookup.current = key;
    setLooking(true);
    setLookupError(null);
    try {
      const res = await fetch(`/api/flight?number=${encodeURIComponent(number)}&date=${date}${route ? `&from=${route.from}&to=${route.to}` : ""}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.flights.length === 0) throw new Error("No flight found with that number on that date.");
      const found: Flight[] = data.flights;
      setFlights(found);
      const routeIndex = route ? found.findIndex((f) => f.departure.iata === route.from && f.arrival.iata === route.to) : -1;
      // One leg (or the one picked on the board): use it. Several: the rider picks theirs.
      if (found.length === 1 || routeIndex >= 0) {
        const i = Math.max(0, routeIndex);
        setLegIndex(i);
        applyFlightTime(toAirport ? found[i].departure.time : found[i].arrival.time);
        // Picked on the board: show the flight found where the board was, without jumping on to
        // the address and opening the keyboard. Typed: move on to the address as before.
        if (route) showFlightCard();
        else goToNextField({ onlyIfIdle: true });
      } else setLegIndex(null);
    } catch (e) {
      setFlights(null);
      setLookupError(e instanceof Error && e.message ? e.message : "Flight lookup failed.");
    } finally {
      setLooking(false);
    }
  }

  // Look the flight up on its own once the number looks complete, after a short pause in typing.
  // Each key is tried once, so a typo doesn't burn through the rider's daily lookups.
  useEffect(() => {
    if (!canLookUp || lookupKey === lastLookup.current) return;
    const timer = setTimeout(() => lookUp(), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lookUp reads the same state as lookupKey
  }, [canLookUp, lookupKey]);

  /** A flight tapped on the Find my flight board: fill in its number and date, then look it up as usual. */
  function pickFromBoard(f: BoardFlight, airport: string) {
    setManual(false);
    resetFlight();
    setFlightNumber(f.number.replace(/^([A-Z0-9]{2})/, "$1 "));
    setFlightDate(f.flightDate);
    const route = toAirport ? { from: airport, to: f.placeIata } : { from: f.placeIata, to: airport };
    setBoardRoute(route);
    // The board folds away: bring the "Finding…" line into view in its place.
    showFlightCard();
    lookUp(f.number, f.flightDate, route);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!manual && flights && flights.length > 1 && !flight) return setError("Choose which route of the flight you're on.");
    if (!manual && !flight) {
      if (looksLikeFlightNumber(flightNumber) && !looking && !lookupError) lookUp();
      return setError(
        looking || looksLikeFlightNumber(flightNumber)
          ? "We're still finding your flight. Try again in a moment, or enter the details by hand."
          : "Enter your flight number, like 6E 2131.",
      );
    }
    if (manual && !manualAirport) return setError("Choose the airport from the list.");
    if (!address) return setError("Choose your address.");
    if (toAirport && !leaveBy) return setError("Choose when you want to leave.");
    if (flightDate < today) return setError("Pick today or a later date.");
    if (toAirport && new Date(leaveBy).getTime() < Date.now() - 5 * 60_000) return setError("Your leave time has already passed. Pick a later time above, or tap Leave now.");
    const flightAt = flightIsoOf(manual ? manualTime : flightEnd?.time);
    const before = flightAt ? (Date.parse(flightAt) - new Date(leaveBy).getTime()) / 60_000 : null;
    if (toAirport && before !== null && (before < 30 || before > 8 * 60)) {
      return setError("Pick a leave-by time between 30 minutes and 8 hours before your flight.");
    }
    if (manual && toAirport && manualTime && new Date(manualTime).getTime() < Date.now()) {
      return setError("That departure time has already passed.");
    }
    // Every new trip starts with the safety note; saving happens once it's ticked.
    setShowSafety(true);
  }

  function save() {
    setShowSafety(false);
    if (!address) return;
    startSaving(async () => {
      const result = await createTrip({
        direction,
        flightNumber,
        flightDate,
        legIndex: manual ? null : legIndex,
        route: manual ? undefined : (boardRoute ?? undefined),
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
        verifiedOnly,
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
        {/* Two equal columns lined up at the bottom, with a fixed height: phones draw a date box
            at its own size once a date is in it, which pushed it out of line with the number. */}
        {!finding && (
        <div className="grid grid-cols-2 items-end gap-2">
          <div>
            <label className="label" htmlFor="flight">
              Flight number
            </label>
            <input
              id="flight"
              className="field h-[3.125rem] uppercase"
              placeholder="6E 2131"
              value={flightNumber}
              onBlur={() => canLookUp && lookupKey !== lastLookup.current && lookUp()}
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
              className="field h-[3.125rem] min-w-0 appearance-none"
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
        )}

        {!manual && !flight && !lookupError && (typing || looking) && (
          <div id="flight-status" className="flex scroll-mt-20 items-center justify-between gap-3 text-sm">
            {looking ? (
              <p
                className="flex flex-1 items-center gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-3 font-medium text-sky-800"
                role="status"
                aria-live="polite"
              >
                <Spinner className="h-5 w-5 text-sky-700" />
                Finding {normalizeFlightNumber(flightNumber)}…
              </p>
            ) : (
              <p className="text-slate-500" aria-live="polite">
                {flights ? "" : "We'll find your flight times for you."}
              </p>
            )}
            {/* Typing a flight in is a fallback: it only appears once a search has finished. */}
            {flights && !looking && (
              <button type="button" className="shrink-0 py-2 font-medium text-sky-700" onClick={() => setManual(true)}>
                Can&apos;t find your flight?
              </button>
            )}
          </div>
        )}

        {typing && !manual && !flight && !looking && (
          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-left text-sm"
            onClick={() => (setTyping(false), setFlightNumber(""), resetFlight())}
          >
            <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5 shrink-0 text-sky-700">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-sky-800">Don&apos;t know your flight number?</span>
              <span className="block text-slate-600">Find my flight on the {toAirport ? "departures" : "arrivals"} board</span>
            </span>
            <span aria-hidden className="text-sky-700">›</span>
          </button>
        )}

        {finding && !flight && !looking && !lookupError && (
          <FindMyFlight
            direction={direction}
            today={today}
            onPick={pickFromBoard}
            scrollOnOpen={false}
            initialDate={initial.date}
            initialPlace={initial.place}
          />
        )}
        {finding && !flight && !looking && !lookupError && (
          <button type="button" className="flex w-full items-center justify-center gap-1.5 py-2 text-sm font-medium text-sky-700" onClick={typeNumber}>
            Know your flight number? <span className="font-semibold underline">Type it instead</span>
          </button>
        )}

        {lookupError && (
          <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            <p>{lookupError}</p>
            <div className="flex gap-4">
              <button type="button" className="py-1 font-semibold underline" onClick={() => setManual(true)}>
                Enter details by hand
              </button>
              <button type="button" className="py-1 font-semibold underline" onClick={() => lookUp()}>
                Try again
              </button>
            </div>
          </div>
        )}

        {showLegChoice && flights && (
          <fieldset className="space-y-2">
            <legend className="label">
              {sameRoute
                ? "This flight runs on more than one day around that date. Check the day it leaves: which one are you on?"
                : "This flight number flies more than one route that day. Which one are you on?"}
            </legend>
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
                  onChange={() => pickLeg(i)}
                  // Tapping the route that's already chosen (after "Change route") fires no change, only a click.
                  onClick={() => legIndex === i && pickLeg(i)}
                />
                {sameRoute ? (
                  // Same route twice (an overnight flight on two nights): the day it leaves is what differs.
                  <span>
                    <span className="block font-semibold">Leaves {formatTime(f.departure.time)}</span>
                    <span className="block text-slate-600">
                      {f.departure.city || f.departure.iata} ({f.departure.iata}) → {f.arrival.city || f.arrival.iata} ({f.arrival.iata}) · lands{" "}
                      {formatTime(f.arrival.time)}
                    </span>
                  </span>
                ) : (
                  <span>
                    <span className="block font-semibold">
                      {f.departure.city || f.departure.iata} ({f.departure.iata}) → {f.arrival.city || f.arrival.iata} ({f.arrival.iata})
                    </span>
                    <span className="block text-slate-600">
                      Departs {formatTime(f.departure.time)} · lands {formatTime(f.arrival.time)}
                    </span>
                  </span>
                )}
              </label>
            ))}
          </fieldset>
        )}

        {flight && flightEnd && !showLegChoice && (
          // Looks settled rather than tappable. Riders tap it anyway, so a tap moves them on to the address.
          <div
            role="group"
            id="flight-card"
            aria-label="Your flight"
            className="flex scroll-mt-20 items-start gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm"
            onClick={(e) => {
              if (!(e.target as HTMLElement).closest("button")) goToNextField();
            }}
          >
            <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                <path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z" clipRule="evenodd" />
              </svg>
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">{flights && flights.length > 1 ? (sameRoute ? "Your flight" : "Your route") : "Flight found"}</p>
                <button
                  type="button"
                  className="-my-2 -mr-2 shrink-0 px-2 py-2 text-sm font-medium text-sky-700"
                  onClick={() => (flights && flights.length > 1 ? setPickingLeg(true) : changeFlight())}
                >
                  {flights && flights.length > 1 ? (sameRoute ? "Change day" : "Change route") : "Change"}
                </button>
              </div>
              <p className="font-semibold text-slate-900">
                {flight.airline} {flight.number}: {flight.departure.iata} → {flight.arrival.iata}
              </p>
              <BigTime iso={flightEnd.time} label={toAirport ? "Departs" : "Lands"} className="mt-2" />
              <p className="mt-1 text-slate-700">
                {flightEnd.name}
                {flightEnd.terminal ? `, Terminal ${flightEnd.terminal}` : ""}
              </p>
              {!toAirport && (
                <p className="mt-1 text-slate-600">
                  We&apos;ll match you for about {flight.isInternational ? "75" : "45"} minutes after landing, and update it if the
                  flight is delayed.
                </p>
              )}
            </div>
          </div>
        )}

        {manual && (
          <div className="card space-y-3">
            <button
              type="button"
              className="text-sm font-medium text-sky-700"
              onClick={() => {
                setManual(false);
                setLookupError(null);
                lastLookup.current = "";
              }}
            >
              ← Find it by flight number instead
            </button>
            <p className="text-sm text-slate-600">
              We&apos;ll keep trying to find your flight so we can tell you about delays. Until then, other riders see &quot;Flight not
              checked&quot;.
            </p>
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

        {knownAirport && <AirportRiderCount airport={knownAirport} direction={direction} />}
      </section>

      <AddressInput label={toAirport ? "Pickup address" : "Drop-off address"} value={address} onChange={setAddress} />

      {toAirport && leaveBy && flightIsoOf(manual ? manualTime : flightEnd?.time) && (
        <LeaveTimePicker value={leaveBy} onChange={setLeaveBy} flightIso={flightIsoOf(manual ? manualTime : flightEnd?.time)!} min={now} />
      )}

      <div className="space-y-4">
        <Segmented
          label="How many people are travelling?"
          hint="Including you. Each person takes a seat in the cab."
          options={[1, 2]}
          value={seats}
          onChange={setSeats}
        />
        <Segmented
          label="How many check-in bags are you carrying?"
          hint="Large suitcases that go in the boot. Cabin bags and backpacks don't count."
          options={[0, 1, 2, 3]}
          value={bags}
          onChange={setBags}
        />
      </div>

      <label className="card flex items-start gap-3">
        <input type="checkbox" checked={sameGender} onChange={(e) => setSameGender(e.target.checked)} className="mt-0.5 h-5 w-5 accent-sky-700" />
        <span>
          <span className="block font-medium">Only match me with riders of my gender</span>
          <span className="text-sm text-slate-500">
            On by default for women. Gender is checked only for riders with the ID verified badge, so also look at their photo and
            badges.
          </span>
        </span>
      </label>

      <label className="card flex items-start gap-3">
        <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} className="mt-0.5 h-5 w-5 accent-sky-700" />
        <span>
          <span className="block font-medium">Only verified riders</span>
          <span className="text-sm text-slate-500">
            Riders who verified their ID with DigiLocker or whose boarding pass matched their name and flight. Safer, but you may see
            fewer matches until more riders verify.
          </span>
        </span>
      </label>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <button className="btn-primary w-full" disabled={saving}>
        {saving ? "Saving…" : "Find ride buddies"}
      </button>
      {showSafety && <SafetyNote confirmLabel="Find ride buddies" onConfirm={save} onClose={closeSafety} />}
    </form>
  );
}

/** A row of one-tap choices, used for seats and bags. */
function Segmented({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  options: number[];
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      {hint && <p className="-mt-1 mb-2 text-xs text-slate-500">{hint}</p>}
      <div className="flex gap-1 rounded-xl bg-slate-200 p-1">
        {options.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            onClick={() => onChange(n)}
            className={`min-w-11 flex-1 rounded-lg py-2.5 text-sm font-semibold ${value === n ? "bg-white shadow-sm" : "text-slate-600"}`}
          >
            {n}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
