"use client";

import { useEffect, useRef, useState } from "react";
import { DayLine, dayLabel, useFriendlyTime } from "@/components/BigTime";
import { durationText } from "@/lib/friendlyTime";
import { LEAVE_BEFORE_DEPARTURE_MIN } from "@/lib/rideTime";

const MINUTE = 60_000;
const STEP_MIN = 15;
/** Same limits the server checks when the trip is saved. */
const MIN_BEFORE_FLIGHT = 30;
const MAX_BEFORE_FLIGHT = 8 * 60;

/** "2026-11-01T06:00" in the viewer's time zone, as a datetime-local input expects. */
export function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * "Leave home at", shown big with the day spelled out, and quick to nudge: −15 / +15 minute
 * buttons, or tap the time for the phone's own picker. The real input stays in the form, so
 * the value is still the "Leave home at" field.
 */
export function LeaveTimePicker({
  value,
  onChange,
  flightIso,
  min,
}: {
  value: string;
  onChange: (v: string) => void;
  flightIso: string;
  /** Now, as the form keeps it: a datetime-local string cut to ten minutes ("2026-12-04T11:4"); empty before load. */
  min: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  // A live clock, so a page left open still notices when the leave time slips into the past.
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const leave = value ? new Date(value) : null;
  const iso = leave && !Number.isNaN(leave.getTime()) ? leave.toISOString() : new Date(flightIso).toISOString();
  const t = useFriendlyTime(iso);
  const flight = new Date(flightIso).getTime();
  const before = leave ? Math.round((flight - leave.getTime()) / MINUTE) : null;
  // `min` is cut to ten minutes ("…T11:4"), so it needs its last digit back to parse.
  const minTime = min ? new Date(`${min}0`).getTime() : NaN;
  const earliest = Number.isNaN(minTime) ? -Infinity : minTime;

  const canEarlier = !!leave && before !== null && before + STEP_MIN <= MAX_BEFORE_FLIGHT && leave.getTime() - STEP_MIN * MINUTE >= earliest;
  const canLater = !!leave && before !== null && before - STEP_MIN >= MIN_BEFORE_FLIGHT;
  const shift = (minutes: number) => leave && onChange(toLocalInput(new Date(leave.getTime() + minutes * MINUTE)));

  function openPicker() {
    const el = input.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      // Older browsers: focusing the field opens their picker.
      el.focus();
      el.click();
    }
  }

  const outside = before !== null && (before < MIN_BEFORE_FLIGHT || before > MAX_BEFORE_FLIGHT);
  // The suggestion (2½ hours before the flight) can already be over for a late booking.
  // Say so here, before Save, and offer the earliest time that still works. Same 5 minutes'
  // grace as the Save check.
  const past = !!leave && leave.getTime() < clock - 5 * MINUTE;
  const nowSlot = roundUp(clock, 5);
  const nowFits = (flight - nowSlot) / MINUTE >= MIN_BEFORE_FLIGHT;

  return (
    <div id="leave-card" className="relative scroll-mt-24 rounded-2xl border-2 border-sky-200 bg-sky-50/60 p-4">
      <div className="flex items-center justify-between">
        <label htmlFor="leave" className="text-xs font-semibold uppercase tracking-wide text-sky-800">
          Leave home at
        </label>
        <button type="button" onClick={openPicker} className="-my-2 -mr-2 px-2 py-2 text-sm font-medium text-sky-700">
          Change
        </button>
      </div>

      <div className="mt-2 flex items-center gap-3">
        <StepButton label={`${STEP_MIN} minutes earlier`} disabled={!canEarlier} onClick={() => shift(-STEP_MIN)}>
          −{STEP_MIN}
        </StepButton>
        <button
          type="button"
          onClick={openPicker}
          aria-label={`Change leave time, now ${t.clock} ${t.period}, ${dayLabel(t)}`}
          className="relative min-w-0 flex-1 rounded-xl bg-white px-2 py-2 text-center shadow-sm ring-1 ring-sky-200 active:bg-sky-50"
        >
          <span className="text-4xl font-bold tracking-tight text-slate-900 tabular-nums">{t.clock}</span>
          <span className="ml-1 text-lg font-semibold text-slate-700">{t.period}</span>
          <DayLine t={t} />
          <span aria-hidden className="absolute right-2 top-2 text-sky-600">
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
              <path d="M13.6 2.9a2 2 0 0 1 2.8 2.8l-8.8 8.8-3.6.8.8-3.6 8.8-8.8Z" />
            </svg>
          </span>
        </button>
        <StepButton label={`${STEP_MIN} minutes later`} disabled={!canLater} onClick={() => shift(STEP_MIN)}>
          +{STEP_MIN}
        </StepButton>
      </div>

      {/* The real field: the phone's picker opens from it. No min/required here: a hidden field
          can't show the browser's own message, so the form checks the time itself. */}
      <input
        ref={input}
        id="leave"
        type="datetime-local"
        className="pointer-events-none absolute left-1/2 top-24 h-px w-px opacity-0"
        tabIndex={-1}
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
      />

      {past ? (
        <div role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <p className="font-medium">This time has already passed.</p>
          {nowFits ? (
            <>
              <p className="mt-0.5">Pick when you can leave. You&apos;ll match riders leaving within an hour of it.</p>
              <button
                type="button"
                onClick={() => onChange(toLocalInput(new Date(nowSlot)))}
                className="mt-2 rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white active:bg-sky-800"
              >
                Leave now
              </button>
            </>
          ) : (
            <p className="mt-0.5">Your flight is less than {MIN_BEFORE_FLIGHT} minutes away, which is too soon to find a ride buddy.</p>
          )}
        </div>
      ) : null}

      <p className={`mt-3 text-sm ${outside ? "font-medium text-red-700" : "text-slate-600"}`}>
        {before === null || past
          ? ""
          : outside
            ? `Pick a time between ${MIN_BEFORE_FLIGHT} minutes and ${MAX_BEFORE_FLIGHT / 60} hours before your flight.`
            : `${durationText(before)} before your flight${before === LEAVE_BEFORE_DEPARTURE_MIN ? " (our suggestion)" : ""}.`}
      </p>
      <p className="mt-1 text-xs text-slate-500">You&apos;ll match riders leaving within an hour of this.</p>
    </div>
  );
}

/** The time rounded up to the next whole `step` minutes. */
function roundUp(ms: number, step: number) {
  const unit = step * MINUTE;
  return Math.ceil(ms / unit) * unit;
}

function StepButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-white text-base font-bold text-sky-800 shadow-sm ring-1 ring-sky-200 active:bg-sky-100 disabled:opacity-40"
    >
      {children}
      <span className="text-[10px] font-medium leading-none text-slate-500">min</span>
    </button>
  );
}
