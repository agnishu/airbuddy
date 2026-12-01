"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

function SubmitButton({ label, danger }: { label: string; danger: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className={`btn w-full ${danger ? "bg-red-700 text-white hover:bg-red-800" : "btn-primary"}`} disabled={pending}>
      {pending ? "One moment…" : label}
    </button>
  );
}

/**
 * A button that asks "are you sure?" on the page before running a server action, so a stray tap
 * can't cancel a trip or a ride.
 */
export function ConfirmAction({
  action,
  label,
  question,
  confirmLabel,
  keepLabel = "Keep it",
  buttonClassName = "w-full py-3 text-sm font-medium text-red-700",
  danger = true,
}: {
  action: () => Promise<void>;
  label: string;
  question: string;
  confirmLabel: string;
  keepLabel?: string;
  buttonClassName?: string;
  danger?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={buttonClassName} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <form action={action} className="card space-y-3 text-sm" role="alertdialog" aria-label={question}>
      <p className="font-medium">{question}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary w-full" onClick={() => setAsking(false)}>
          {keepLabel}
        </button>
        <SubmitButton label={confirmLabel} danger={danger} />
      </div>
    </form>
  );
}
