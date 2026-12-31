"use client";

import { useEffect, useRef, useState } from "react";
import {
  POPULAR_CITIES,
  SLOTS,
  airlineColor,
  filterBoard,
  halfOf,
  searchBoard,
  stillRelevant,
  topPlaces,
  type BoardFlight,
  type SlotId,
} from "@/lib/flightBoard";
import type { Direction } from "@/lib/rideTime";
import { AirportPicker } from "./AirportPicker";

const LAST_PLACE = "airbuddy-board-place";

/** Where the board is for: a city (maybe with two airports) or one airport from the search. */
type Place = { label: string; airports: { iata: string; name: string }[] };
export type BoardPlace = Place;
type Step = "day" | "place" | "time";

function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function shortDate(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** "Fri", "18" */
function dayParts(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return [d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }), String(d.getUTCDate())];
}

/** A small turning circle, for while something loads. */
export function Spinner({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />;
}

function rememberedPlace(): Place | null {
  if (typeof window === "undefined") return null;
  try {
    const p = JSON.parse(localStorage.getItem(LAST_PLACE) ?? "null");
    if (
      p &&
      typeof p.label === "string" &&
      Array.isArray(p.airports) &&
      p.airports.length > 0 &&
      p.airports.every((a: { iata?: string }) => /^[A-Z]{3}$/.test(a?.iata ?? ""))
    ) {
      return p;
    }
  } catch {}
  return null;
}

/** A one-tap choice. */
function Chip({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium ${
        on ? "border-sky-700 bg-sky-700 text-white" : "border-slate-300 bg-white text-slate-700"
      }`}
    >
      {children}
    </button>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="-mx-1 flex flex-wrap gap-2 px-1">{children}</div>
    </div>
  );
}

/** A choice already made, folded into one tappable pill to change it. */
function Picked({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value}. Change`}
      className="flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-sm font-semibold text-sky-900"
    >
      {value}
      <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 text-sky-700">
        <path d="M13.6 3.3a2 2 0 0 1 2.8 2.8l-8.5 8.5-3.6.9.9-3.6 8.4-8.6Z" />
      </svg>
    </button>
  );
}

/** Airline code in the airline's colour, standing in for its logo on the board. */
function AirlineBadge({ code }: { code: string }) {
  return (
    <span
      aria-hidden
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
      style={{ backgroundColor: airlineColor(code) }}
    >
      {code}
    </span>
  );
}

type Loaded = { flights: BoardFlight[]; error?: string };

/**
 * "Find my flight": pick the day, airport and rough time (each folds away once picked), then
 * narrow by destination if needed, and tap the flight on a board like the ones at the airport. Departures for trips to the
 * airport, arrivals for trips from it. A city with two airports shows both, each flight marked.
 */
