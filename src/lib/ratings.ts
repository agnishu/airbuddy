/**
 * Ride ratings (see the ride_ratings migration). After a confirmed ride each rider says whether
 * they shared it; if they did, a thumbs up or down with optional tags and a private note.
 * Others see "Shared N rides · N 👍" once a rider has at least 2 revealed ratings.
 */

/** Must match public.rating_tags() in the database. */
export const RATING_TAGS = ["On time", "Friendly", "Paid fair share", "Easy to find"] as const;

/** The "How was your ride?" card on Your trips shows from this long after pickup, like the notification. */
export const RATE_CARD_AFTER_HOURS = 3;

/** Ratings shown publicly only from this many. */
export const MIN_RATINGS_SHOWN = 2;

export const NOTE_MAX = 500;

export type Shared = "yes" | "no" | "no_show";

export type RatingStats = { rides: number; up: number; tags: string[] };

export type RideToRate = {
  request_id: string;
  partner_first_name: string;
  partner_photo_url: string | null;
  pickup_at: string;
  direction: "to_airport" | "from_airport";
  airport_iata: string;
};

/** "Shared 4 rides · 4 👍", or null below the minimum. */
export function ratingSummary(stats: RatingStats | null | undefined): string | null {
  if (!stats || stats.rides < MIN_RATINGS_SHOWN) return null;
  return `Shared ${stats.rides} rides · ${stats.up} 👍`;
}

/** Rides old enough for the card on Your trips: about 3 hours after pickup, like the notification. */
export function dueForCard(rides: RideToRate[], now = Date.now()): RideToRate[] {
  return rides.filter((r) => Date.parse(r.pickup_at) <= now - RATE_CARD_AFTER_HOURS * 3_600_000);
}

export type RatingInput = { shared: Shared; thumbsUp: boolean | null; tags: string[]; comment: string | null };

/** Reads the rating form. Returns an error in plain words when something is missing. */
export function parseRating(form: FormData): RatingInput | { error: string } {
  const shared = String(form.get("shared") ?? "");
  if (shared !== "yes" && shared !== "no" && shared !== "no_show") return { error: "Choose if you shared the ride." };
  const thumb = String(form.get("thumb") ?? "");
  const thumbsUp = shared === "yes" ? (thumb === "up" ? true : thumb === "down" ? false : null) : null;
  if (shared === "yes" && thumbsUp === null) return { error: "Choose thumbs up or down." };
  const tags = thumbsUp
    ? RATING_TAGS.filter((t) => form.getAll("tags").map(String).includes(t))
    : [];
  const comment = String(form.get("comment") ?? "").trim() || null;
  if (comment && comment.length > NOTE_MAX) return { error: `Keep the note under ${NOTE_MAX} characters.` };
  return { shared, thumbsUp, tags, comment };
}
