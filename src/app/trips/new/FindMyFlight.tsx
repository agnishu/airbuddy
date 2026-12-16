"use client";

import { useEffect, useRef, useState } from "react";
import {
  POPULAR_AIRLINES,
  POPULAR_AIRPORTS,
  SLOTS,
  airlineColor,
  filterBoard,
  halfOf,
  slotAt,
  stillRelevant,
  type BoardFlight,
  type SlotId,
} from "@/lib/flightBoard";
import type { Direction } from "@/lib/rideTime";
import { AirportPicker } from "./AirportPicker";

const LAST_AIRPORT = "airbuddy-board-airport";

function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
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

/**
 * "Find my flight": pick the day, airport, rough time and airline, then tap the flight on a board
 * like the ones at the airport. Departures for trips to the airport, arrivals for trips from it.
 */
export function FindMyFlight({
  direction,
  today,
  onPick,
  onClose,
}: {
  direction: Direction;
  today: string;
  onPick: (flight: BoardFlight, airport: string) => void;
  onClose: () => void;
}) {
  const toAirport = direction === "to_airport";
  const tomorrow = addDays(today, 1);
  const [date, setDate] = useState(today);
  const [otherDate, setOtherDate] = useState(false);
  // The airport the rider used last time comes pre-picked. (This only shows after a tap, so it
  // never renders on the server.)
  const [airport, setAirport] = useState(() => {
    const last = typeof window === "undefined" ? null : localStorage.getItem(LAST_AIRPORT);
    return last && /^[A-Z]{3}$/.test(last) ? last : "";
  });
  const [otherAirport, setOtherAirport] = useState(() => !!airport && !POPULAR_AIRPORTS.some((a) => a.iata === airport));
  const [slot, setSlot] = useState<SlotId>(() => slotAt(new Date().getHours()));
  const [airline, setAirline] = useState<string | null>(null);
  const [board, setBoard] = useState<{ key: string; flights: BoardFlight[]; error?: string } | null>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const half = halfOf(slot);
  const key = airport ? `${airport}|${date}|${direction}|${half}` : "";

  useEffect(() => {
    if (!key || board?.key === key) return;
    let stale = false;
    fetch(`/api/flight/board?airport=${airport}&date=${date}&direction=${direction}&half=${half}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (!stale) setBoard({ key, flights: data.flights });
      })
      .catch((e) => {
        if (!stale) setBoard({ key, flights: [], error: e instanceof Error && e.message ? e.message : "Couldn't load the flight board." });
      });
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key covers airport, date, direction and half
  }, [key]);

  const loading = !!key && board?.key !== key;
  const error = board?.key === key ? board.error : undefined;
  const all = board?.key === key ? stillRelevant(board.flights, direction) : [];
  const inSlot = filterBoard(all, slot, null);
  const shown = filterBoard(all, slot, airline);
  const count = (code: string) => filterBoard(inSlot, slot, code).length;
  const others = count("other");

  function chooseAirport(iata: string) {
    setAirport(iata);
    if (iata) localStorage.setItem(LAST_AIRPORT, iata);
  }

  return (
    <div ref={top} className="card scroll-mt-4 space-y-4" role="region" aria-label="Find my flight">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">Find my flight</p>
          <p className="text-sm text-slate-500">{toAirport ? "Pick where you fly from, and tap your flight." : "Pick where you land, and tap your flight."}</p>
        </div>
        <button type="button" className="-mr-2 -mt-1 shrink-0 px-2 py-1 text-sm font-medium text-sky-700" onClick={onClose}>
          Close
        </button>
      </div>

      <Row label="Day">
        <Chip on={!otherDate && date === today} onClick={() => (setOtherDate(false), setDate(today))}>
          Today
        </Chip>
        <Chip on={!otherDate && date === tomorrow} onClick={() => (setOtherDate(false), setDate(tomorrow))}>
          Tomorrow
        </Chip>
        <Chip on={otherDate} onClick={() => setOtherDate(true)}>
          Other date
        </Chip>
      </Row>
      {otherDate && (
        <input
          type="date"
          aria-label="Flight date"
          className="field"
          min={today}
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
      )}

      <Row label={toAirport ? "Flying from" : "Landing at"}>
        {POPULAR_AIRPORTS.map((a) => (
          <Chip key={a.iata} on={!otherAirport && airport === a.iata} onClick={() => (setOtherAirport(false), chooseAirport(a.iata))}>
            {a.city}
          </Chip>
        ))}
        <Chip on={otherAirport} onClick={() => (setOtherAirport(true), setAirport(""))}>
          Other
        </Chip>
      </Row>
      {otherAirport && (
        <AirportPicker id="board-airport" required={false} autoFocus={!airport} value={airport} onChange={chooseAirport} />
      )}

      <Row label="Time">
        {SLOTS.map((s) => (
          <Chip key={s.id} on={slot === s.id} onClick={() => setSlot(s.id)} label={`${s.label}, ${s.hint}`}>
            {s.label} <span className={slot === s.id ? "text-sky-100" : "text-slate-400"}>{s.hint}</span>
          </Chip>
        ))}
      </Row>

      {airport && inSlot.length > 0 && (
        <Row label="Airline">
          <Chip on={airline === null} onClick={() => setAirline(null)}>
            All {inSlot.length}
          </Chip>
          {POPULAR_AIRLINES.filter((a) => count(a.code) > 0).map((a) => (
            <Chip key={a.code} on={airline === a.code} onClick={() => setAirline(a.code)}>
              {a.name} {count(a.code)}
            </Chip>
          ))}
          {others > 0 && (
            <Chip on={airline === "other"} onClick={() => setAirline("other")}>
              Others {others}
            </Chip>
          )}
        </Row>
      )}

      {!airport ? (
        <p className="text-sm text-slate-500">{toAirport ? "Choose the airport you fly from." : "Choose the airport you land at."}</p>
      ) : loading ? (
        <p className="text-sm text-slate-500" aria-live="polite">
          Loading {toAirport ? "departures" : "arrivals"}…
        </p>
      ) : error ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{error}</p>
      ) : (
        <div className="overflow-hidden rounded-xl bg-slate-900 text-slate-100">
          <div className="flex items-center justify-between bg-slate-800 px-3 py-2 text-[11px] font-semibold uppercase tracking-widest text-amber-300">
            <span>{toAirport ? `Departures · ${airport}` : `Arrivals · ${airport}`}</span>
            <span>{toAirport ? "To" : "From"}</span>
          </div>
          {shown.length === 0 ? (
            <p className="px-3 py-4 text-sm text-slate-300">
              No {toAirport ? "departures" : "arrivals"} in this time. Try another time or airline.
            </p>
          ) : (
            <ul className="max-h-[26rem] divide-y divide-slate-700/70 overflow-y-auto" aria-label={toAirport ? "Departures" : "Arrivals"}>
              {shown.map((f) => (
                <li key={`${f.number}-${f.at}`}>
                  <button
                    type="button"
                    disabled={f.cancelled}
                    onClick={() => onPick(f, airport)}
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
      )}
      <p className="text-xs text-slate-500">Times are scheduled times at the airport. We check your flight&apos;s live time once you pick it.</p>
    </div>
  );
}
