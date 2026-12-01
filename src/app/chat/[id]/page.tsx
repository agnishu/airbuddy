/* eslint-disable @next/next/no-img-element */
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { LocalTime } from "@/components/LocalTime";
import { requireUser } from "@/lib/supabase/server";
import type { RequestStatus } from "@/lib/types";
import { Booking } from "./Booking";
import { Chat, type Message, type Plan } from "./Chat";
import { blockRider, cancelRide, reportRider } from "./actions";
import { Donation } from "./Donation";
import { SafetyMenu } from "./SafetyMenu";

type Details = {
  status: RequestStatus;
  partner_first_name: string;
  partner_photo_url: string | null;
  partner_area: string;
  my_trip_id: string;
  direction: "to_airport" | "from_airport";
  airport_iata: string;
  my_ride_time: string;
};

type BookingDetails = {
  booker_id: string | null;
  booking_link: string | null;
  driver_details: string | null;
  my_address: string;
  my_lat: number;
  my_lng: number;
  airport_name: string | null;
  airport_iata: string;
  airport_lat: number | null;
  airport_lng: number | null;
  plan: Plan | null;
};

/** True once this moment is in the past. */
function hasPassed(iso: string) {
  return Date.now() > new Date(iso).getTime();
}

export default async function ChatPage({ params, searchParams }: PageProps<"/chat/[id]">) {
  const { id } = await params;
  const { report } = await searchParams;
  const { supabase, user } = await requireUser();

  // Messages are only readable by the two riders (row-level security), so they can load alongside the details.
  const [{ data: details }, { data: messages }] = await Promise.all([
    supabase.rpc("chat_details", { p_request_id: id }).single<Details>(),
    supabase.from("messages").select("id, sender_id, kind, body, plan, plan_status, created_at").eq("request_id", id).order("created_at"),
  ]);
  if (!details) notFound();

  const open = details.status === "accepted" || details.status === "confirmed";
  const { data: booking } =
    details.status === "confirmed"
      ? await supabase.rpc("booking_details", { p_request_id: id }).single<BookingDetails>()
      : { data: null };

  const rideTimePassed = hasPassed(booking?.plan?.time ?? details.my_ride_time);

  return (
    <>
      <Header
        title={details.partner_first_name}
        back={`/trips/${details.my_trip_id}`}
        right={
          open ? (
            <SafetyMenu
              details={{
                partnerName: details.partner_first_name,
                partnerArea: details.partner_area,
                toAirport: details.direction === "to_airport",
                airport: booking?.airport_name ?? `${details.airport_iata} airport`,
                pickup: booking?.plan?.pickup ?? null,
                time: booking?.plan?.time ?? details.my_ride_time,
                driver: booking?.driver_details ?? null,
                link: booking?.booking_link ?? null,
              }}
              confirmed={details.status === "confirmed"}
              startOpen={report === "1"}
              cancelRide={cancelRide.bind(null, id)}
              blockRider={blockRider.bind(null, id)}
              reportRider={reportRider.bind(null, id)}
            />
          ) : undefined
        }
      />
      <main className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 text-sm">
          {details.partner_photo_url ? (
            <img src={details.partner_photo_url} alt="" className="h-10 w-10 rounded-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <div className="h-10 w-10 rounded-full bg-slate-200" />
          )}
          <p className="flex-1 text-slate-600">
            {details.partner_first_name} from {details.partner_area}
            {details.direction === "to_airport" ? ` · going to ${details.airport_iata}` : ` · coming from ${details.airport_iata}`}
          </p>
        </div>

        {details.status === "confirmed" && (
          <div className="space-y-3 px-4 pt-4">
            <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
              <p className="font-semibold">Ride confirmed</p>
              {booking?.plan ? (
                <p className="mt-0.5">
                  Pickup at {booking.plan.pickup}, <LocalTime iso={booking.plan.time} />
                </p>
              ) : null}
              <p className="mt-1 text-xs text-emerald-800">Tap Safety at the top to share your trip with someone you trust.</p>
            </div>
            {booking && (
              <Booking
                requestId={id}
                userId={user.id}
                partnerName={details.partner_first_name}
                trip={{
                  direction: details.direction,
                  myAddress: booking.my_address,
                  myLat: booking.my_lat,
                  myLng: booking.my_lng,
                  airportName: booking.airport_name ?? `${booking.airport_iata} airport`,
                  airportLat: booking.airport_lat,
                  airportLng: booking.airport_lng,
                }}
                state={{
                  bookerId: booking.booker_id,
                  link: booking.booking_link,
                  driver: booking.driver_details,
                  pickup: booking.plan?.pickup ?? null,
                  drops: booking.plan?.drops ?? null,
                }}
                uberClientId={process.env.NEXT_PUBLIC_UBER_CLIENT_ID}
                olaToken={process.env.NEXT_PUBLIC_OLA_XAPP_TOKEN}
              />
            )}
            {/* Ask once the cab is booked or the ride time has passed, after Airbuddy has helped. */}
            {booking && (booking.booking_link || booking.driver_details || rideTimePassed) && (
              <Donation requestId={id} upiId={process.env.NEXT_PUBLIC_UPI_ID} />
            )}
          </div>
        )}

        {open ? (
          <Chat
            requestId={id}
            userId={user.id}
            initialMessages={(messages ?? []) as Message[]}
            confirmed={details.status === "confirmed"}
            partnerName={details.partner_first_name}
            defaultTime={details.my_ride_time}
            fromAirport={details.direction === "from_airport"}
          />
        ) : (
          <p className="m-4 rounded-xl bg-slate-100 p-3 text-sm text-slate-600">This chat is closed.</p>
        )}

      </main>
    </>
  );
}
