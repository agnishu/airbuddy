"use client";

import { useState } from "react";

export type ShareDetails = {
  partnerName: string;
  partnerArea: string;
  toAirport: boolean;
  airport: string;
  pickup: string | null;
  time: string;
  driver: string | null;
  link: string | null;
};

export function shareText(d: ShareDetails, location?: { lat: number; lng: number }) {
  const when = new Date(d.time).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const lines = [
    `I'm sharing a cab ${d.toAirport ? "to" : "from"} ${d.airport} with ${d.partnerName} (from ${d.partnerArea}), matched on Airbuddy.`,
    `${d.pickup ? `Pickup: ${d.pickup}, ` : "Around "}${when}.`,
  ];
  if (d.driver) lines.push(`Cab: ${d.driver}`);
  if (d.link) lines.push(`Track the ride: ${d.link}`);
  if (location) lines.push(`Where I am now: https://maps.google.com/?q=${location.lat.toFixed(5)},${location.lng.toFixed(5)}`);
  return lines.join("\n");
}

function currentPosition(): Promise<{ lat: number; lng: number } | undefined> {
  if (!navigator.geolocation) return Promise.resolve(undefined);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(undefined),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    ),
  );
}

/** Buttons that send the ride details (and where you are) to someone you trust. */
export function ShareTrip({ details }: { details: ShareDetails }) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function share(withLocation: boolean) {
    setBusy(true);
    setMessage(null);
    const location = withLocation ? await currentPosition() : undefined;
    const text = shareText(details, location);
    const note = withLocation && !location ? "Couldn't get your location, so only the trip details were shared. " : "";
    try {
      if (navigator.share) {
        await navigator.share({ text });
        if (note) setMessage(note.trim());
      } else {
        await navigator.clipboard.writeText(text);
        setMessage(`${note}Copied. Paste it into WhatsApp or a message to someone you trust.`);
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setMessage("Couldn't open sharing. Take a screenshot of this chat instead.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => share(true)} disabled={busy} className="btn-primary w-full text-sm">
          Share my location
        </button>
        <button type="button" onClick={() => share(false)} disabled={busy} className="btn-secondary w-full text-sm">
          Share trip details
        </button>
      </div>
      {message && <p className="rounded-lg bg-slate-100 p-2 text-sm text-slate-700">{message}</p>}
      <details className="text-xs text-slate-600">
        <summary className="cursor-pointer font-medium text-sky-800">Keep sharing live location for the whole ride</summary>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>WhatsApp: open the chat with family, tap the attach (📎) button, then Location, then Share live location.</li>
          <li>Google Maps: tap your profile photo, then Location sharing, and pick who can see you.</li>
        </ul>
      </details>
    </div>
  );
}
