-- Flight changes, handled end to end (follows the flight_check migration).
--
--   * Every change of 5+ minutes is saved, so the trip, the trips list and the chat can
--     show "Delayed 50 min" or "Flight cancelled" to riders who missed the push.
--   * Trips from the airport: a change of 20+ minutes still moves the pickup by itself.
--   * Trips to the airport: a delay of 30+ minutes (or a flight leaving 15+ minutes
--     earlier) suggests a new leave-home time. The rider taps to use it; nothing moves
--     on its own.
--   * Riders with a pending request (sent or waiting on them) are told too, not just
--     accepted and confirmed buddies.
--   * Both riders are told when the change puts them more than an hour apart.
--   * A cancelled flight hides the trip from everyone's matches until it's back on, and
--     cancels its shared rides and requests. Both riders are told, and either can
--     reinstate the ride from the trip page or the chat.
--   * A trip whose time moved is matched again: riders now in range hear about it.
--
-- Safe to run before or after the app update. Run once in the Supabase SQL Editor.

alter table public.trips
  -- The flight time as first added, kept once the flight changes, for "Delayed 50 min".
  add column if not exists flight_scheduled_time timestamptz,
  -- To the airport: the flight time the rider's leave-home time was planned around.
  add column if not exists leave_planned_for timestamptz,
  -- To the airport: a new leave-home time suggested after the flight changed.
  add column if not exists suggested_ride_time timestamptz;

alter table public.match_requests
  -- Set when a cancelled flight cancelled this request: the status it had, so it can be reinstated.
  add column if not exists flight_cancelled_status text
    check (flight_cancelled_status in ('pending', 'accepted', 'confirmed'));

-- Riders with a live request with this trip: pending (not expired), accepted or confirmed,
-- with their own trip, ride time and the pickup time of an agreed plan, if any.
create or replace function public.flight_buddies(p_trip uuid)
returns table (user_id uuid, request_id uuid, status text, trip_id uuid, ride_time timestamptz, plan_time timestamptz)
language sql stable security definer set search_path = '' as $$
  select case when r.from_trip_id = p_trip then r.to_user_id else r.from_user_id end,
         r.id,
         r.status,
         o.id,
         o.ride_time,
         (select (m.plan ->> 'time')::timestamptz from public.messages m
          where m.request_id = r.id and m.kind = 'plan' and m.plan_status = 'accepted'
          order by m.created_at desc limit 1)
  from public.match_requests r
  join public.trips o on o.id = case when r.from_trip_id = p_trip then r.to_trip_id else r.from_trip_id end
  where p_trip in (r.from_trip_id, r.to_trip_id)
    and (r.status in ('accepted', 'confirmed') or (r.status = 'pending' and r.expires_at > now()))
$$;
revoke execute on function public.flight_buddies(uuid) from public, anon, authenticated;

-- Short "Delayed 50 min" / "2 hr 10 min" text for alerts.
create or replace function public.alert_minutes(p_shift interval) returns text
language sql immutable set search_path = '' as $$
  select case
    when m < 60 then m || ' min'
    when m % 60 = 0 then (m / 60) || ' hr'
    else (m / 60) || ' hr ' || (m % 60) || ' min'
  end
  from (select abs(round(extract(epoch from p_shift) / 60))::int as m) x
$$;
revoke execute on function public.alert_minutes(interval) from public, anon, authenticated;

-- Tells riders with a live request how a trip's new time sits next to theirs.
-- p_title is the headline; the body adds a warning when the two are more than an hour apart.
create or replace function public.tell_flight_buddies(p_trip public.trips, p_title text, p_body text, p_new_ride timestamptz)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  ours timestamptz;
  apart boolean;
begin
  for r in select * from public.flight_buddies(p_trip.id) loop
    -- An agreed plan's pickup time is what both riders are working to.
    ours := coalesce(r.plan_time, r.ride_time);
    apart := p_new_ride is not null and abs(extract(epoch from p_new_ride - ours)) > 3600;
    perform public.notify(r.user_id, p_title,
      p_body ||
      case
        when not apart then ''
        when r.status = 'pending' then ' That''s over an hour from yours, so this may no longer work.'
        else ' That''s over an hour from ' || case when r.plan_time is not null then 'your plan' else 'yours' end
             || ', so agree a new time in the chat or cancel.'
      end,
      case when r.status = 'pending' then '/trips/' || r.trip_id else '/chat/' || r.request_id end,
      case when r.status = 'pending' then 'trip-' || r.trip_id else 'chat-' || r.request_id end);
  end loop;
