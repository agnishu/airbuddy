"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAddressAt } from "@/app/trips/actions";
import { locationMessage, mapsLink, type SharedLocation } from "@/lib/locationMessage";
import { flushNotifications } from "@/lib/notifyClient";

/** Where the phone is now, or a reason it couldn't be found. */
export function currentPosition(): Promise<{ lat: number; lng: number } | { error: string }> {
  if (!navigator.geolocation) return Promise.resolve({ error: "This browser can't share your location." });
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) =>
        resolve({
          error:
            e.code === e.PERMISSION_DENIED
              ? "Location is off for Airbuddy. Allow it in your browser settings, or type your pickup point instead."
              : "Couldn't find where you are. Try again in a moment, or type your pickup point.",
        }),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    ),
  );
}

/** The street address at a point, best effort: the pin still works without it. */
export async function addressAt(lat: number, lng: number) {
  try {
    return (await getAddressAt(lat, lng))?.address ?? null;
  } catch {
    return null;
  }
}

/** A shared pin: open it in Maps, or copy the address to paste into Uber as a stop. */
export function PinCard({ pin, label, tone = "light" }: { pin: SharedLocation; label: string; tone?: "light" | "amber" }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(pin.address ?? `${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className={`space-y-2 rounded-xl p-3 text-sm ${tone === "amber" ? "bg-white/70" : "bg-white shadow-sm"}`}>
      <p className="flex items-start gap-1.5">
        <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0 text-red-600" fill="currentColor" aria-hidden>
          <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
        </svg>
        <span>
          <span className="font-semibold">{label}</span>
          {pin.address && <span className="block text-slate-700">{pin.address}</span>}
        </span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <a href={mapsLink(pin.lat, pin.lng)} target="_blank" rel="noopener noreferrer" className="btn-secondary py-1.5 text-sm">
          Open in Maps
        </a>
        <button type="button" onClick={copy} className="btn-secondary py-1.5 text-sm">
          {copied ? "Copied" : pin.address ? "Copy address" : "Copy pin"}
        </button>
      </div>
    </div>
  );
}

/**
 * Sends a pin to the chat: the given place (such as the rider's own drop-off address), or where the
 * phone is now. Returns an error to show, or null.
 */
export async function sendMyLocation(
  supabase: SupabaseClient,
  requestId: string,
  userId: string,
  place?: { lat: number; lng: number; address: string },
): Promise<string | null> {
  const pos = place ?? (await currentPosition());
  if ("error" in pos) return pos.error;
  const address = place ? place.address : await addressAt(pos.lat, pos.lng);
  const { error } = await supabase
    .from("messages")
    .insert({ request_id: requestId, sender_id: userId, body: locationMessage(pos.lat, pos.lng, address) });
  if (error) return "Location not sent. Try again.";
  flushNotifications();
  return null;
}
