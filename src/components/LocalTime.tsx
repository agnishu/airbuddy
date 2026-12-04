"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Formats a timestamp in the viewer's own time zone (the server only knows UTC). */
export function LocalTime({ iso, withDate = true }: { iso: string; withDate?: boolean }) {
  const options: Intl.DateTimeFormatOptions = {
    ...(withDate ? { weekday: "short", day: "numeric", month: "short" } : {}),
    hour: "numeric",
    minute: "2-digit",
  };
  const text = useSyncExternalStore(
    subscribe,
    () => new Date(iso).toLocaleString(undefined, options),
    // The server guesses India time so the page doesn't jump; other time zones update after load.
    () => new Date(iso).toLocaleString("en-IN", { ...options, timeZone: "Asia/Kolkata" }),
  );
  // en-IN writes "6:15 am"; the big times use "AM", so match them.
  return <time dateTime={iso}>{text.replace(/\b(am|pm)\b/g, (m) => m.toUpperCase())}</time>;
}
