"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * "Before you share a ride": shown each time a rider adds a trip. They tick it to go on.
 */
export function SafetyNote({ confirmLabel, onConfirm, onClose }: { confirmLabel: string; onConfirm: () => void; onClose: () => void }) {
  const [ticked, setTicked] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40" role="dialog" aria-modal="true" aria-labelledby="safety-note-title" onClick={onClose}>
      <div className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 id="safety-note-title" className="text-lg font-semibold">
          Before you share a ride
        </h2>
        <div className="space-y-2 text-sm text-slate-700">
          <p>Airbuddy matches you with other travellers. Most are just like you, but they are still strangers.</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>We check phone numbers and boarding passes. That helps, but it can&apos;t guarantee who someone is or how they&apos;ll behave.</li>
            <li>When you meet, make sure the person looks like their photo before you get in.</li>
            <li>It&apos;s always your decision. You can back out at any point, even at pickup, with no reason needed.</li>
            <li>Share your live location with family or a friend for the whole ride.</li>
          </ul>
        </div>
        <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm font-medium text-slate-800">
          <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-sky-700" />
          <span>I understand. I&apos;ll decide for myself who I ride with.</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-secondary w-full" onClick={onClose}>
            Go back
          </button>
          <button type="button" className="btn-primary w-full" disabled={!ticked} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
