/**
 * Turns an error from a database function into words a rider understands. Messages written for
 * riders pass through; anything technical becomes a generic "try again".
 */
const KNOWN: [RegExp, string][] = [
  [/^trip not found/i, "This trip is no longer open."],
  [/not a match/i, "This rider's trip has changed, so you can't ask them any more."],
  [/ride time has passed/i, "This ride has already started, so you can't ask any more."],
  [/at most 3 open requests/i, "You've asked 3 riders already. Wait for one to reply, or for a request to run out, before asking another."],
  [/request not found or expired/i, "This request has run out or was withdrawn."],
  [/request not found/i, "This request is no longer available."],
  [/chat not open/i, "This chat has closed."],
  [/ride not confirmed/i, "Agree a ride plan first."],
  [/the other rider must accept/i, "Wait for the other rider to accept the plan."],
  [/plan not found/i, "That plan was replaced by a newer one."],
  [/you are not booking this ride/i, "The other rider is booking this ride."],
  [/duplicate key|unique constraint/i, "You've already asked this rider."],
  [/ride not found/i, "This ride can't be rated. It may have been cancelled."],
  [/you can rate after the ride/i, "You can rate this ride once the pickup time has passed."],
  [/too late to rate/i, "Ratings close 7 days after the ride."],
  [/already rated/i, "You've already rated this ride."],
  [/sign in first|jwt|not authenticated/i, "Please sign in again."],
];

/** Messages already written for riders, shown as they are (first letter capitalised). */
const PLAIN = [
  /your account is paused/i,
  /add a profile photo first/i,
  /add the trip link or the driver details/i,
  /paste the trip link/i,
  /can't be changed/i,
  /up to \d+ upcoming trips/i,
  /added a lot of trips today/i,
  /up to \d+ days ahead/i,
  /choose if you shared the ride/i,
  /choose thumbs up or down/i,
  /keep the note under 500 characters/i,
];

export function friendlyError(message: string | null | undefined): string {
  const m = (message ?? "").trim();
  for (const [pattern, text] of KNOWN) if (pattern.test(m)) return text;
  if (PLAIN.some((p) => p.test(m))) return m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? "" : ".");
  return "Something went wrong. Please try again.";
}
