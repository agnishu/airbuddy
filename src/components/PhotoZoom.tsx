"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import { Avatar } from "./Avatar";

/**
 * The other rider's photo in an accepted chat. Tapping it opens the photo full screen, so riders
 * can see properly who they're meeting. Riders without a photo get the usual placeholder.
 */
export function PhotoZoom({ src, name }: { src: string | null; name: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!src) return <Avatar src={null} name={name} size="sm" />;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="relative shrink-0 rounded-full" aria-label={`See ${name}'s photo bigger`}>
        <Avatar src={src} name={name} size="sm" />
        <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-slate-600 shadow ring-1 ring-slate-200" aria-hidden>
          <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
            <circle cx="11" cy="11" r="6" />
            <path d="m20 20-4.5-4.5M11 8v6M8 11h6" />
          </svg>
        </span>
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${name}'s photo`}
          onClick={() => setOpen(false)}
        >
          <img src={src} alt={`Photo of ${name}`} className="max-h-[75vh] w-full max-w-md rounded-2xl object-contain" referrerPolicy="no-referrer" />
          <p className="mt-4 text-center text-sm text-white">{name}</p>
          <p className="mt-1 text-center text-xs text-slate-300">Check they look like this photo before you get in.</p>
          <button type="button" className="mt-5 rounded-full bg-white px-5 py-2 text-sm font-semibold text-slate-900" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      )}
    </>
  );
}
