import Link from "next/link";
import { LocalTime } from "@/components/LocalTime";
import { flightBadge, minutesText, timesNoLongerFit, type FlightBadge, type PartnerFlight, type Reinstatable } from "@/lib/flightChanges";
import { PendingButton } from "@/components/PendingButton";

const tones = {
  late: "bg-amber-100 text-amber-900",
  early: "bg-sky-100 text-sky-900",
  cancelled: "bg-red-100 text-red-800",
};

/** Small "Delayed 50 min" / "Flight looks cancelled" pill. */
export function FlightBadgeTag({ badge }: { badge: FlightBadge }) {
  if (!badge) return null;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${tones[badge.tone]}`}>
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {badge.tone === "cancelled" ? <path d="M18 6 6 18M6 6l12 12" /> : <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>}
      </svg>
      {badge.text}
    </span>
  );
}

/**
 * One line about a buddy's flight: changed, cancelled, or times no longer fitting yours.
 * `link` adds "Open chat" for riders you're already talking to.
 */
export function PartnerFlightNote({ p, toAirport, link = false }: { p: PartnerFlight; toAirport: boolean; link?: boolean }) {
  const badge = flightBadge(p);
  const noFit = timesNoLongerFit(p);
  const chat = link && (p.status === "accepted" || p.status === "confirmed");
  const warn = p.cancelled || noFit;
  return (
    <div className={`rounded-xl p-3 text-sm ring-1 ${warn ? "bg-red-50 text-red-950 ring-red-200" : "bg-amber-50 text-amber-950 ring-amber-200"}`}>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{p.first_name}&apos;s flight {p.flight_number}</span>
        <FlightBadgeTag badge={badge} />
      </p>
      {p.cancelled ? (
        <p className="mt-1">They may not need the shared ride. Check with them before you plan around it.</p>
      ) : (
        <p className="mt-1">
          {toAirport ? "Now departs" : "Now lands"} at <LocalTime iso={p.flight_time} withDate={false} />
          {toAirport ? ". They planned to leave home at " : ", so they're ready at "}
          <LocalTime iso={p.ride_time} withDate={false} />.{" "}
          {noFit &&
            (p.plan_time
              ? Math.abs(p.minutes_apart) > 60
                ? `That's ${minutesText(p.minutes_apart)} from your time, so agree a new time or cancel.`
                : "That no longer fits your plan's pickup time, so agree a new time in the chat."
              : p.status === "pending"
                ? `That's ${minutesText(p.minutes_apart)} from your time, so this may no longer work.`
                : `That's ${minutesText(p.minutes_apart)} from your time, so agree a new time or cancel.`)}
        </p>
      )}
      {chat && (
        <Link href={`/chat/${p.request_id}`} className="mt-2 inline-block font-semibold underline">
          Open chat →
        </Link>
      )}
    </div>
  );
}

/** A ride or request that a cancelled flight cancelled, with a button to bring it back. */
export function ReinstateCard({ r, action }: { r: Reinstatable; action: () => Promise<void> }) {
  const what = r.was === "pending" ? "request" : r.was === "confirmed" ? "shared ride" : "chat";
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-800 ring-1 ring-slate-200">
      <p>
        {r.their_flight_cancelled ? (
          <>
            <strong>{r.first_name}&apos;s flight looks cancelled</strong>, so we cancelled your {what}.
          </>
        ) : (
          <>
            <strong>Your flight looks cancelled</strong>, so we cancelled your {what} with {r.first_name}.
          </>
        )}{" "}
        {r.their_flight_cancelled ? `If ${r.first_name} is still flying, bring it back.` : "Still flying? Bring it back."}
      </p>
      <form action={action}>
        <PendingButton className="btn-secondary w-full">Reinstate {what}</PendingButton>
      </form>
    </div>
  );
}
