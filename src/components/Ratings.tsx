import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { LocalTime } from "@/components/LocalTime";
import { ratingSummary, type RatingStats, type RideToRate } from "@/lib/ratings";

/** "Shared 4 rides · 4 👍 · On time, Friendly" on match cards and the profile. Nothing below 2 ratings. */
export function RatingLine({ stats }: { stats: RatingStats | null | undefined }) {
  const summary = ratingSummary(stats);
  if (!summary) return null;
  return (
    <p className="text-sm text-slate-700" data-testid="rating-line">
      <span className="font-medium">{summary}</span>
      {stats!.tags.length > 0 && <span className="text-slate-500"> · {stats!.tags.join(", ")}</span>}
    </p>
  );
}

/** "How was your ride with Bela?" on Your trips and in the chat, until the rider rates or 7 days pass. */
export function RateRideCard({ ride }: { ride: RideToRate }) {
  return (
    <Link
      href={`/rate/${ride.request_id}`}
      className="card flex items-center gap-3 border-sky-300 bg-sky-50 shadow-sm transition hover:border-sky-400 active:scale-[0.99]"
    >
      <Avatar src={ride.partner_photo_url} name={ride.partner_first_name} size="sm" />
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold">How was your ride with {ride.partner_first_name}?</span>
        <span className="block text-slate-600">
          {ride.direction === "to_airport" ? "To" : "From"} {ride.airport_iata} · <LocalTime iso={ride.pickup_at} />
        </span>
      </span>
      <span className="shrink-0 rounded-full bg-sky-700 px-3 py-1.5 text-sm font-semibold text-white">Rate</span>
    </Link>
  );
}
