"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { olaLink, uberLink, type BookingTrip } from "@/lib/rideLinks";
import { friendlyError } from "@/lib/friendlyError";
import { flushNotifications } from "@/lib/notifyClient";
import type { SharedLocation } from "@/lib/locationMessage";
import { createClient } from "@/lib/supabase/client";
import { PinCard, sendMyLocation } from "./PinCard";

export type BookingState = {
  bookerId: string | null;
  link: string | null;
  driver: string | null;
  pickup: string | null;
  drops: string | null;
};

/** After a ride is confirmed: one rider books the cab and shares the trip with the other. */
export function Booking({
  requestId,
  userId,
  partnerName,
  trip,
  state,
  uberClientId,
  olaToken,
  partnerPin,
  myPinSent,
}: {
  requestId: string;
  userId: string;
  partnerName: string;
  trip: BookingTrip;
  state: BookingState;
  uberClientId?: string;
  olaToken?: string;
  /** The newest location the partner sent in the chat. */
  partnerPin: SharedLocation | null;
  /** Whether I've sent a location in the chat. */
  myPinSent: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [link, setLink] = useState(state.link ?? "");
  const [driver, setDriver] = useState(state.driver ?? "");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);

  const iAmBooker = state.bookerId === userId;
  const booked = Boolean(state.link || state.driver);
  const fromAirport = trip.direction === "from_airport";
  const ola = olaLink(trip, olaToken);

  async function call(fn: string, args: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) {
      setError(friendlyError(error.message));
      return false;
    }
    flushNotifications();
    router.refresh();
    return true;
  }

  async function sendPin() {
    setSending(true);
    setError(null);
    // Trips from the airport: my drop-off is my own trip address, not where I'm standing at the airport.
    const problem = await sendMyLocation(
      supabase,
      requestId,
      userId,
      fromAirport ? { lat: trip.myLat, lng: trip.myLng, address: trip.myAddress } : undefined,
    );
    setSending(false);
    if (problem) return setError(problem);
    router.refresh();
  }

  async function copyDrops() {
    try {
      await navigator.clipboard.writeText(state.drops ?? "");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  // Nobody has claimed the booking yet.
  if (!state.bookerId) {
    return (
      <div className="card space-y-3 text-sm">
        <p className="font-semibold">Who&apos;s booking the cab?</p>
        <p className="text-slate-600">Whoever taps first books it, so you never both book a cab.</p>
        <button disabled={busy} onClick={() => call("claim_booking", { p_request_id: requestId })} className="btn-primary w-full">
          I&apos;ll book it
        </button>
        {error && <p className="text-red-700">{error}</p>}
      </div>
    );
  }

  // The booking as both riders see it once it's made.
  if (booked && !editing) {
    return (
      <div className="card space-y-2 text-sm">
        <p className="font-semibold">{iAmBooker ? "You booked the cab" : `${partnerName} booked the cab`}</p>
        {state.driver && <p>Driver: {state.driver}</p>}
        {state.link && (
          <a href={state.link} target="_blank" rel="noopener noreferrer" className="btn-secondary w-full py-2">
            Track the ride
          </a>
        )}
        {iAmBooker && (
          <button onClick={() => setEditing(true)} className="w-full text-sky-700">
            Edit booking details
          </button>
        )}
      </div>
    );
  }

  if (!iAmBooker) {
    return (
      <div className="card space-y-3 text-sm">
        <div>
          <p className="font-semibold">{partnerName} is booking the cab</p>
          <p className="mt-1 text-slate-600">You&apos;ll see the driver and a link to track the ride here once it&apos;s booked.</p>
        </div>
        <div className="rounded-xl bg-sky-50 p-3 text-sky-950">
          <p className="font-medium">
            {fromAirport
              ? `Send ${partnerName} your exact drop-off so they can add it as a stop in Uber`
              : `Send ${partnerName} your exact pickup spot so they can add it as a stop in Uber`}
          </p>
          {myPinSent && <p className="mt-1 text-xs">You&apos;ve sent a location in the chat. Send it again if you move.</p>}
          <button type="button" onClick={sendPin} disabled={sending} className="btn-primary mt-2 w-full py-2 text-sm">
            {sending ? "Sending…" : fromAirport ? "Send my drop-off address" : "Send where I am now"}
          </button>
          {fromAirport && <p className="mt-1 text-xs">Sends the address on your trip. Rather be dropped nearby? Type the spot in the chat.</p>}
        </div>
        {error && <p className="text-red-700">{error}</p>}
      </div>
    );
  }

  // I'm the booker: open Uber, then share what Uber shows.
  return (
    <div className="card space-y-3 text-sm">
      <p className="font-semibold">You&apos;re booking the cab</p>
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
        <p className="font-semibold">
          {fromAirport ? `Before you book: add ${partnerName}'s drop-off as a stop` : `Before you book: add ${partnerName}'s pickup as a stop`}
        </p>
        {partnerPin ? (
          <div className="mt-2">
            <PinCard pin={partnerPin} label={fromAirport ? `${partnerName}'s drop-off` : `${partnerName}'s pickup`} tone="amber" />
          </div>
        ) : fromAirport && state.drops ? (
          <div className="mt-1 flex items-start gap-2">
            <p className="flex-1">{state.drops}</p>
            <button onClick={copyDrops} className="shrink-0 font-semibold underline">
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        ) : (
          <p className="mt-1">
            {!fromAirport && state.pickup ? `Agreed pickup: ${state.pickup}. ` : ""}
            Ask {partnerName} to tap &quot;Send my location&quot; in the chat below for the exact spot.
          </p>
        )}
        <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-xs">
          <li>{partnerPin || (fromAirport && state.drops) ? "Copy the address above." : `Get the exact spot from ${partnerName} in the chat.`}</li>
          <li>Tap Book on Uber.</li>
          <li>
            In Uber, tap <span className="font-semibold">+</span> or &quot;Add stop&quot; next to the destination, paste the address, then confirm.
          </li>
        </ol>
        <p className="mt-1 text-xs">
          {fromAirport
            ? "If their stop is further than yours, make it the destination instead."
            : "Meeting at the same spot? No stop needed."}
        </p>
      </div>
      <div className={`grid gap-2 ${ola ? "grid-cols-2" : ""}`}>
        <a href={uberLink(trip, uberClientId)} target="_blank" rel="noopener noreferrer" className="btn w-full bg-black py-2.5 text-white">
          Book on Uber
        </a>
        {ola && (
          <a href={ola} target="_blank" rel="noopener noreferrer" className="btn w-full bg-lime-500 py-2.5 text-black">
            Book on Ola
          </a>
        )}
      </div>
      <p className="text-slate-600">
        {fromAirport ? (
          <>Uber opens with your current location as the pickup and your address as the destination.</>
        ) : (
          <>
            Uber opens with your current location as the pickup and {trip.airportLat !== null ? trip.airportName : "the airport"} as the
            destination.{state.pickup ? ` If you aren't at ${state.pickup} yet, change the pickup in Uber.` : ""}
            {trip.airportLat === null ? " Enter the airport in Uber." : ""}
          </>
        )}
      </p>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (await call("save_booking", { p_request_id: requestId, p_link: link, p_driver: driver })) setEditing(false);
        }}
        className="space-y-3 border-t border-slate-200 pt-3"
      >
        <p className="font-medium">Booked? Share it with {partnerName}</p>
        <div>
          <label className="label" htmlFor="tripLink">
            Trip link from Uber
          </label>
          <input
            id="tripLink"
            className="field"
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://…"
          />
          <p className="mt-1 text-xs text-slate-500">In Uber, tap &quot;Share trip status&quot; and copy the link.</p>
        </div>
        <div>
          <label className="label" htmlFor="driver">
            Driver, car and number plate
          </label>
          <input id="driver" className="field" value={driver} onChange={(e) => setDriver(e.target.value)} placeholder="e.g. Ravi, white Dzire, KA 01 AB 1234" maxLength={300} />
        </div>
        <button disabled={busy || (!link.trim() && !driver.trim())} className="btn-primary w-full">
          Share with {partnerName}
        </button>
      </form>
      {error && <p className="text-red-700">{error}</p>}
      <button disabled={busy} onClick={() => call("release_booking", { p_request_id: requestId })} className="w-full text-slate-500">
        I can&apos;t book it, let {partnerName} book
      </button>
    </div>
  );
}
