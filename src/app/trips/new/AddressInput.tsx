"use client";

import { useEffect, useRef, useState } from "react";
import type { Suggestion } from "@/lib/places";
import { getAddressAt, getPlace } from "../actions";

export type ChosenAddress = {
  address: string;
  area: string;
  lat: number;
  lng: number;
  /** Area names Google suggests for this address, best first. */
  areas?: string[];
  /** For current location: how far off the position may be, in metres. */
  accuracy?: number;
  /** OpenStreetMap data must be credited where it is shown. */
  source?: "google" | "osm";
};

// Beyond this the 2 km matching gets unreliable, so riders are asked to check.
const POOR_ACCURACY_M = 300;

function locate(highAccuracy: boolean) {
  return new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: highAccuracy,
      timeout: highAccuracy ? 10_000 : 15_000,
      maximumAge: 60_000,
    }),
  );
}

export function AddressInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ChosenAddress | null;
  onChange: (value: ChosenAddress | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  // One billing session per address search, as Google recommends.
  const session = useRef<string>("");

  useEffect(() => {
    if (value || query.trim().length < 3) return;
    if (!session.current) session.current = crypto.randomUUID();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/places/autocomplete?q=${encodeURIComponent(query)}&session=${session.current}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setMessage(data.error ?? `Address search isn't working right now (HTTP ${res.status}). Use your current location instead.`);
          setSuggestions([]);
        } else {
          const found: Suggestion[] = data.suggestions ?? [];
          setMessage(found.length ? null : "No matching addresses. Try a street or landmark name.");
          setSuggestions(found);
        }
      } catch {
        setMessage("Couldn't search addresses. Check your connection and try again.");
        setSuggestions([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, value]);

  async function choose(s: Suggestion) {
    setSuggestions([]);
    setMessage(null);
    const result = await getPlace(s.placeId, session.current);
    session.current = "";
    if (result.error || !result.place) return setMessage(result.error ?? "Couldn't load that address.");
    setQuery(`${s.main}, ${s.secondary}`);
    onChange(result.place);
  }

  async function locateMe() {
    if (!("geolocation" in navigator)) return setMessage("This browser can't share your location. Type your address instead.");
    setLocating(true);
    setMessage(null);
    let pos: GeolocationPosition;
    try {
      // GPS first; indoors it can time out, so fall back to the faster network-based position.
      pos = await locate(true).catch((e: GeolocationPositionError) => (e.code === e.PERMISSION_DENIED ? Promise.reject(e) : locate(false)));
    } catch (e) {
      setLocating(false);
      const denied = (e as GeolocationPositionError)?.code === 1;
      return setMessage(
        denied
          ? "Location is blocked for Airbuddy. Allow it in your browser's site settings (on iPhone: Settings, Privacy, Location Services), or type your address."
          : "Couldn't find your location. Try again outside or near a window, or type your address.",
      );
    }
    const { latitude: lat, longitude: lng, accuracy } = pos.coords;
    const found = await getAddressAt(lat, lng).catch(() => null);
    setLocating(false);
    onChange({
      address: found?.address ? `Near ${found.address}` : "Current location",
      area: found?.area ?? "",
      areas: found?.areas ?? [],
      lat,
      lng,
      accuracy: Math.round(accuracy),
      source: found?.source,
    });
  }

  return (
    <div>
      {/* Once an address is chosen the search box is gone, so the label names the chosen card instead. */}
      {value ? (
        <p className="label" id="address-label">
          {label}
        </p>
      ) : (
        <label className="label" htmlFor="address">
          {label}
        </label>
      )}
      {value ? (
        <div className="card space-y-3" role="group" aria-labelledby="address-label">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm">{value.address}</p>
              {value.source === "osm" && <p className="mt-0.5 text-[11px] text-slate-400">Address © OpenStreetMap contributors</p>}
            </div>
            <button
              type="button"
              className="-my-2 shrink-0 px-2 py-2 text-sm font-medium text-sky-700"
              onClick={() => {
                onChange(null);
                setQuery("");
              }}
            >
              Change
            </button>
          </div>
          {value.accuracy !== undefined && value.accuracy > POOR_ACCURACY_M && (
            <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
              Your location is only accurate to about {value.accuracy >= 1000 ? `${(value.accuracy / 1000).toFixed(1)} km` : `${value.accuracy} m`}, so
              matches may be off. For better matches, tap Change and type your address.
            </p>
          )}
          <div>
            <label className="label" htmlFor="area">
              Area shown to other riders
            </label>
            {value.areas && value.areas.length > 1 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {value.areas.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => onChange({ ...value, area: a })}
                    className={`rounded-full border px-3 py-1.5 text-sm ${
                      value.area === a ? "border-sky-700 bg-sky-50 font-medium text-sky-800" : "border-slate-300 text-slate-700"
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            )}
            <input
              id="area"
              className="field"
              placeholder="e.g. Indiranagar"
              value={value.area}
              maxLength={60}
              onChange={(e) => onChange({ ...value, area: e.target.value })}
              required
            />
          </div>
        </div>
      ) : (
        <div className="relative space-y-2">
          <input
            id="address"
            className="field"
            placeholder="Start typing your address"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
          {suggestions.length > 0 && (
            <ul className="absolute inset-x-0 top-14 z-20 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
              {suggestions.map((s) => (
                <li key={s.placeId}>
                  <button type="button" onClick={() => choose(s)} className="w-full px-3 py-2.5 text-left hover:bg-slate-50">
                    <span className="block text-sm font-medium">{s.main}</span>
                    <span className="block text-xs text-slate-500">{s.secondary}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={locateMe} disabled={locating} className="py-2 text-sm font-medium text-sky-700">
            {locating ? "Finding you…" : "📍 Use my current location"}
          </button>
        </div>
      )}
      {message && <p className="mt-2 text-sm text-amber-700">{message}</p>}
      <p className="mt-1 text-xs text-slate-500">Never shown to other riders. They only see your area and distance.</p>
    </div>
  );
}