end;
$$;
revoke execute on function public.tell_flight_buddies(public.trips, text, text, timestamptz) from public, anon, authenticated;

-- The rider whose time moved hears if any live request is now more than an hour away.
create or replace function public.flight_gap_note(p_trip uuid, p_new_ride timestamptz) returns text
language sql stable security definer set search_path = '' as $$
  select case when count(*) = 0 then ''
    when count(*) = 1 then ' That''s over an hour from ' || max(public.first_name(b.user_id)) || '''s time, so check with them.'
    else ' That''s over an hour from ' || count(*) || ' riders you''re talking to, so check with them.'
  end
  from public.flight_buddies(p_trip) b
  where abs(extract(epoch from p_new_ride - coalesce(b.plan_time, b.ride_time))) > 3600
$$;
revoke execute on function public.flight_gap_note(uuid, timestamptz) from public, anon, authenticated;

-- Riders whose open trip can now share with this one hear about it (same rule as a new trip).
create or replace function public.notify_matches_for(p_trip uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trips;
  o public.trips;
begin
  select * into t from public.trips where id = p_trip;
  if not found or t.status <> 'open' then return; end if;
  for o in
    select * from public.trips x
    where x.status = 'open' and x.airport_iata = t.airport_iata and x.direction = t.direction
      and x.ride_time between t.ride_time - interval '1 hour' and t.ride_time + interval '1 hour'
      and extensions.st_dwithin(x.match_point, t.match_point, 5000)
  loop
    continue when not public.trips_can_share(o, t);
    -- Already talking: no need to announce them again.
    continue when exists (
      select 1 from public.match_requests r
      where (r.from_trip_id = o.id and r.to_trip_id = t.id) or (r.from_trip_id = t.id and r.to_trip_id = o.id)
    );
    continue when exists (
      select 1 from public.notifications
      where user_id = o.user_id and tag = 'match-' || o.id and created_at > now() - interval '30 minutes'
    );
    perform public.notify(o.user_id, 'New ride buddy for your trip at ' || o.airport_iata,
      public.first_name(t.user_id) || '''s flight changed and now fits your time.', '/trips/' || o.id, 'match-' || o.id);
  end loop;
end;
$$;
revoke execute on function public.notify_matches_for(uuid) from public, anon, authenticated;

