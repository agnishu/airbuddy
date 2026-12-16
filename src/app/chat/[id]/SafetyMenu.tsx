"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ConfirmAction } from "@/components/ConfirmAction";
import { ShareTrip, type ShareDetails } from "./ShareTrip";
import { PendingButton } from "@/components/PendingButton";

const noSubscribe = () => () => {};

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
  // The sheet goes on document.body, which only exists in the browser; a link that opens it straight away
  // (?safety=1 from a reminder, ?report=1) would otherwise fail while the server renders the page.
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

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

      {open && inBrowser &&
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

            <div className="space-y-2">
              <p className="text-sm text-slate-700">
                Send the trip and where you are to a friend or family member, and keep your live location on until you arrive.
              </p>
              <ShareTrip details={details} />
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-4">
              <a href="tel:112" className="btn w-full bg-red-700 text-sm text-white hover:bg-red-800">
                Call 112
              </a>
              <p className="text-xs text-slate-500">112 is India&apos;s emergency number.</p>
              <p className="text-xs text-slate-500">
                Feel unsure about {name} at any point? You don&apos;t have to share. Cancel below, no reason needed.
              </p>
            </div>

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
              <PendingButton className="btn w-full bg-red-700 text-sm text-white hover:bg-red-800" pendingLabel="Sending…">Report and block</PendingButton>
            </form>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
