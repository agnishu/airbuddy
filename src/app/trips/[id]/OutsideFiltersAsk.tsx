"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

function ProceedButton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primary w-full" disabled={pending}>
      {pending ? "Sending…" : "Proceed"}
    </button>
  );
}

/**
 * "Ask to share" for a ride outside the rider's own filters: first says it isn't their preferred
 * choice, then lets them go back or send the request anyway.
 */
export function OutsideFiltersAsk({
  action,
  name,
  reasons = [],
  title = "Not your preferred choice",
  message,
  askLabel = "Ask to share",
}: {
  action: () => Promise<void>;
  name: string;
  reasons?: string[];
  title?: string;
  /** Replaces the "doesn't fit what you asked for" wording (used for the closest riders). */
  message?: string;
  askLabel?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="btn-secondary w-full" onClick={() => setAsking(true)}>
        {askLabel}
      </button>
    );
  }
  return (
    <form action={action} className="space-y-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200" role="alertdialog" aria-label={title}>
      <p className="font-semibold">{title}</p>
      <p>{message ?? `${name} ${reasons.join(" and ")}, which doesn't fit what you asked for. Send a request anyway?`}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary w-full" onClick={() => setAsking(false)}>
          Back
        </button>
        <ProceedButton />
      </div>
    </form>
  );
}
