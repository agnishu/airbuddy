"use client";

import { useState, useSyncExternalStore } from "react";
import { useFriendlyTime } from "@/components/BigTime";
import type { Direction } from "@/lib/rideTime";
import { inviteText } from "@/lib/tripLink";

const noSubscribe = () => () => {};

/**
 * "Invite a ride buddy": shares a link to this trip on WhatsApp (or any app). Whoever opens it
 * sees the airport, day, time and area, and gets Add a trip with those filled in.
 */
export function InviteBuddy({
  tripId,
  direction,
  airport,
  rideIso,
  area,
  noMatches,
}: {
  tripId: string;
  direction: Direction;
  airport: string;
  rideIso: string;
  area: string;
  /** Shown bigger when nobody matches yet. */
  noMatches: boolean;
}) {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const t = useFriendlyTime(rideIso);
  const [copied, setCopied] = useState(false);
  const url = `${origin}/invite/${tripId}`;
  const text = inviteText({ direction, airport, day: t.day, time: `${t.clock} ${t.period}`, area, url });

  async function shareElsewhere() {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  }

  return (
    <section className={`card space-y-3 ${noMatches ? "border-sky-300 bg-sky-50" : ""}`} aria-label="Invite a ride buddy">
      <div>
        <h2 className="font-semibold">Invite a ride buddy</h2>
        <p className="text-sm text-slate-600">
          {noMatches
            ? "Know someone flying around the same time? Friends, colleagues or a travel group. Send them your trip and split the fare."
            : "Know someone else flying around the same time? Send them your trip."}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <a
          href={origin ? `https://wa.me/?text=${encodeURIComponent(text)}` : undefined}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1fa855] px-3 py-2.5 text-sm font-semibold text-white"
        >
          <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z" />
          </svg>
          WhatsApp
        </a>
        <button type="button" className="btn-secondary w-full" onClick={shareElsewhere} disabled={!origin}>
          {copied ? "Copied" : "Other apps"}
        </button>
      </div>
    </section>
  );
}
