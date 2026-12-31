import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { LocalTime } from "@/components/LocalTime";
import { BigTime } from "@/components/BigTime";
import { ConfirmAction } from "@/components/ConfirmAction";
import { airportLabel } from "@/lib/airportCity";
import { needsBiggerCar } from "@/lib/party";
import { BiggerCarNote, PartyIcons } from "@/components/Party";
import { requireUser } from "@/lib/supabase/server";
import type { ClosestRide, Match, OtherRide, RequestStatus, Trip } from "@/lib/types";
import { cancelTrip, reinstateMatch, requestMatch, respondToRequest, takeSuggestedTime } from "../actions";
import { flightBadge, partnersToMention, type FlightChanges } from "@/lib/flightChanges";
import { FlightBadgeTag, PartnerFlightNote, ReinstateCard } from "@/components/FlightChange";
import { Avatar, FlightNotCheckedTag, NoPhotoTag, PassNotVerifiedTag } from "@/components/Avatar";
import { AddPhoto } from "./AddPhoto";
import { OutsideFiltersAsk } from "./OutsideFiltersAsk";
import { InviteBuddy } from "./InviteBuddy";
import { durationText } from "@/lib/friendlyTime";
import { BoardingPass, VerifiedBadge } from "./BoardingPass";
import { IdVerifiedBadge, IdVerifyCard } from "@/components/IdVerify";
import { ekycConfigured } from "@/lib/ekyc";
import { startIdCheck } from "../../profile/verify-id/actions";
import { RatingLine } from "@/components/Ratings";
import type { RatingStats } from "@/lib/ratings";
import { PendingButton } from "@/components/PendingButton";

type Request = {
  id: string;
  from_trip_id: string;
  to_trip_id: string;
  from_user_id: string;
  status: RequestStatus;
  expires_at: string;
};

function effectiveStatus(r: Request): RequestStatus {
  return r.status === "pending" && new Date(r.expires_at).getTime() < Date.now() ? "expired" : r.status;
}

/** True while neither ride has started yet. */
function notStarted(...times: string[]) {
  return times.every((t) => new Date(t).getTime() > Date.now());
}

function timeGap(minutes: number, toAirport: boolean) {
  if (minutes === 0) return `${toAirport ? "leaves" : "ready"} at the same time`;
  const when = minutes > 0 ? "after" : "before";
  return `${toAirport ? "leaves" : "ready"} ${durationText(minutes)} ${when} you`;
}

