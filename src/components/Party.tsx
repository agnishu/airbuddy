import { partyLabel } from "@/lib/party";

function PersonIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-4 w-4">
      <circle cx="10" cy="6" r="3.5" />
      <path d="M3.5 17.5c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6z" />
    </svg>
  );
}

function SuitcaseIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="h-4 w-4">
      <rect x="4" y="6" width="12" height="11" rx="2" />
      <path d="M7.5 6V4.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V6M8 9.5v4.5M12 9.5v4.5" strokeLinecap="round" />
    </svg>
  );
}

/** People and check-in bags as icons with counts, e.g. [person] 2 [suitcase] 1. */
export function PartyIcons({ seats, bags }: { seats: number; bags: number }) {
  return (
    <span role="img" aria-label={partyLabel(seats, bags)} title={partyLabel(seats, bags)} className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
        <PersonIcon />
        {seats}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
        <SuitcaseIcon />
        {bags}
      </span>
    </span>
  );
}

/** Shown on a match when both parties together won't fit a regular cab. */
export function BiggerCarNote({ seats, bags }: { seats: number; bags: number }) {
  return (
    <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
      <span className="font-semibold">Bigger car needed.</span> Together you&apos;re {seats} {seats === 1 ? "person" : "people"} with {bags}{" "}
      check-in {bags === 1 ? "bag" : "bags"}, which is a squeeze for a regular cab. Book an SUV or XL.
    </p>
  );
}
