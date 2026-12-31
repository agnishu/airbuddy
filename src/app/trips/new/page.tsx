import { Header } from "@/components/Header";
import { airportPlace } from "@/lib/airportCity";
import { getInviteTrip } from "@/lib/invite";
import { requireUser } from "@/lib/supabase/server";
import { readTripStart } from "@/lib/tripLink";
import { TripForm } from "./TripForm";

export default async function NewTripPage({ searchParams }: PageProps<"/trips/new">) {
  const { supabase, user } = await requireUser();
  const today = new Date().toISOString().slice(0, 10);
  // Filled in from a ride buddy's invite or the home page: way, airport and day.
  const start = readTripStart(await searchParams, today);
  const [{ data: profile }, invite] = await Promise.all([
    supabase.from("profiles").select("gender").eq("id", user.id).single(),
    start.invite ? getInviteTrip(start.invite) : Promise.resolve(null),
  ]);
  const place = start.airport ? airportPlace(start.airport) : null;

  return (
    <>
      <Header title="Add a trip" back="/trips" />
      <main className="flex-1 px-4 py-6">
        {invite && invite.firstName && (
          <p className="mb-5 rounded-xl bg-sky-50 px-3 py-2.5 text-sm text-sky-900 ring-1 ring-sky-200" data-testid="invite-note">
            <strong>{invite.firstName}</strong> invited you to share a cab {invite.direction === "to_airport" ? "to" : "from"}{" "}
            {invite.airportCity} airport. Add your flight and address, and if you&apos;re close enough you&apos;ll see{" "}
            {invite.firstName} to ask.
          </p>
        )}
        <TripForm
          defaultSameGender={profile?.gender === "female"}
          today={today}
          initial={{ direction: start.direction, date: start.date, place: place ?? undefined }}
        />
      </main>
    </>
  );
}