-- A cancelled flight cancels the trip's live requests and shared rides, keeping what they
-- were (and any booking) so either rider can reinstate them. Both trips go back to matching.
create or replace function public.cancel_for_flight(p_trip uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q public.match_requests;
begin
  for q in
    update public.match_requests set flight_cancelled_status = status, status = 'cancelled'
    where p_trip in (from_trip_id, to_trip_id)
      and (status in ('accepted', 'confirmed') or (status = 'pending' and expires_at > now()))
    returning *
  loop
    update public.trips set status = 'open' where id in (q.from_trip_id, q.to_trip_id) and status = 'matched';
  end loop;
end;
$$;
revoke execute on function public.cancel_for_flight(uuid) from public, anon, authenticated;

-- Either rider brings back a request or ride that a cancelled flight cancelled, if both
-- trips are still open and the ride hasn't passed.
create or replace function public.reinstate_match(p_request_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  q public.match_requests;
  other uuid;
  back text;
begin
  select * into q from public.match_requests
  where id = p_request_id and auth.uid() in (from_user_id, to_user_id)
    and status = 'cancelled' and flight_cancelled_status is not null
  for update;
  if not found then raise exception 'request not found'; end if;
  if exists (select 1 from public.trips where id in (q.from_trip_id, q.to_trip_id)
             and (status <> 'open' or ride_time < now() - interval '1 hour')) then
    raise exception 'this ride can no longer be reinstated';
  end if;

  -- A request that ran out of time while cancelled comes back with an hour to reply.
  back := q.flight_cancelled_status;
  update public.match_requests set status = back, flight_cancelled_status = null,
    expires_at = case when back = 'pending' then greatest(expires_at, now() + interval '1 hour') else expires_at end
  where id = q.id;
  if back = 'confirmed' then
    update public.trips set status = 'matched' where id in (q.from_trip_id, q.to_trip_id);
    -- Same as accept_plan: other open requests for either trip are no longer needed.
    update public.match_requests set status = 'cancelled'
    where id <> q.id and status in ('pending', 'accepted')
      and (from_trip_id in (q.from_trip_id, q.to_trip_id) or to_trip_id in (q.from_trip_id, q.to_trip_id));
  end if;

  other := case when auth.uid() = q.from_user_id then q.to_user_id else q.from_user_id end;
  perform public.notify(other,
    public.first_name(auth.uid()) || ' reinstated your ' || case when back = 'pending' then 'request' else 'shared ride' end,
    'They''re still flying, so it''s back on.',
    case when back = 'pending' then '/trips/' || case when other = q.from_user_id then q.from_trip_id else q.to_trip_id end
         else '/chat/' || q.id end,
    'chat-' || q.id);
  return back;
end;
$$;
revoke execute on function public.reinstate_match(uuid) from public, anon;
grant execute on function public.reinstate_match(uuid) to authenticated;

-- Same as in the notifications migration, except that requests cancelled or reinstated
-- because of a flight get their own alerts (above) instead of the usual ones.
create or replace function public.notify_request_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  other uuid;
  other_trip uuid;
begin
  if new.flight_cancelled_status is distinct from old.flight_cancelled_status then
    return null;
  end if;
  if new.status is distinct from old.status then
    if old.status = 'pending' and new.status = 'accepted' then
      perform public.notify(new.from_user_id, public.first_name(new.to_user_id) || ' accepted your request',
        'Say hi and agree where to meet.', '/chat/' || new.id, 'chat-' || new.id);
    elsif old.status = 'pending' and new.status = 'declined' then
      perform public.notify(new.from_user_id, public.first_name(new.to_user_id) || ' can''t share this time',
        'Your trip is still open. Check your other matches.', '/trips/' || new.from_trip_id, 'trip-' || new.from_trip_id);
    elsif new.status = 'confirmed' then
      other := case when actor = new.from_user_id then new.to_user_id else new.from_user_id end;
      perform public.notify(other, 'Ride confirmed with ' || public.first_name(case when other = new.from_user_id then new.to_user_id else new.from_user_id end),
        'Your ride plan was accepted. Decide who books the cab.', '/chat/' || new.id, 'chat-' || new.id);
    elsif new.status = 'cancelled' and old.status in ('accepted', 'confirmed') then
      foreach other in array array[new.from_user_id, new.to_user_id] loop
        continue when other = actor;
        other_trip := case when other = new.from_user_id then new.from_trip_id else new.to_trip_id end;
        -- Skipped when this rider's trip just got confirmed with someone else.
        continue when (select status from public.trips where id = other_trip) = 'matched';
        perform public.notify(other,
          case when actor is null then 'Your shared ride was cancelled'
               else public.first_name(actor) || ' cancelled the shared ride' end,
          'Your trip is back in matching, so you can find another buddy.', '/trips/' || other_trip, 'trip-' || other_trip);
      end loop;
    end if;
  elsif new.booked_at is not null and new.booked_at is distinct from old.booked_at and new.booker_id is not null then
    other := case when new.booker_id = new.from_user_id then new.to_user_id else new.from_user_id end;
    perform public.notify(other, public.first_name(new.booker_id) || ' booked the cab',
      'Open the chat for the trip link and driver details.', '/chat/' || new.id, 'chat-' || new.id);
  end if;
  return null;
end;
$$;

-- Applies one re-check result to a trip. p_status: 'ok' (p_flight_time is the latest
-- departure or landing time), 'cancelled', or 'unknown' (flight not found).
-- Returns 'moved', 'suggested', 'updated', 'cancelled', 'back_on' or 'none'.
create or replace function public.apply_flight_check(
  p_trip uuid, p_stage int, p_status text, p_flight_time timestamptz
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  t public.trips;
  who text;
  shift interval;
  planned_shift interval;
  new_ride timestamptz;
  suggest timestamptz;
  r record;
  result text := 'none';
begin
  select * into t from public.trips where id = p_trip for update;
  if not found then return 'missing'; end if;

  update public.trips set flight_checks = greatest(flight_checks, p_stage), flight_checked_at = now()
  where id = p_trip;
  if t.status not in ('open', 'matched') then return 'none'; end if;
  who := public.first_name(t.user_id);

  if p_status = 'cancelled' then
    if t.flight_alert is distinct from 'cancelled' then
      update public.trips set flight_alert = 'cancelled', suggested_ride_time = null where id = p_trip;
      perform public.notify(t.user_id, 'Flight ' || t.flight_number || ' looks cancelled',
        case when exists (select 1 from public.flight_buddies(t.id))
          then 'We''ve cancelled your shared ride and hidden this trip from matches. Still flying? Reinstate it from your trip.'
          else 'We''ve hidden this trip from matches. If you''re not flying, cancel it.' end,
        '/trips/' || t.id, 'trip-' || t.id);
      for r in select * from public.flight_buddies(t.id) loop
        perform public.notify(r.user_id, who || '''s flight looks cancelled',
          case when r.status = 'pending' then 'So we''ve cancelled the request. '
               else 'So we''ve cancelled your shared ride. ' end
          || 'Your trip is back in matching. If they''re still flying, you can reinstate it.',
          '/trips/' || r.trip_id, 'trip-' || r.trip_id);
      end loop;
      perform public.cancel_for_flight(t.id);
      result := 'cancelled';
    end if;
    return result;
  end if;

  if p_status <> 'ok' or p_flight_time is null then return result; end if;

  -- The flight service says it's flying after all.
  if t.flight_alert = 'cancelled' then
    update public.trips set flight_alert = null where id = p_trip;
    perform public.notify(t.user_id, 'Flight ' || t.flight_number || ' is back on',
      'Your trip shows in matches again. Reinstate any ride we cancelled from your trip.', '/trips/' || t.id, 'trip-' || t.id);
    for r in
      select case when q.from_trip_id = t.id then q.to_user_id else q.from_user_id end as user_id,
             case when q.from_trip_id = t.id then q.to_trip_id else q.from_trip_id end as trip_id
      from public.match_requests q
      where t.id in (q.from_trip_id, q.to_trip_id) and q.status = 'cancelled' and q.flight_cancelled_status is not null
    loop
      perform public.notify(r.user_id, who || '''s flight is back on',
        'Want to share again? Reinstate your ride from your trip.', '/trips/' || r.trip_id, 'trip-' || r.trip_id);
    end loop;
    result := 'back_on';
  end if;

  shift := p_flight_time - t.flight_time;
  if abs(extract(epoch from shift)) < 5 * 60 then return result; end if;

  -- Small or large, the new time is saved so the trip page can show it.
  update public.trips set
    flight_time = p_flight_time,
    flight_scheduled_time = coalesce(flight_scheduled_time, t.flight_time),
    leave_planned_for = coalesce(leave_planned_for, t.flight_time)
  where id = p_trip;
  if result = 'none' then result := 'updated'; end if;

  if t.direction = 'from_airport' then
    if abs(extract(epoch from shift)) < 20 * 60 then return result; end if;
    -- Same as kerbsideTime() in rideTime.ts: 45 minutes domestic, 75 international.
    new_ride := p_flight_time + case when t.is_international then interval '75 minutes' else interval '45 minutes' end;
    update public.trips set ride_time = new_ride where id = p_trip;
    perform public.notify(t.user_id,
      'Flight ' || t.flight_number || ' now lands at ' || public.alert_time(p_flight_time),
      'Your pickup time moved to ' || public.alert_time(new_ride) || '.' || public.flight_gap_note(t.id, new_ride),
      '/trips/' || t.id, 'trip-' || t.id);
    perform public.tell_flight_buddies(t, who || '''s flight now lands at ' || public.alert_time(p_flight_time),
      'Their pickup moves to ' || public.alert_time(new_ride) || '.', new_ride);
    perform public.notify_matches_for(t.id);
    return 'moved';
  end if;

  -- To the airport: keep the same time at the airport before departure, and suggest it.
  planned_shift := p_flight_time - coalesce(t.leave_planned_for, t.flight_time);
  -- Only alert when this check moved the flight 15+ minutes and the total change is worth acting on.
  if abs(extract(epoch from shift)) < 15 * 60
     or (planned_shift < interval '30 minutes' and planned_shift > interval '-15 minutes') then
    -- A delay that shrank back below the threshold: drop any old suggestion.
    if planned_shift < interval '30 minutes' and planned_shift > interval '-15 minutes' then
      update public.trips set suggested_ride_time = null where id = p_trip;
    end if;
    return result;
  end if;

  suggest := t.ride_time + planned_shift;
  update public.trips set suggested_ride_time = suggest, flight_alert = 'delayed' where id = p_trip;
  if planned_shift > interval '0' then
    perform public.notify(t.user_id,
      'Flight ' || t.flight_number || ' is delayed ' || public.alert_minutes(planned_shift) || ', now ' || public.alert_time(p_flight_time),
      'You could leave home at ' || public.alert_time(suggest) || ' instead. Tap to update your trip.',
      '/trips/' || t.id, 'trip-' || t.id);
    perform public.tell_flight_buddies(t, who || '''s flight is delayed, now ' || public.alert_time(p_flight_time),
      'They may want to leave later than planned. Check with them in the chat.', null);
  else
    perform public.notify(t.user_id,
      'Flight ' || t.flight_number || ' now leaves earlier, at ' || public.alert_time(p_flight_time),
      'Leave home by ' || public.alert_time(suggest) || ' to be safe. Tap to update your trip.',
      '/trips/' || t.id, 'trip-' || t.id);
    perform public.tell_flight_buddies(t, who || '''s flight now leaves earlier, at ' || public.alert_time(p_flight_time),
      'They may need to leave earlier than planned. Check with them in the chat.', null);
  end if;
  return 'suggested';
end;
$$;
revoke execute on function public.apply_flight_check(uuid, int, text, timestamptz) from public, anon, authenticated;

-- The rider takes (or turns down) the suggested leave-home time after their flight changed.
create or replace function public.use_suggested_ride_time(p_trip uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trips;
begin
  select * into t from public.trips where id = p_trip and user_id = auth.uid() for update;
  if not found then raise exception 'trip not found'; end if;
  if t.suggested_ride_time is null then return; end if;
  if p_accept and t.status in ('open', 'matched') then
    update public.trips set ride_time = t.suggested_ride_time, suggested_ride_time = null, leave_planned_for = t.flight_time
    where id = p_trip;
    perform public.tell_flight_buddies(t, public.first_name(t.user_id) || ' now leaves home at ' || public.alert_time(t.suggested_ride_time),
      'Their flight changed, so they moved their leave time.', t.suggested_ride_time);
    perform public.notify_matches_for(p_trip);
  else
    -- Keep my time: not suggested again for this same change.
    update public.trips set suggested_ride_time = null, leave_planned_for = t.flight_time where id = p_trip;
  end if;
end;
$$;
revoke execute on function public.use_suggested_ride_time(uuid, boolean) from public, anon;
grant execute on function public.use_suggested_ride_time(uuid, boolean) to authenticated;

-- What the app shows about flight changes for one of the rider's trips: its own flight,
-- and each rider it has a live request with (their flight and how far apart the times are).
create or replace function public.flight_changes(p_trip uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.trips;
begin
  select * into t from public.trips where id = p_trip and user_id = auth.uid();
  if not found then raise exception 'trip not found'; end if;
  return jsonb_build_object(
    'flight_time', t.flight_time,
    'scheduled_time', t.flight_scheduled_time,
    'cancelled', t.flight_alert = 'cancelled',
    'suggested_ride_time', t.suggested_ride_time,
    -- Rides and requests a cancelled flight cancelled, which either rider can bring back.
    'reinstatable', coalesce((
      select jsonb_agg(jsonb_build_object(
        'request_id', q.id,
        'was', q.flight_cancelled_status,
        'first_name', public.first_name(case when q.from_trip_id = t.id then q.to_user_id else q.from_user_id end),
        'their_flight_cancelled', o.flight_alert = 'cancelled'
      ) order by q.created_at desc)
      from public.match_requests q
      join public.trips o on o.id = case when q.from_trip_id = t.id then q.to_trip_id else q.from_trip_id end
      where t.id in (q.from_trip_id, q.to_trip_id) and q.status = 'cancelled' and q.flight_cancelled_status is not null
        and t.status = 'open' and o.status = 'open' and o.ride_time > now() - interval '1 hour' and t.ride_time > now() - interval '1 hour'
    ), '[]'::jsonb),
    'partners', coalesce((
      select jsonb_agg(jsonb_build_object(
        'request_id', b.request_id,
        'status', b.status,
        'first_name', public.first_name(b.user_id),
        'flight_number', o.flight_number,
        'flight_time', o.flight_time,
        'scheduled_time', o.flight_scheduled_time,
        'cancelled', o.flight_alert = 'cancelled',
        'ride_time', o.ride_time,
        'plan_time', b.plan_time,
        'minutes_apart', round(extract(epoch from o.ride_time - t.ride_time) / 60)::int
      ))
      from public.flight_buddies(t.id) b
      join public.trips o on o.id = b.trip_id
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.flight_changes(uuid) from public, anon;
grant execute on function public.flight_changes(uuid) to authenticated;

-- A trip whose flight looks cancelled is left out of other riders' matches and new-match alerts.
create or replace function public.trips_can_share(a public.trips, b public.trips) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  a_gender text := (select gender from public.profiles where id = a.user_id);
  b_gender text := (select gender from public.profiles where id = b.user_id);
begin
  return a.id <> b.id and a.user_id <> b.user_id
    and a.status = 'open' and b.status = 'open'
    and a.flight_alert is distinct from 'cancelled' and b.flight_alert is distinct from 'cancelled'
    and a.direction = b.direction and a.airport_iata = b.airport_iata
    and b.ride_time between a.ride_time - interval '1 hour' and a.ride_time + interval '1 hour'
    and extensions.st_dwithin(a.match_point, b.match_point, 5000)
    and not exists (select 1 from public.profiles p where p.id in (a.user_id, b.user_id) and p.paused)
    and (not (a.same_gender_only or b.same_gender_only)
         or (a_gender is not null and a_gender = b_gender and a_gender <> 'undisclosed'))
    and not exists (
      select 1 from public.blocks bl
      where (bl.blocker_id = a.user_id and bl.blocked_id = b.user_id)
         or (bl.blocker_id = b.user_id and bl.blocked_id = a.user_id)
    );
end;
$$;
revoke execute on function public.trips_can_share(public.trips, public.trips) from public, anon, authenticated;

-- Same as before (verified_only migration), leaving out trips whose flight looks cancelled.
-- Open trips that can share a cab with p_trip_id, best first.
-- Only callable by the trip's owner; never returns exact addresses.
create or replace function public.find_matches(p_trip_id uuid)
returns table (
  trip_id uuid,
  first_name text,
  photo_url text,
  area text,
  distance_band text,
  minutes_apart int,
  terminal text,
  same_terminal boolean,
  ride_time timestamptz,
  score numeric,
  boarding_pass_verified boolean,
  seats int,
  bags int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.trips;
  my_gender text;
begin
  select * into me from public.trips t where t.id = p_trip_id and t.user_id = auth.uid();
  if not found then
    raise exception 'trip not found';
  end if;

  select p.gender into my_gender from public.profiles p where p.id = me.user_id;

  return query
  select
    o.id,
    split_part(p.full_name, ' ', 1),
    p.photo_url,
    o.area,
    case
      when extensions.st_distance(me.match_point, o.match_point) < 1000 then 'under 1 km'
      when extensions.st_distance(me.match_point, o.match_point) < 2000 then '1 to 2 km'
      else '2 to 5 km'
    end,
    round(extract(epoch from (o.ride_time - me.ride_time)) / 60)::int,
    o.terminal,
    coalesce(o.terminal = me.terminal, false),
    o.ride_time,
    round((
      extensions.st_distance(me.match_point, o.match_point) / 1000
      + abs(extract(epoch from (o.ride_time - me.ride_time))) / 60 / 20
      - case when o.terminal = me.terminal then 0.5 else 0 end
    )::numeric, 2) as score,
    o.boarding_pass_verified_at is not null,
    o.seats,
    o.bags
  from public.trips o
  join public.profiles p on p.id = o.user_id
  where o.status = 'open'
    and o.flight_alert is distinct from 'cancelled'
    and not p.paused
    and o.id <> me.id
    and o.user_id <> me.user_id
    and o.direction = me.direction
    and o.airport_iata = me.airport_iata
    and o.ride_time between me.ride_time - interval '1 hour' and me.ride_time + interval '1 hour'
    and extensions.st_dwithin(me.match_point, o.match_point, 5000)
    -- Same-gender: applies when either rider has it on, and both must have disclosed the same gender.
    and (
      not (me.same_gender_only or o.same_gender_only)
      or (my_gender is not null and my_gender = p.gender and my_gender <> 'undisclosed')
    )
    -- Riders who asked for verified riders only see riders whose boarding pass is verified.
    and (not me.verified_only or o.boarding_pass_verified_at is not null)
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = me.user_id and b.blocked_id = o.user_id)
         or (b.blocker_id = o.user_id and b.blocked_id = me.user_id)
    )
  -- Riders within 2 km first, then those 2 to 5 km away; best match first within each.
  order by extensions.st_distance(me.match_point, o.match_point) >= 2000, score, o.ride_time;
end;
$$;
