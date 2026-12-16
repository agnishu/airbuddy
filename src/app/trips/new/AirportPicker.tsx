"use client";

import { useEffect, useState } from "react";
import { searchAirports, type Airport, type AirportRow } from "@/lib/airportSearch";

let rowsPromise: Promise<AirportRow[]> | null = null;
/** The airport list is loaded only when someone needs it (about 75 KB). */
function loadRows() {
  rowsPromise ??= import("@/lib/airports.json").then((m) => m.default as unknown as AirportRow[]);
  return rowsPromise;
}

/** Search box for an airport by city, airport name or code. Calls onChange with the IATA code. */
export function AirportPicker({
  value,
  onChange,
  id = "airport",
  required = true,
  autoFocus = false,
}: {
  value: string;
  onChange: (iata: string) => void;
  id?: string;
  required?: boolean;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<AirportRow[] | null>(null);
  const [chosen, setChosen] = useState<Airport | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    loadRows().then(setRows, () => setRows([]));
  }, []);

  const results = rows ? searchAirports(rows, query) : [];

  if (value && chosen?.iata === value) {
    return (
      <div className="field flex items-center justify-between gap-2">
        <span className="min-w-0 truncate">
          <span className="font-semibold">{chosen.city || chosen.name}</span> · {chosen.name} ({chosen.iata})
        </span>
        <button
          type="button"
          className="shrink-0 text-sm font-semibold text-sky-700"
          onClick={() => {
            onChange("");
            setChosen(null);
            setQuery("");
          }}
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        id={id}
        className="field"
        autoFocus={autoFocus}
        placeholder="City or airport, like Bengaluru"
        value={query}
        autoComplete="off"
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          onChange("");
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        required={required}
      />
      {open && query.trim().length >= 2 && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {!rows && <li className="p-3 text-sm text-slate-500">Loading airports…</li>}
          {rows && results.length === 0 && <li className="p-3 text-sm text-slate-500">No airport found. Try the city name.</li>}
          {results.map((a) => (
            <li key={a.iata}>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-sky-50"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setChosen(a);
                  onChange(a.iata);
                  setOpen(false);
                }}
              >
                <span className="w-10 shrink-0 font-mono font-semibold text-sky-700">{a.iata}</span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{a.city || a.name}</span>
                  <span className="block truncate text-slate-500">
                    {a.name}
                    {a.country !== "IN" ? ` · ${a.country}` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
