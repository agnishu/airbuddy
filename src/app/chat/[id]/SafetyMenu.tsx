"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ConfirmAction } from "@/components/ConfirmAction";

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

function shareText(d: ShareDetails) {
  const when = new Date(d.time).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const lines = [
    `I'm sharing a cab ${d.toAirport ? "to" : "from"} ${d.airport} with ${d.partnerName} (from ${d.partnerArea}), matched on Airbuddy.`,
    `${d.pickup ? `Pickup: ${d.pickup}, ` : "Around "}${when}.`,
  ];
  if (d.driver) lines.push(`Cab: ${d.driver}`);
  if (d.link) lines.push(`Track the ride: ${d.link}`);
  return lines.join("\n");
}

/** Shield button in the chat header: share the trip, call 112, cancel, block or report. */
export function SafetyMenu({
  details,
  confirmed,
  startOpen,
  cancelRide,
  blockRider,
  reportRider,
}: {
  details: ShareDetails;
  confirmed: boolean;
  startOpen: boolean;
  cancelRide: () => Promise<void>;
  blockRider: () => Promise<void>;
  reportRider: (formData: FormData) => Promise<void>;
}) {
  const [open, setOpen] = useState(startOpen);
  const [shared, setShared] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function share() {
    const text = shareText(details);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return setShared(null);
      }
      await navigator.clipboard.writeText(text);
      setShared("Copied. Paste it into WhatsApp or a message to someone you trust.");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setShared("Couldn't open sharing. Take a screenshot of this chat instead.");
    }
  }

  const name = details.partnerName;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
        aria-haspopup="dialog"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5z" />
        </svg>
        Safety
      </button>

      {open &&
        // Rendered on <body>: the header's backdrop blur would otherwise trap a fixed sheet inside it.
        createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40" role="dialog" aria-modal="true" aria-labelledby="safety-title" onClick={() => setOpen(false)}>
          <div className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 id="safety-title" className="text-lg font-semibold">
                Safety
              </h2>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-2 py-1 text-sm font-medium text-slate-500" aria-label="Close">
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={share} className="btn-secondary w-full text-sm">
                Share trip details
              </button>
              <a href="tel:112" className="btn w-full bg-red-700 text-sm text-white hover:bg-red-800">
                Call 112
              </a>
            </div>
            <p className="text-xs text-slate-500">
              Send {name}&apos;s first name, the pickup and the cab details to a friend or family member. 112 is India&apos;s emergency number.
            </p>
            {shared && <p className="rounded-lg bg-slate-100 p-2 text-sm text-slate-700">{shared}</p>}

            <div className="space-y-2 border-t border-slate-200 pt-4">
              <ConfirmAction
                action={cancelRide}
                label={confirmed ? "Cancel this ride" : "Close this chat"}
                question={confirmed ? `Cancel your ride with ${name}? We'll let them know.` : `Close this chat with ${name}? You won't be able to message each other.`}
                confirmLabel={confirmed ? "Cancel ride" : "Close chat"}
                keepLabel="Go back"
                buttonClassName="btn-secondary w-full text-sm"
              />
              <ConfirmAction
                action={blockRider}
                label={`Block ${name}`}
                question={`Block ${name}? You won't be matched again, and this ${confirmed ? "ride" : "chat"} ends.`}
                confirmLabel="Block"
                keepLabel="Go back"
                buttonClassName="btn-secondary w-full text-sm"
              />
            </div>

            <form action={reportRider} className="space-y-2 border-t border-slate-200 pt-4">
              <label htmlFor="reason" className="label">
                Report {name}
              </label>
              <textarea id="reason" name="reason" className="field" rows={3} placeholder="What happened? We read every report." maxLength={1000} required />
              <button className="btn w-full bg-red-700 text-sm text-white hover:bg-red-800">Report and block</button>
            </form>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