export default async function TripPage({ params, searchParams }: PageProps<"/trips/[id]">) {
  const { id } = await params;
  const { error, notice } = await searchParams;
  const { supabase, user } = await requireUser();

  const { data: trip } = await supabase
    .from("trips")
    .select("id, direction, flight_number, airport_iata, airport_name, terminal, flight_time, ride_time, area, status, boarding_pass_verified_at, seats, bags, flight_source")
    .eq("id", id)
    .single<Trip>();
  if (!trip) notFound();
  const toAirport = trip.direction === "to_airport";

  // Fails quietly until the 2026-12-08 ID verification SQL is run.
  const idCheckQuery = supabase.from("profiles").select("id_verified_at").eq("id", user.id).maybeSingle<{ id_verified_at: string | null }>();
  const [{ data: matchRows }, { data: requestRows }, { data: me }, { data: changesData }, { data: otherRows }, { data: closestRows }] = await Promise.all([
    trip.status === "open" ? supabase.rpc("find_matches", { p_trip_id: id }) : Promise.resolve({ data: [] }),
    supabase
      .from("match_requests")
      .select("id, from_trip_id, to_trip_id, from_user_id, status, expires_at")
      .or(`from_trip_id.eq.${id},to_trip_id.eq.${id}`)
      .order("created_at", { ascending: false }),
    supabase.from("profiles").select("photo_url").eq("id", user.id).single<{ photo_url: string | null }>(),
    // Missing until the 2026-12-07 flight changes SQL is run; then nothing about changes is shown.
    supabase.rpc("flight_changes", { p_trip: id }),
    // Rides outside this rider's own filters. Missing until the 2026-12-15 other rides SQL is run; then none are shown.
    trip.status === "open" ? supabase.rpc("find_other_rides", { p_trip_id: id }) : Promise.resolve({ data: [] }),
    // The closest riders beyond 5 km / 1 hour. Missing until the 2026-12-31 closest rides SQL is run; then none are shown.
    trip.status === "open" ? supabase.rpc("find_closest_rides", { p_trip_id: id }) : Promise.resolve({ data: [] }),
  ]);
  const { data: idCheck } = await idCheckQuery;
  const changes = (changesData ?? null) as FlightChanges | null;
  const myBadge = changes ? flightBadge(changes) : null;
  const buddyNotes = partnersToMention(changes);
  // The photo is optional at sign-up, so riders without one are asked for it here, with the boarding pass.
  const needsPhoto = !me?.photo_url && trip.status !== "cancelled";
  const others = (otherRows ?? []) as OtherRide[];
  // Riders who asked you despite their own same-gender setting count as matches here, so you see who they are.
  const matches = [...((matchRows ?? []) as Match[]), ...others.filter((o) => !o.not_same_gender && !o.not_verified)];
  const outside = others.filter((o) => o.not_same_gender || o.not_verified);
  const closest = (closestRows ?? []) as ClosestRide[];
  // Ratings of matched riders with at least 2; missing until the 2026-12-10 ratings SQL is run.
  const { data: ratingRows } = matches.length + outside.length + closest.length
    ? await supabase.rpc("trip_ratings", { p_trip_ids: [...matches, ...outside, ...closest].map((m) => m.trip_id) })
    : { data: [] };
  const ratings = new Map(((ratingRows ?? []) as (RatingStats & { trip_id: string })[]).map((r) => [r.trip_id, r]));
  const requests = ((requestRows ?? []) as Request[]).map((r) => ({ ...r, status: effectiveStatus(r) }));
  const requestFor = (otherTripId: string) =>
    requests.find((r) => r.from_trip_id === otherTripId || r.to_trip_id === otherTripId);
  // A request that ran out unanswered can be sent again while the two rides still match (they're
  // listed here) and neither has started yet.
  const askAgain = (m: Match, req: Request | undefined) =>
    req?.status === "expired" && notStarted(trip.ride_time, m.ride_time)
      ? requestMatch.bind(null, id, m.trip_id)
      : undefined;
  const incoming = requests.filter((r) => r.from_user_id !== user.id && r.status === "pending");
  const chats = requests.filter((r) => r.status === "accepted" || r.status === "confirmed");

  // Both parties together, when they won't fit a regular cab.
  const biggerCar = (m: Match | undefined) =>
    m && m.seats != null && trip.seats != null && trip.bags != null && needsBiggerCar({ seats: trip.seats, bags: trip.bags }, m)
      ? { seats: trip.seats + m.seats, bags: trip.bags + m.bags }
      : null;
  const pendingFromThem = new Set(incoming.map((r) => r.from_trip_id));
  // Riders who already asked you appear once, in the requests section with Accept and Decline.
  const listed = matches.filter((m) => !pendingFromThem.has(m.trip_id));
  const outsideListed = outside.filter((m) => !pendingFromThem.has(m.trip_id));
  // The closest riders show when nobody else does, and always once you're talking to one of them.
  const closestListed = closest
    .filter((m) => !pendingFromThem.has(m.trip_id))
    .filter((m) => listed.length + outsideListed.length === 0 || requestFor(m.trip_id));
  const myFilters = [
    outside.some((o) => o.not_same_gender) && "riders of my gender only",
    outside.some((o) => o.not_verified) && "verified riders only",
  ].filter(Boolean) as string[];
  const windowStart = new Date(new Date(trip.ride_time).getTime() - 60 * 60_000).toISOString();
  const windowEnd = new Date(new Date(trip.ride_time).getTime() + 60 * 60_000).toISOString();

  return (
    <>
      <Header title={`${toAirport ? "To" : "From"} ${airportLabel(trip.airport_iata)}`} back="/trips" />
      <main className="flex-1 space-y-6 px-4 py-6">
        <section className="card text-sm">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
            <span>
              {trip.flight_number} · {trip.airport_iata}
              {trip.terminal ? ` Terminal ${trip.terminal}` : ""}
            </span>
            <FlightBadgeTag badge={myBadge} />
          </p>
          {/* The ride time is what riders plan around, so it comes first and biggest. */}
          <div className="mt-3 grid grid-cols-[1.25fr_1fr] gap-2">
            <BigTime
              iso={trip.ride_time}
              label={toAirport ? `Leaving ${trip.area}` : "Pickup at the airport"}
              size="lg"
              className="rounded-xl bg-sky-50 p-3 ring-1 ring-sky-200"
            />
            <BigTime iso={trip.flight_time} label={toAirport ? "Flight departs" : "Flight lands"} size="sm" className="rounded-xl bg-slate-50 p-3" />
          </div>
          {changes?.scheduled_time && !changes.cancelled && myBadge && (
            <p className="mt-2 text-xs text-slate-600">
              Was due to {toAirport ? "depart" : "land"} at <LocalTime iso={changes.scheduled_time} withDate={false} />.
            </p>
          )}
          {trip.flight_source === "manual" ? (
            <p className="mt-2 text-xs text-slate-500">
              You typed this flight in, so we couldn&apos;t check it yet. We&apos;ll keep looking it up and tell you if it moves. Until then,
              other riders see &quot;Flight not checked&quot;.
            </p>
          ) : (
            !toAirport && <p className="mt-2 text-xs text-slate-500">Ready for pickup after bags. We update this if the flight is delayed.</p>
          )}
        </section>

        {changes?.cancelled && trip.status !== "cancelled" && (
          <section className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-950 ring-1 ring-red-200">
            <p className="font-semibold">Your flight looks cancelled</p>
            <p>
              We&apos;ve hidden this trip from new matches for now and cancelled any shared ride, telling the other rider. If
              you&apos;re not flying, cancel the trip. If you are, reinstate your ride below. When the flight is back on, the trip shows in
              matches again by itself.
            </p>
          </section>
        )}

        {changes?.suggested_ride_time && trip.status !== "cancelled" && (
          <section className="space-y-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
            <p className="font-semibold">
              Your flight now departs at <LocalTime iso={changes.flight_time} withDate={false} />
            </p>
            <p>
              Leave home at <strong><LocalTime iso={changes.suggested_ride_time} withDate={false} /></strong> instead of{" "}
              <LocalTime iso={trip.ride_time} withDate={false} />? We&apos;ll tell anyone you&apos;re talking to.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <form action={takeSuggestedTime.bind(null, id, false)}>
                <PendingButton className="btn-secondary w-full" pendingLabel="Saving…">Keep my time</PendingButton>
              </form>
              <form action={takeSuggestedTime.bind(null, id, true)}>
                <PendingButton pendingLabel="Saving…">Use new time</PendingButton>
              </form>
            </div>
          </section>
        )}

        {(changes?.reinstatable ?? []).length > 0 && trip.status === "open" && (
          <section className="space-y-2">
            {changes!.reinstatable!.map((r) => (
              <ReinstateCard key={r.request_id} r={r} action={reinstateMatch.bind(null, id, r.request_id)} />
            ))}
          </section>
        )}

        {buddyNotes.length > 0 && (
          <section className="space-y-2">
            {buddyNotes.map((p) => (
              <PartnerFlightNote key={p.request_id} p={p} toAirport={toAirport} link />
            ))}
          </section>
        )}

        {needsPhoto && (
          <a href="#your-photo" className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
            <span>
              <strong>Add your photo.</strong> Riders without one are less likely to be accepted.
            </span>
            <span className="shrink-0 font-semibold text-amber-800">Add ↓</span>
          </a>
        )}

        {typeof error === "string" && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {typeof notice === "string" && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

        {chats.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold">Your chats</h2>
            {chats.map((r) => (
              <Link key={r.id} href={`/chat/${r.id}`} className="card flex items-center justify-between hover:border-sky-300">
                <span className="text-sm">{r.status === "confirmed" ? "Ride confirmed: view plan" : "Chat open: agree a plan"}</span>
                <span className="text-sky-700">→</span>
              </Link>
            ))}
          </section>
        )}

        {incoming.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold">{incoming.length === 1 ? "Someone wants to share with you" : "Riders who want to share with you"}</h2>
            {incoming.map((r) => {
              const m =
                matches.find((x) => x.trip_id === r.from_trip_id) ??
                outside.find((x) => x.trip_id === r.from_trip_id) ??
                closest.find((x) => x.trip_id === r.from_trip_id);
              return (
                <div key={r.id} className="card space-y-3 border-amber-300">
                  <div className="flex items-center gap-3">
                    <Avatar src={m?.photo_url ?? null} name={m?.first_name} />
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-semibold">{m?.first_name ?? "A rider"}</span>
                        {m?.id_verified && <IdVerifiedBadge small />}
                        {m && (m.boarding_pass_verified ? <VerifiedBadge small /> : <PassNotVerifiedTag />)}
                        {m && !m.photo_url && <NoPhotoTag />}
                        {m?.flight_checked === false && <FlightNotCheckedTag />}
                      </p>
                      {m ? (
                        <>
                          <RatingLine stats={ratings.get(m.trip_id)} />
                          <p className="text-slate-600">
                            {m.area} · {m.distance_band}
                          </p>
                          <p className="text-slate-600">{timeGap(m.minutes_apart, toAirport)}</p>
                          {m.seats != null && (
                            <p className="mt-1">
                              <PartyIcons seats={m.seats} bags={m.bags} />
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="text-slate-600">wants to share a ride</p>
                      )}
                      <p className="mt-1 text-xs text-slate-500">
                        Reply by <LocalTime iso={r.expires_at} withDate={false} />
                      </p>
                    </div>
                  </div>
                  {biggerCar(m) && <BiggerCarNote {...biggerCar(m)!} />}
                  <div className="grid grid-cols-2 gap-2">
                    <form action={respondToRequest.bind(null, id, r.id, false)}>
                      <PendingButton className="btn-secondary w-full" pendingLabel="Declining…">Decline</PendingButton>
                    </form>
                    <form action={respondToRequest.bind(null, id, r.id, true)}>
                      <PendingButton pendingLabel="Opening…">Accept and chat</PendingButton>
                    </form>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {trip.status === "open" && (
          <section className="space-y-2">
            <h2 className="font-semibold">
              {listed.length === 0
                ? incoming.length > 0
                  ? "No other matches yet"
                  : "No matches yet"
                : `${listed.length} ${listed.length === 1 ? "match" : "matches"}`}
            </h2>
            {listed.length === 0 && (
              <div className="card space-y-1 text-sm">
                <p className="text-slate-700">
                  We&apos;re looking for riders within 5 km {toAirport ? "leaving" : "ready for pickup"} between{" "}
                  <LocalTime iso={windowStart} withDate={false} /> and <LocalTime iso={windowEnd} withDate={false} />.
                </p>
                <p className="text-slate-500">We&apos;ll notify you as soon as someone adds a matching trip. Most riders add theirs a day or two before flying.</p>
              </div>
            )}
            {listed.map((m, i) => {
              const req = requestFor(m.trip_id);
              const firstFurther = m.distance_band === "2 to 5 km" && listed[i - 1]?.distance_band !== "2 to 5 km";
              return (
                <Fragment key={m.trip_id}>
                {firstFurther && (
                  <h3 className="pt-2 text-sm font-semibold text-slate-600">A bit further away (2 to 5 km)</h3>
                )}
                <div className="card space-y-3">
                  <div className="flex items-center gap-3">
                    <Avatar src={m.photo_url} name={m.first_name} />
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-semibold">{m.first_name}</span>
                        {m.id_verified && <IdVerifiedBadge small />}
                        {m.boarding_pass_verified ? <VerifiedBadge small /> : <PassNotVerifiedTag />}
                        {!m.photo_url && <NoPhotoTag />}
                        {m.flight_checked === false && <FlightNotCheckedTag />}
                      </p>
                      <RatingLine stats={ratings.get(m.trip_id)} />
                      <p className="text-slate-600">
                        {m.area} · {m.distance_band}
                      </p>
                      <p className="text-slate-600">
                        {timeGap(m.minutes_apart, toAirport)}
                        {m.same_terminal && m.terminal ? ` · same terminal` : ""}
                      </p>
                      {m.seats != null && (
                        <p className="mt-1">
                          <PartyIcons seats={m.seats} bags={m.bags} />
                        </p>
                      )}
                    </div>
                    {!req && (
                      <form action={requestMatch.bind(null, id, m.trip_id)}>
                        <PendingButton
                          className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:bg-slate-400"
                          pendingLabel="Sending…"
                        >
                          Ask to share
                        </PendingButton>
                      </form>
                    )}
                  </div>
                  {biggerCar(m) && <BiggerCarNote {...biggerCar(m)!} />}
                  {req && <RequestState status={req.status} expiresAt={req.expires_at} name={m.first_name} chatId={req.id} mine={req.from_user_id === user.id} askAgain={askAgain(m, req)} />}
                </div>
                </Fragment>
              );
            })}

            {outsideListed.length > 0 && (
              <div className="space-y-2 pt-4">
                <h3 className="font-semibold">Other rides available</h3>
                <p className="text-sm text-slate-600">
                  These riders aren&apos;t based on your filters ({myFilters.join(", ")}), but they&apos;re going your way at about the same time.
                </p>
                {outsideListed.map((m) => {
                  const req = requestFor(m.trip_id);
                  const reasons = [m.not_verified && "isn't verified yet", m.not_same_gender && "isn't the same gender as you"].filter(Boolean) as string[];
                  return (
                    <div key={m.trip_id} className="card space-y-3 border-dashed">
                      <div className="flex items-center gap-3">
                        <Avatar src={m.photo_url} name={m.first_name} />
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-semibold">{m.first_name}</span>
                            {m.id_verified && <IdVerifiedBadge small />}
                            {m.boarding_pass_verified ? <VerifiedBadge small /> : <PassNotVerifiedTag />}
                            {!m.photo_url && <NoPhotoTag />}
                            {m.flight_checked === false && <FlightNotCheckedTag />}
                            <OutsideFiltersTag />
                          </p>
                          <RatingLine stats={ratings.get(m.trip_id)} />
                          <p className="text-slate-600">
                            {m.area} · {m.distance_band}
                          </p>
                          <p className="text-slate-600">
                            {timeGap(m.minutes_apart, toAirport)}
                            {m.same_terminal && m.terminal ? ` · same terminal` : ""}
                          </p>
                          {m.seats != null && (
                            <p className="mt-1">
                              <PartyIcons seats={m.seats} bags={m.bags} />
                            </p>
                          )}
                        </div>
                      </div>
                      {biggerCar(m) && <BiggerCarNote {...biggerCar(m)!} />}
                      {req ? (
                        <RequestState status={req.status} expiresAt={req.expires_at} name={m.first_name} chatId={req.id} mine={req.from_user_id === user.id} askAgain={askAgain(m, req)} />
                      ) : (
                        <OutsideFiltersAsk action={requestMatch.bind(null, id, m.trip_id)} name={m.first_name} reasons={reasons} />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {closestListed.length > 0 && (
              <div className="space-y-2 pt-4" data-testid="closest-rides">
                <h3 className="font-semibold">{closestListed.length === 1 ? "Closest rider" : "Closest riders"}</h3>
                <p className="text-sm text-slate-600">
                  Not within 5 km and an hour of you, but going {toAirport ? "to" : "from"} the same airport. Sharing could still save you both
                  money.
                </p>
                {closestListed.map((m) => {
                  const req = requestFor(m.trip_id);
                  return (
                    <div key={m.trip_id} className="card space-y-3 border-dashed">
                      <div className="flex items-center gap-3">
                        <Avatar src={m.photo_url} name={m.first_name} />
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-semibold">{m.first_name}</span>
                            {m.id_verified && <IdVerifiedBadge small />}
                            {m.boarding_pass_verified ? <VerifiedBadge small /> : <PassNotVerifiedTag />}
                            {!m.photo_url && <NoPhotoTag />}
                            {m.flight_checked === false && <FlightNotCheckedTag />}
                          </p>
                          <RatingLine stats={ratings.get(m.trip_id)} />
                          <p className="text-slate-600">
                            {m.area} · {m.distance_band}
                          </p>
                          <p className="text-slate-600">
                            {timeGap(m.minutes_apart, toAirport)}
                            {m.same_terminal && m.terminal ? ` · same terminal` : ""}
                          </p>
                          {m.seats != null && (
                            <p className="mt-1">
                              <PartyIcons seats={m.seats} bags={m.bags} />
                            </p>
                          )}
                        </div>
                      </div>
                      {biggerCar(m) && <BiggerCarNote {...biggerCar(m)!} />}
                      {req ? (
                        <RequestState status={req.status} expiresAt={req.expires_at} name={m.first_name} chatId={req.id} mine={req.from_user_id === user.id} askAgain={askAgain(m, req)} />
                      ) : (
                        <OutsideFiltersAsk
                          action={requestMatch.bind(null, id, m.trip_id)}
                          name={m.first_name}
                          title="A bit out of your way"
                          message={`${m.first_name} is ${m.distance_band} from you and ${timeGap(m.minutes_apart, toAirport)}. One of you may need to wait or add a stop. Ask anyway?`}
                          askLabel="Ask anyway"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {trip.status === "open" && (
          <InviteBuddy
            tripId={trip.id}
            direction={trip.direction}
            airport={trip.airport_iata}
            rideIso={trip.ride_time}
            area={trip.area}
            noMatches={listed.length + outsideListed.length + incoming.length + chats.length === 0}
          />
        )}

        {needsPhoto && <AddPhoto userId={user.id} />}

        {trip.status !== "cancelled" && <BoardingPass tripId={trip.id} verified={!!trip.boarding_pass_verified_at} />}

        {/* Optional and once per profile, offered after the trip is added. Hidden until the ID SQL is run and keys are set. */}
        {trip.status !== "cancelled" && idCheck && !idCheck.id_verified_at && ekycConfigured() && (
          <IdVerifyCard action={startIdCheck} back={`/trips/${trip.id}`} compact />
        )}

        {trip.status === "open" && (
          <ConfirmAction
            action={cancelTrip.bind(null, id)}
            label="Cancel this trip"
            question={`Cancel your trip ${toAirport ? "to" : "from"} ${airportLabel(trip.airport_iata)}? Anyone you've asked won't be able to reply.`}
            confirmLabel="Cancel trip"
            keepLabel="Keep trip"
          />
        )}

        {/* The header arrow is easy to miss, so a plain way back sits at the end of the page too. */}
        <Link href="/trips" className="block w-full py-3 text-center text-sm font-medium text-sky-700">
          ← Back to your trips
        </Link>
      </main>
    </>
  );
}

function OutsideFiltersTag() {
  return <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Not in your filters</span>;
}

/** Where your request to a match stands, in words. */
function RequestState({
  status,
  expiresAt,
  name,
  chatId,
  mine,
  askAgain,
}: {
  status: RequestStatus;
  expiresAt: string;
  name: string;
  chatId: string;
  /** Whether you sent the request (otherwise they asked you). */
  mine: boolean;
  /** Set when the request ran out and there's still time to ask again. */
  askAgain?: () => Promise<void>;
}) {
  if (status === "pending")
    return (
      <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
        Request sent. {name} has until <LocalTime iso={expiresAt} withDate={false} /> to reply, and we&apos;ll notify you.
      </p>
    );
  if (status === "accepted" || status === "confirmed")
    return (
      <Link href={`/chat/${chatId}`} className="block rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
        {status === "confirmed" ? "Ride confirmed: view plan →" : `${name} accepted. Open chat →`}
      </Link>
    );
  if (status === "expired")
    return (
      <div className="space-y-2 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">
        <p>
          {mine ? `${name} didn't reply in time.` : `${name}'s request ran out before you replied.`}
          {askAgain && " There's still time, so you can ask again."}
        </p>
        {askAgain && (
          <form action={askAgain}>
            <PendingButton
              className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:bg-slate-400"
              pendingLabel="Sending…"
            >
              {mine ? `Ask ${name} again` : `Ask ${name} to share`}
            </PendingButton>
          </form>
        )}
      </div>
    );
  return <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">{name} isn&apos;t available for this ride.</p>;
}
