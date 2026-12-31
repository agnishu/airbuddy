import type { Metadata } from "next";
import Link from "next/link";
import { BigTime } from "@/components/BigTime";
import { friendlyTime, INDIA_TIME_ZONE } from "@/lib/friendlyTime";
import { getInviteTrip, type InviteTrip } from "@/lib/invite";
import { newTripHref } from "@/lib/tripLink";

function headline(t: InviteTrip) {
  return t.direction === "to_airport"
    ? `${t.firstName} is going to ${t.airportCity} airport`
    : `${t.firstName} is landing at ${t.airportCity} airport`;
}

export async function generateMetadata({ params }: PageProps<"/invite/[id]">): Promise<Metadata> {
  const { id } = await params;
  const trip = await getInviteTrip(id);
  // Invite links are private: shared by riders, never listed by search engines.
  const robots = { index: false, follow: false };
  if (!trip) return { title: "Share an airport cab · Airbuddy", robots };
  const t = friendlyTime(new Date(trip.rideTime), new Date(), INDIA_TIME_ZONE);
  const title = `${headline(trip)} · ${t.day}`;
  const description = `${trip.direction === "to_airport" ? "Leaving" : "Heading to"} ${trip.area} around ${t.clock} ${t.period}. Share the cab and split the fare on Airbuddy.`;
  return { title, description, robots, openGraph: { title, description } };
}

/**
 * The page behind a rider's "Invite a ride buddy" link. Anyone can open it. It shows only what the
 * rider chose to share and takes the visitor to Add a trip with the airport, way and day filled in.
 */
export default async function InvitePage({ params }: PageProps<"/invite/[id]">) {
  const { id } = await params;
  const trip = await getInviteTrip(id);

  return (
    <main className="flex flex-1 flex-col px-6 py-8">
      <Link href="/" className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" className="h-9 w-9" />
        <span className="text-lg font-bold tracking-tight text-sky-800">Airbuddy</span>
      </Link>

      {trip ? (
        <>
          <p className="mt-8 text-sm font-semibold tracking-wide text-sky-700 uppercase">Ride buddy invite</p>
          <h1 className="mt-2 text-3xl font-bold leading-tight">{headline(trip)}</h1>
          <p className="mt-2 text-lg text-slate-600">Share the cab and split the fare.</p>

          <div className="card mt-6 space-y-2">
            <BigTime
              iso={trip.rideTime}
              label={trip.direction === "to_airport" ? `Leaving ${trip.area}` : `Heading to ${trip.area} after landing`}
              size="lg"
            />
          </div>

          <Link
            href={newTripHref({ direction: trip.direction, airport: trip.airportIata, date: trip.flightDate, invite: trip.id })}
            className="btn-primary mt-6 w-full"
          >
            Add my trip
          </Link>
          <p className="mt-2 text-center text-sm text-slate-500">
            Flying around then too? Add your flight and address. If you&apos;re close enough, {trip.firstName} shows up for you to ask.
          </p>
        </>
      ) : (
        <>
          <h1 className="mt-8 text-3xl font-bold leading-tight">This trip isn&apos;t open any more</h1>
          <p className="mt-3 text-lg text-slate-600">It may have left already, or found a ride buddy. You can still add your own trip.</p>
          <Link href="/trips/new" className="btn-primary mt-6 w-full">
            Add my trip
          </Link>
        </>
      )}

      <ul className="mt-10 space-y-2 text-sm text-slate-700">
        <li>✓ Free. Sign in with your mobile number or Google.</li>
        <li>✓ Your address and number are never shown, only your area and distance.</li>
        <li>✓ Same-gender matching, on by default for women.</li>
      </ul>
    </main>
  );
}
