"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { NOTE_MAX, RATING_TAGS, type Shared } from "@/lib/ratings";

function SendButton({ ready }: { ready: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primary w-full" disabled={pending || !ready}>
      {pending ? "Sending…" : "Send"}
    </button>
  );
}

const choice = "btn-secondary w-full justify-start text-left";

/**
 * One question first: did you share the ride? Only "Yes" goes on to thumbs up or down and tags.
 * The note is private: only Airbuddy sees it.
 */
export function RateForm({ name, action }: { name: string; action: (form: FormData) => void | Promise<void> }) {
  const [shared, setShared] = useState<Shared | null>(null);
  const [thumb, setThumb] = useState<"up" | "down" | null>(null);

  if (!shared) {
    return (
      <fieldset className="space-y-3">
        <legend className="mb-3 text-lg font-semibold">Did you share the ride with {name}?</legend>
        <button type="button" className={choice} onClick={() => setShared("yes")}>
          Yes, we shared it
        </button>
        <button type="button" className={choice} onClick={() => setShared("no")}>
          No, we didn&apos;t ride together
        </button>
        <button type="button" className={choice} onClick={() => setShared("no_show")}>
          {name} didn&apos;t show up
        </button>
        <p className="text-sm text-slate-500">
          Ratings help riders trust each other. {name} sees only totals, never who gave them, and only after you both rate or 7 days pass.
        </p>
      </fieldset>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="shared" value={shared} />
      <p className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
        <span>
          {shared === "yes" ? "You shared the ride" : shared === "no" ? "You didn't ride together" : `${name} didn't show up`}
        </span>
        <button
          type="button"
          className="font-medium text-sky-700"
          onClick={() => {
            setShared(null);
            setThumb(null);
          }}
        >
          Change
        </button>
      </p>

      {shared === "yes" && (
        <>
          <fieldset className="space-y-3">
            <legend className="mb-3 text-lg font-semibold">How was riding with {name}?</legend>
            <div className="grid grid-cols-2 gap-3">
              {(["up", "down"] as const).map((t) => (
                <label
                  key={t}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 p-4 text-sm font-semibold transition ${
                    thumb === t ? (t === "up" ? "border-emerald-600 bg-emerald-50" : "border-amber-600 bg-amber-50") : "border-slate-200 bg-white"
                  }`}
                >
                  <input type="radio" name="thumb" value={t} className="sr-only" checked={thumb === t} onChange={() => setThumb(t)} />
                  <span className="text-3xl" aria-hidden>
                    {t === "up" ? "👍" : "👎"}
                  </span>
                  {t === "up" ? "Good" : "Not good"}
                </label>
              ))}
            </div>
          </fieldset>
          {thumb === "up" && (
            <fieldset>
              <legend className="label">What stood out? (optional)</legend>
              <div className="flex flex-wrap gap-2">
                {RATING_TAGS.map((t) => (
                  <label key={t} className="cursor-pointer">
                    <input type="checkbox" name="tags" value={t} className="peer sr-only" />
                    <span className="inline-block rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm peer-checked:border-sky-700 peer-checked:bg-sky-700 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-sky-300">
                      {t}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </>
      )}

      <label className="block">
        <span className="label">
          {shared === "no_show" ? "Anything we should know? (optional)" : thumb === "down" ? "What went wrong? (optional)" : "Anything else? (optional)"}
        </span>
        <textarea name="comment" rows={3} maxLength={NOTE_MAX} className="field" placeholder="Only Airbuddy sees this, never other riders." />
      </label>
      <p className="text-xs text-slate-500">For anything unsafe, use Report in the chat&apos;s Safety menu so we can act quickly.</p>
      <SendButton ready={shared !== "yes" || thumb !== null} />
    </form>
  );
}
