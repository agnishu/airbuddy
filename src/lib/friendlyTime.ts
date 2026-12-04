/** India time: what the server shows before the page loads, and what nearly every rider uses. */
export const INDIA_TIME_ZONE = "Asia/Kolkata";

export type FriendlyTime = {
  /** "4:30" */
  clock: string;
  /** "PM" */
  period: string;
  /** "Sat 5 Dec" */
  day: string;
  /** "Today", "Tomorrow" or "Yesterday"; null for other days. */
  relative: "Today" | "Tomorrow" | "Yesterday" | null;
};

/** Calendar date ("2026-12-05") of an instant in a time zone. */
function dateKey(date: Date, timeZone?: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/**
 * Splits a time into the parts the app shows big and small: "4:30" "PM" on "Sat 5 Dec", plus
 * "Today"/"Tomorrow" when it is close. `timeZone` undefined means the viewer's own.
 */
export function friendlyTime(when: Date, now: Date, timeZone?: string): FriendlyTime {
  const parts = new Intl.DateTimeFormat("en-IN", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(when);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "";
  const period = (parts.find((p) => p.type === "dayPeriod")?.value ?? "").toUpperCase();

  const dayParts = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).formatToParts(when);
  const pick = (type: string) => dayParts.find((p) => p.type === type)?.value ?? "";
  const day = `${pick("weekday")} ${pick("day")} ${pick("month")}`;

  const oneDay = 86_400_000;
  const key = dateKey(when, timeZone);
  const relative =
    key === dateKey(now, timeZone)
      ? "Today"
      : key === dateKey(new Date(now.getTime() + oneDay), timeZone)
        ? "Tomorrow"
        : key === dateKey(new Date(now.getTime() - oneDay), timeZone)
          ? "Yesterday"
          : null;

  return { clock: `${hour}:${minute}`, period, day, relative };
}

/** "2 h 30 min", "45 min", "3 h". */
export function durationText(minutes: number) {
  const m = Math.round(Math.abs(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest} min`;
  return rest === 0 ? `${h} h` : `${h} h ${rest} min`;
}