export function FindMyFlight({
  direction,
  today,
  onPick,
  onClose,
  closeLabel = "Close",
  scrollOnOpen = true,
  initialDate,
  initialPlace,
}: {
  direction: Direction;
  today: string;
  onPick: (flight: BoardFlight, airport: string) => void;
  onClose?: () => void;
  closeLabel?: string;
  scrollOnOpen?: boolean;
  /** From a link (an invite or the home page): the day and airport, already picked. */
  initialDate?: string;
  initialPlace?: Place;
}) {
  const toAirport = direction === "to_airport";
  const tomorrow = addDays(today, 1);
  // The two weeks after tomorrow, one tap each.
  const laterDays = Array.from({ length: 12 }, (_, i) => addDays(today, i + 2));
  const [date, setDate] = useState<string | null>(initialDate ?? null);
  const [otherDate, setOtherDate] = useState(false);
  // A date further out, typed in the phone's own date box. Only used once "Show flights" is
  // tapped: phones fill that box with today as soon as it opens.
  const [laterDate, setLaterDate] = useState("");
  // The place the rider used last time comes pre-picked. (This only shows after a tap, so it
  // never renders on the server.)
  const [place, setPlace] = useState<Place | null>(initialPlace ?? rememberedPlace);
  const [searching, setSearching] = useState(false);
  const [slot, setSlot] = useState<SlotId | null>(null);
  const [open, setOpen] = useState<Step | null>(!initialDate ? "day" : !initialPlace ? "place" : "time");
  const [query, setQuery] = useState("");
  const [dest, setDest] = useState<string | null>(null);
  const [boards, setBoards] = useState<Record<string, Loaded>>({});
  const top = useRef<HTMLDivElement>(null);

  // Bring the panel into view once, when it opens, below the sticky page header (scroll-mt).
  // Not again on each step: the panel grows and shrinks in place, so the page stays still.
  useEffect(() => {
    if (scrollOnOpen) top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  /** After a choice: close that row and open the next one still to choose. */
  function next(after: { date?: string; place?: Place; slot?: SlotId }) {
    const d = after.date ?? date;
    const p = after.place ?? place;
    const s = after.slot ?? slot;
    setOpen(!d ? "day" : !p ? "place" : !s ? "time" : null);
  }

  function pickDate(d: string) {
    setDate(d);
    next({ date: d });
  }

  function pickPlace(p: Place) {
    setPlace(p);
    setDest(null);
    setSearching(false);
    localStorage.setItem(LAST_PLACE, JSON.stringify(p));
    next({ place: p });
  }

  function pickSlot(s: SlotId) {
    setSlot(s);
    setDest(null);
    next({ slot: s });
  }

  const ready = !!date && !!place && !!slot;
  const keys = ready ? place.airports.map((a) => `${a.iata}|${date}|${direction}|${halfOf(slot)}`) : [];
  const keysId = keys.join(",");

  useEffect(() => {
    if (!keysId) return;
    let stale = false;
    for (const key of keysId.split(",")) {
      if (boards[key]) continue;
      const [airport, day, dir, half] = key.split("|");
      fetch(`/api/flight/board?airport=${airport}&date=${day}&direction=${dir}&half=${half}`)
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error);
          if (!stale) setBoards((b) => ({ ...b, [key]: { flights: data.flights } }));
        })
        .catch((e) => {
          const error = e instanceof Error && e.message ? e.message : "Couldn't load the flight board.";
          if (!stale) setBoards((b) => ({ ...b, [key]: { flights: [], error } }));
        });
    }
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keysId covers what's asked for; boards is the answer
  }, [keysId]);

  const loaded = keys.map((k) => boards[k]);
  const loading = loaded.some((b) => !b);
  const errors = loaded.filter((b) => b?.error).map((b) => b!.error!);
  const twoAirports = (place?.airports.length ?? 0) > 1;
  const all =
    ready && !loading
      ? stillRelevant(
          loaded.flatMap((b, i) => b!.flights.map((f) => ({ ...f, airport: place.airports[i].iata }))),
          direction,
        ).sort((a, b) => a.at.localeCompare(b.at) || a.number.localeCompare(b.number))
      : [];
  const inSlot = slot ? filterBoard(all, slot, null) : [];
  const places = topPlaces(inSlot);
  // A destination chip from an earlier board stops counting.
  const activeDest = places.some((p) => p.iata === dest) ? dest : null;
  const shown = searchBoard(activeDest ? inSlot.filter((f) => f.placeIata === activeDest) : inSlot, query);
  const slotInfo = SLOTS.find((s) => s.id === slot);
  const dayLabel = date === today ? "Today" : date === tomorrow ? "Tomorrow" : date ? shortDate(date) : "";
  const airportName = (iata: string) => place?.airports.find((a) => a.iata === iata)?.name ?? iata;
  const placeLabel = toAirport ? "Flying from" : "Landing at";
  const showDay = open !== "day" && !!date;
  const showPlace = open !== "place" && !!place && !!date;
  const showTime = open !== "time" && !!slotInfo;

  return (
    <div ref={top} className="card scroll-mt-20 space-y-4" role="region" aria-label="Find my flight">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">Find your flight</p>
          <p className="text-sm text-slate-500">{toAirport ? "Pick where you fly from, and tap your flight." : "Pick where you land, and tap your flight."}</p>
        </div>
        {onClose && (
          <button type="button" className="-mr-2 -mt-1 shrink-0 px-2 py-1 text-sm font-medium text-sky-700" onClick={onClose}>
            {closeLabel}
          </button>
        )}
      </div>

      {/* Choices already made, folded away. Tap one to change it. */}
      {(showDay || showPlace || showTime) && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Your choices">
          {showDay && <Picked label="Day" value={dayLabel} onClick={() => setOpen("day")} />}
          {showPlace && <Picked label={placeLabel} value={place!.label} onClick={() => setOpen("place")} />}
          {showTime && <Picked label="Time" value={`${slotInfo!.label} ${slotInfo!.hint}`} onClick={() => setOpen("time")} />}
        </div>
      )}

      {open === "day" && (
        <>
          <Row label="Day">
            <Chip on={!otherDate && date === today} onClick={() => (setOtherDate(false), pickDate(today))}>
              Today
            </Chip>
            <Chip on={!otherDate && date === tomorrow} onClick={() => (setOtherDate(false), pickDate(tomorrow))}>
              Tomorrow
            </Chip>
            <Chip on={otherDate} onClick={() => setOtherDate(!otherDate)}>
              Other date
            </Chip>
          </Row>
          {otherDate && (
            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-2" role="group" aria-label="Next two weeks">
                {laterDays.map((d) => {
                  const [weekday, day] = dayParts(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={date === d}
                      aria-label={shortDate(d)}
                      onClick={() => pickDate(d)}
                      className={`rounded-xl border py-1.5 text-center ${
                        date === d ? "border-sky-700 bg-sky-700 text-white" : "border-slate-300 bg-white text-slate-700"
                      }`}
                    >
                      <span className={`block text-[11px] font-medium uppercase ${date === d ? "text-sky-100" : "text-slate-500"}`}>{weekday}</span>
                      <span className="block text-base font-semibold">{day}</span>
                    </button>
                  );
                })}
              </div>
              <div>
                <label className="label" htmlFor="board-later-date">
                  Later than that?
                </label>
                <div className="flex gap-2">
                  <input
                    id="board-later-date"
                    type="date"
                    className="field h-[3.125rem] w-full min-w-0 flex-1 appearance-none"
                    min={today}
                    value={laterDate}
                    onChange={(e) => setLaterDate(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-primary h-[3.125rem] shrink-0 px-4 text-sm"
                    disabled={!laterDate || laterDate < today}
                    onClick={() => pickDate(laterDate)}
                  >
                    Show flights
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {open === "place" && (
        <>
          <Row label={placeLabel}>
            {POPULAR_CITIES.map((c) => (
              <Chip
                key={c.city}
                on={!searching && place?.label === c.city}
                onClick={() => pickPlace({ label: c.city, airports: c.airports.map((a) => ({ ...a })) })}
              >
                {c.city}
              </Chip>
            ))}
            <Chip on={searching} onClick={() => setSearching(true)}>
              Other
            </Chip>
          </Row>
          {searching && (
            <AirportPicker
              id="board-airport"
              required={false}
              autoFocus
              value=""
              onChange={(iata) => iata && pickPlace({ label: iata, airports: [{ iata, name: iata }] })}
            />
          )}
        </>
      )}

      {open === "time" && (
        <Row label="Time">
          {SLOTS.map((s) => (
            <Chip key={s.id} on={slot === s.id} onClick={() => pickSlot(s.id)} label={`${s.label}, ${s.hint}`}>
              {s.label} <span className={slot === s.id ? "text-sky-100" : "text-slate-400"}>{s.hint}</span>
            </Chip>
          ))}
        </Row>
      )}

      {ready && !loading && places.length > 1 && (
        <Row label={toAirport ? "Flying to" : "Flying from"}>
          <Chip on={activeDest === null} onClick={() => setDest(null)}>
            Anywhere
          </Chip>
          {places.map((p) => (
            <Chip
              key={p.iata}
              on={activeDest === p.iata}
              onClick={() => {
                setDest(activeDest === p.iata ? null : p.iata);
                setQuery("");
              }}
            >
              {p.name} {p.count}
            </Chip>
          ))}
        </Row>
      )}

      {ready && !loading && inSlot.length > 0 && (
        <input
          type="search"
          className="field"
          aria-label={toAirport ? "Search where you're flying to, or the flight number" : "Search where you're flying from, or the flight number"}
          placeholder={toAirport ? "Somewhere else? City or flight number" : "Somewhere else? City or flight number"}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setDest(null);
          }}
          enterKeyHint="search"
        />
      )}

      {ready &&
        (loading ? (
          // Board-shaped, so the page doesn't jump when the flights arrive.
          <div className="overflow-hidden rounded-xl bg-slate-900 text-slate-100" role="status" aria-live="polite">
            <div className="flex items-center gap-2 bg-slate-800 px-3 py-2.5 text-sm font-medium text-amber-300">
              <Spinner />
              Loading {toAirport ? "departures" : "arrivals"} at {place.label}…
            </div>
            <div className="divide-y divide-slate-700/70">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex animate-pulse items-center gap-3 px-3 py-3">
                  <span className="h-4 w-12 rounded bg-slate-700" />
                  <span className="h-8 w-8 rounded-lg bg-slate-700" />
                  <span className="flex-1 space-y-1.5">
                    <span className="block h-3.5 w-2/3 rounded bg-slate-700" />
                    <span className="block h-3 w-1/3 rounded bg-slate-800" />
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : errors.length === keys.length ? (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{errors[0]}</p>
        ) : (
          <div className="overflow-hidden rounded-xl bg-slate-900 text-slate-100">
            <div className="flex items-center justify-between gap-2 bg-slate-800 px-3 py-2 text-[11px] font-semibold uppercase tracking-widest text-amber-300">
              <span className="truncate">
                {toAirport ? "Departures" : "Arrivals"} · {place.label}
                {place.label === place.airports[0].iata ? "" : ` (${place.airports.map((a) => a.iata).join(" + ")})`}
              </span>
              <span>{toAirport ? "To" : "From"}</span>
            </div>
            {errors.length > 0 && <p className="bg-amber-900/40 px-3 py-2 text-xs text-amber-200">Some flights couldn&apos;t load: {errors[0]}</p>}
            {shown.length === 0 ? (
              <p className="px-3 py-4 text-sm text-slate-300">{query.trim()
                  ? `No ${toAirport ? "flights to" : "flights from"} "${query.trim()}" in this time. Check the spelling, or try another time.`
                  : `No ${toAirport ? "departures" : "arrivals"} in this time. Try another time.`}</p>
            ) : (
              <ul className="max-h-[26rem] divide-y divide-slate-700/70 overflow-y-auto" aria-label={toAirport ? "Departures" : "Arrivals"}>
                {shown.map((f) => (
                  <li key={`${f.airport}-${f.number}-${f.at}`}>
                    <button
                      type="button"
                      disabled={f.cancelled}
                      onClick={() => onPick(f, f.airport!)}
                      className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-800 disabled:opacity-50"
                    >
                      <span className="w-12 shrink-0 font-mono text-base font-semibold tabular-nums text-amber-300">{f.time}</span>
                      <AirlineBadge code={f.airlineCode} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">
                          {f.place} <span className="font-normal text-slate-400">{f.placeIata}</span>
                        </span>
                        <span className="block truncate text-xs text-slate-400">
                          {f.number.replace(/^([A-Z0-9]{2})/, "$1 ")}
                          {f.airline ? ` · ${f.airline}` : ""}
                          {f.alsoAs.length > 0 ? ` · also ${f.alsoAs.slice(0, 2).join(", ")}` : ""}
                        </span>
                        {twoAirports && (
                          <span className="mt-0.5 block truncate text-xs font-medium text-sky-300">
                            {toAirport ? "From" : "At"} {airportName(f.airport!)} ({f.airport})
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-right text-xs text-slate-400">
                        {f.cancelled ? <span className="font-semibold text-red-400">Cancelled</span> : f.terminal ? `T${f.terminal}` : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      {ready && <p className="text-xs text-slate-500">Times are scheduled times at the airport. We check your flight&apos;s live time once you pick it.</p>}
    </div>
  );
}
