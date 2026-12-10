import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { Header } from "@/components/Header";
import { LocalTime } from "@/components/LocalTime";
import { airportLabel } from "@/lib/airportCity";
import type { RideToRate } from "@/lib/ratings";
import { requireUser } from "@/lib/supabase/server";
import { submitRating } from "./actions";
import { RateForm } from "./RateForm";

export default async function RatePage({ params, searchParams }: PageProps<"/rate/[id]">) {
  const { id } = await params;
  const { error } = await searchParams;
  const { supabase } = await requireUser();
  // Missing until the 2026-12-10 ratings SQL is run; then the page says the ride can't be rated.
  const { data } = await supabase.rpc("rides_to_rate");
  const ride = ((data ?? []) as RideToRate[]).find((r) => r.request_id === id);

  return (
    <>
      <Header title="Rate your ride" back="/trips" />
      <main className="flex-1 space-y-5 px-4 py-6">
        {!ride ? (
          <div className="card space-y-3 text-sm">
            <p className="font-semibold">Nothing to rate here</p>
            <p className="text-slate-600">
              You&apos;ve already rated this ride, or it can&apos;t be rated. Rides can be rated from pickup time until 7 days after.
            </p>
            <Link href="/trips" className="btn-secondary w-full">
              Back to your trips
            </Link>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <Avatar src={ride.partner_photo_url} name={ride.partner_first_name} />
              <div className="text-sm">
                <p className="font-semibold">Your ride with {ride.partner_first_name}</p>
                <p className="text-slate-600">
                  {ride.direction === "to_airport" ? "To" : "From"} {airportLabel(ride.airport_iata)} · <LocalTime iso={ride.pickup_at} />
                </p>
              </div>
            </div>
            {typeof error === "string" && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <RateForm name={ride.partner_first_name} action={submitRating.bind(null, id)} />
          </>
        )}
      </main>
    </>
  );
}
