import { notFound } from "next/navigation";
import { Avatar, PassNotVerifiedTag } from "@/components/Avatar";
import { Header } from "@/components/Header";
import { LocalTime } from "@/components/LocalTime";
import { PhotoZoom } from "@/components/PhotoZoom";
import { latestLocation } from "@/lib/locationMessage";
import { requireUser } from "@/lib/supabase/server";
import type { RequestStatus } from "@/lib/types";
import { Booking } from "./Booking";
import { Chat, type Message, type Plan } from "./Chat";
import { blockRider, cancelRide, reportRider } from "./actions";
import { Donation } from "./Donation";
import { VerifiedBadge } from "../../trips/[id]/BoardingPass";
import { IdVerifiedBadge } from "@/components/IdVerify";
import { SafetyMenu } from "./SafetyMenu";
import { ShareTrip, type ShareDetails } from "./ShareTrip";
import { FlightBadgeTag, PartnerFlightNote, ReinstateCard } from "@/components/FlightChange";
import { askAgainFromChat, reinstateMatch } from "../../trips/actions";
import { PendingButton } from "@/components/PendingButton";
import { flightBadge, partnersToMention, type FlightChanges } from "@/lib/flightChanges";
import { RateRideCard } from "@/components/Ratings";
import type { RideToRate } from "@/lib/ratings";

