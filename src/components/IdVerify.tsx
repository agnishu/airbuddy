"use client";

import { useFormStatus } from "react-dom";

/** Small green badge for riders whose ID was verified through DigiLocker. */
export function IdVerifiedBadge({ small = false }: { small?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-100 font-semibold text-sky-800 ${small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"}`}>
      <svg viewBox="0 0 24 24" className={small ? "h-3 w-3" : "h-4 w-4"} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="9" cy="12" r="2" />
        <path d="M14 10h4M14 14h3" />
      </svg>
      ID verified
    </span>
  );
}

function StartButton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primary w-full" disabled={pending}>
      {pending ? "Opening DigiLocker…" : "Verify with DigiLocker"}
    </button>
  );
}

/** Optional, once-per-profile ID check card. Shown on Profile and on a trip after it's added. */
export function IdVerifyCard({ action, back, compact = false }: { action: (formData: FormData) => Promise<void>; back: string; compact?: boolean }) {
  return (
    <form action={action} className="card space-y-3">
      <input type="hidden" name="back" value={back} />
      <div>
        <p className="font-semibold">{compact ? "Get more riders to say yes" : "Verify your ID (optional)"}</p>
        <p className="mt-1 text-sm text-slate-600">
          {compact
            ? "Riders trust an ID verified badge. It takes a minute with DigiLocker and you only do it once."
            : "Show other riders an ID verified badge. You only do it once, and it counts for every trip."}
        </p>
      </div>
      <StartButton />
      <p className="text-xs text-slate-500">
        You&apos;ll log in to DigiLocker (the government&apos;s app) with the code sent to your Aadhaar-linked mobile and allow us to
        read your Aadhaar. We use your name and gender from it, which replace the ones on your profile, and keep only the date you were
        verified. We never store your Aadhaar number, date of birth, address or photo.
      </p>
    </form>
  );
}
