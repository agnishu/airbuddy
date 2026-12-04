"use client";

import { useSyncExternalStore } from "react";
import { friendlyTime, INDIA_TIME_ZONE, type FriendlyTime } from "@/lib/friendlyTime";

const subscribe = () => () => {};

/**
 * A time as riders scan for it: "4:30 PM" large, "Tomorrow · Sat 5 Dec" below. Shown in the
 * viewer's own time zone; the server draws India time so the page doesn't jump for most riders.
 */
export function useFriendlyTime(iso: string): FriendlyTime {
  const text = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(friendlyTime(new Date(iso), new Date())),
    () => JSON.stringify(friendlyTime(new Date(iso), new Date(), INDIA_TIME_ZONE)),
  );
  return JSON.parse(text) as FriendlyTime;
}

/** "Tomorrow · Sat 5 Dec", or just "Thu 10 Dec". */
export function dayLabel(t: FriendlyTime) {
  return t.relative ? `${t.relative} · ${t.day}` : t.day;
}

const sizes = {
  lg: { clock: "text-4xl", period: "text-lg" },
  md: { clock: "text-2xl", period: "text-sm" },
  sm: { clock: "text-xl", period: "text-xs" },
};

export function BigTime({
  iso,
  label,
  size = "md",
  className = "",
}: {
  iso: string;
  label?: React.ReactNode;
  size?: keyof typeof sizes;
  className?: string;
}) {
  const t = useFriendlyTime(iso);
  const s = sizes[size];
  return (
    <div className={className}>
      {label && <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>}
      <time dateTime={iso} className="block">
        <span className={`${s.clock} font-bold leading-tight tracking-tight text-slate-900 tabular-nums`}>{t.clock}</span>
        <span className={`${s.period} ml-1 font-semibold text-slate-700`}>{t.period}</span>
        <DayLine t={t} />
      </time>
    </div>
  );
}

/** "Tomorrow Sat 5 Dec": the near-day word in colour, so it reads at a glance and wraps cleanly. */
export function DayLine({ t, className = "" }: { t: FriendlyTime; className?: string }) {
  return (
    <span className={`block text-sm font-medium text-slate-600 ${className}`}>
      {t.relative && <span className="font-semibold text-sky-700">{t.relative} </span>}
      <span className="whitespace-nowrap">{t.day}</span>
    </span>
  );
}