type Details = {
  status: RequestStatus;
  partner_first_name: string;
  partner_photo_url: string | null;
  partner_area: string;
  my_trip_id: string;
  direction: "to_airport" | "from_airport";
  airport_iata: string;
  my_ride_time: string;
  partner_ride_time: string;
  /** Missing until the 2026-12-07 chat SQL is run; then nothing is shown. */
  partner_pass_verified?: boolean | null;
  partner_id_verified?: boolean | null;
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

/**
 * For a request that ran out unanswered: the other rider's trip, when the two trips still match and
 * neither ride has started, so either rider can ask again. Otherwise null.
 */
async function askAgainTarget(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  requestId: string,
  details: Details,
): Promise<{ partnerTripId: string; mine: boolean } | null> {
  if (hasPassed(details.my_ride_time) || hasPassed(details.partner_ride_time)) return null;
  const { data: req } = await supabase
    .from("match_requests")
    .select("from_trip_id, to_trip_id, from_user_id, status, expires_at")
    .eq("id", requestId)
    .maybeSingle<{ from_trip_id: string; to_trip_id: string; from_user_id: string; status: string; expires_at: string }>();
  if (!req || !(req.status === "expired" || (req.status === "pending" && hasPassed(req.expires_at)))) return null;
  const mine = req.from_trip_id === details.my_trip_id;
  const partnerTripId = mine ? req.to_trip_id : req.from_trip_id;
  const [{ data: matches }, { data: others }] = await Promise.all([
    supabase.rpc("find_matches", { p_trip_id: details.my_trip_id }),
    supabase.rpc("find_other_rides", { p_trip_id: details.my_trip_id }),
  ]);
  const stillMatch = [...((matches ?? []) as { trip_id: string }[]), ...((others ?? []) as { trip_id: string }[])].some(
    (m) => m.trip_id === partnerTripId,
  );
  return stillMatch ? { partnerTripId, mine } : null;
}

/** True once this moment is in the past. */
function hasPassed(iso: string) {
  return Date.now() > new Date(iso).getTime();
}

export default async function ChatPage({ params, searchParams }: PageProps<"/chat/[id]">) {
  const { id } = await params;
  const { report, safety } = await searchParams;
  const { supabase, user } = await requireUser();

  // Messages are only readable by the two riders (row-level security), so they can load alongside the details.
  const [{ data: details }, { data: messages }] = await Promise.all([
    supabase.rpc("chat_details", { p_request_id: id }).single<Details>(),
    supabase.from("messages").select("id, sender_id, kind, body, plan, plan_status, created_at").eq("request_id", id).order("created_at"),
  ]);
  if (!details) notFound();

  const open = details.status === "accepted" || details.status === "confirmed";
  const [{ data: booking }, { data: changesData }, { data: rateRows }] = await Promise.all([
    details.status === "confirmed"
      ? supabase.rpc("booking_details", { p_request_id: id }).single<BookingDetails>()
      : Promise.resolve({ data: null }),
    // Missing until the 2026-12-07 flight changes SQL is run; then nothing about flight changes is shown.
    supabase.rpc("flight_changes", { p_trip: details.my_trip_id }),
    // After pickup, a confirmed ride can be rated. Missing until the 2026-12-10 ratings SQL is run.
    details.status === "confirmed" ? supabase.rpc("rides_to_rate") : Promise.resolve({ data: [] }),
  ]);
  const askAgain = details.status === "pending" || details.status === "expired" ? await askAgainTarget(supabase, id, details) : null;
  const toRate = ((rateRows ?? []) as RideToRate[]).find((r) => r.request_id === id);
  const changes = (changesData ?? null) as FlightChanges | null;
  const myBadge = changes ? flightBadge(changes) : null;
  const partnerChange = partnersToMention(changes).find((p) => p.request_id === id);
  const toAirport = details.direction === "to_airport";
  const reinstatable = details.status === "cancelled" ? changes?.reinstatable?.find((r) => r.request_id === id) : undefined;

  const chatMessages = (messages ?? []) as Message[];
  const partnerPin = latestLocation(chatMessages, (sender) => sender !== user.id);
  const myPinSent = latestLocation(chatMessages, (sender) => sender === user.id) !== null;

  const rideTimePassed = hasPassed(booking?.plan?.time ?? details.my_ride_time);
  const shareDetails: ShareDetails = {
    partnerName: details.partner_first_name,
    partnerArea: details.partner_area,
    toAirport: details.direction === "to_airport",
    airport: booking?.airport_name ?? `${details.airport_iata} airport`,
    pickup: booking?.plan?.pickup ?? null,
    time: booking?.plan?.time ?? details.my_ride_time,
    driver: booking?.driver_details ?? null,
    link: booking?.booking_link ?? null,
  };

  return (
    <>
      <Header
        title={details.partner_first_name}
        back={`/trips/${details.my_trip_id}`}
        right={
          open ? (
            <SafetyMenu
              details={shareDetails}
              confirmed={details.status === "confirmed"}
              startOpen={report === "1" || safety === "1"}
              cancelRide={cancelRide.bind(null, id)}
              blockRider={blockRider.bind(null, id)}
              reportRider={reportRider.bind(null, id)}
            />
          ) : undefined
        }
      />
      <main className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 text-sm">
          {open ? (
            <PhotoZoom src={details.partner_photo_url} name={details.partner_first_name} />
          ) : (
            <Avatar src={details.partner_photo_url} name={details.partner_first_name} size="sm" />
          )}
          <div className="min-w-0 flex-1 text-slate-600">
            <p>
              {details.partner_first_name} from {details.partner_area}
              {details.direction === "to_airport" ? ` · going to ${details.airport_iata}` : ` · coming from ${details.airport_iata}`}
            </p>
            {(details.partner_id_verified || details.partner_pass_verified != null) && (
              <p className="mt-1 flex flex-wrap gap-1">
                {details.partner_id_verified && <IdVerifiedBadge small />}
                {details.partner_pass_verified === true && <VerifiedBadge small />}
                {details.partner_pass_verified === false && <PassNotVerifiedTag />}
              </p>
            )}
          </div>
        </div>

        {(partnerChange || myBadge) && (
          <div className="space-y-2 px-4 pt-4">
            {partnerChange && <PartnerFlightNote p={partnerChange} toAirport={toAirport} />}
            {myBadge && changes && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                <span>Your flight:</span>
                <FlightBadgeTag badge={myBadge} />
                {!changes.cancelled && (
                  <span>
                    now {toAirport ? "departs" : "lands"} at <LocalTime iso={changes.flight_time} withDate={false} />
                  </span>
                )}
              </p>
            )}
          </div>
        )}

        {details.status === "confirmed" && (
          <div className="space-y-3 px-4 pt-4">
            <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
              <p className="font-semibold">Ride confirmed</p>
              {booking?.plan ? (
                <p className="mt-0.5">
                  Pickup at {booking.plan.pickup}, <LocalTime iso={booking.plan.time} />
                </p>
              ) : null}
            </div>
            {toRate && <RateRideCard ride={toRate} />}
            <SafetyNote name={details.partner_first_name} hasPhoto={!!details.partner_photo_url} details={shareDetails} />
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
                partnerPin={partnerPin}
                myPinSent={myPinSent}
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
            initialMessages={chatMessages}
            confirmed={details.status === "confirmed"}
            partnerName={details.partner_first_name}
            defaultTime={details.my_ride_time}
            fromAirport={details.direction === "from_airport"}
          />
        ) : reinstatable ? (
          <div className="m-4">
            <ReinstateCard r={reinstatable} action={reinstateMatch.bind(null, details.my_trip_id, id)} />
          </div>
        ) : askAgain ? (
          <div className="m-4 space-y-3 rounded-xl bg-slate-100 p-3 text-sm text-slate-600">
            <p>
              This request ran out before {askAgain.mine ? `${details.partner_first_name} replied` : "you replied"}. There&apos;s still time, so
              you can ask again.
            </p>
            <form action={askAgainFromChat.bind(null, details.my_trip_id, askAgain.partnerTripId)}>
              <PendingButton
                className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:bg-slate-400"
                pendingLabel="Sending…"
              >
                {askAgain.mine ? `Ask ${details.partner_first_name} again` : `Ask ${details.partner_first_name} to share`}
              </PendingButton>
            </form>
          </div>
        ) : (
          <p className="m-4 rounded-xl bg-slate-100 p-3 text-sm text-slate-600">This chat is closed.</p>
        )}

      </main>
    </>
  );
}

/** Pinned at the top of a confirmed ride: what to check when you meet, and sharing with family. */
function SafetyNote({ name, hasPhoto, details }: { name: string; hasPhoto: boolean; details: ShareDetails }) {
  return (
    <section className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" aria-labelledby="safety-note">
      <h2 id="safety-note" className="flex items-center gap-1.5 font-semibold">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5z" />
        </svg>
        Stay safe with {name}
      </h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          {name} is someone you met on Airbuddy. We check phone numbers and boarding passes, but we can&apos;t promise who anyone is.
        </li>
        {hasPhoto ? (
          <li>When you meet, check {name} looks like their photo before you get in.</li>
        ) : (
          <li>
            {name} hasn&apos;t added a photo, so take extra care. Ask what they&apos;re wearing, and check the name on their boarding pass when
            you meet.
          </li>
        )}
        <li>
          It&apos;s your call. If anything feels off, you don&apos;t have to share. Cancel from Safety at the top, no reason needed.
        </li>
        <li>Share your live location with family or a friend until you reach.</li>
      </ul>
      <ShareTrip details={details} />
    </section>
  );
}
