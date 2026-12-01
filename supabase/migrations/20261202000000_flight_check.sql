-- Flight day re-check: the server looks a flight up again before the ride and
-- tells riders (and their ride buddies) about delays and cancellations.
--
--   Trips from the airport: checked ~3 hours and ~45 minutes before landing.
--     If landing moves 20+ minutes, the pickup time moves with it.
--   Trips to the airport: checked once ~6 hours before leave-by. Times never
--     move; a delay of an hour or more is only announced.
--
-- Only trips whose flight was looked up (not typed in by hand) are re-checked.

alter table public.trips
  -- 'lookup' when the flight came from the flight service, 'manual' when typed in.
  add column if not exists flight_source text check (flight_source in ('lookup', 'manual')),
  -- How many of the scheduled re-checks have run (see flightRecheck.ts).
  add column if not exists flight_checks int not null default 0,
  add column if not exists flight_checked_at timestamptz,
  -- Last alert sent about this flight ('delayed', 'cancelled'), so it is sent once.
  add column if not exists flight_alert text;

create index if not exists trips_flight_check_idx on public.trips (ride_time)
  where flight_source = 'lookup' and status in ('open', 'matched');

-- Short local time for alerts, e.g. "7:40 PM". Riders are in India for now.
create or replace function public.alert_time(p_at timestamptz) returns text
language sql immutable set search_path = '' as $$
  select ltrim(to_char(p_at at time zone 'Asia/Kolkata', 'HH12:MI AM'), '0')
$$;

-- Applies one re-check result to a trip. p_status: 'ok' (p_flight_time is the latest
-- departure or landing time), 'cancelled', or 'unknown' (flight not found).
create or replace function public.apply_flight_check(
  p_trip uuid, p_stage int, p_status text, p_flight_time timestamptz
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  t public.trips;
  who text;
  shift interval;
  new_ride timestamptz;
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
      update public.trips set flight_alert = 'cancelled' where id = p_trip;
      perform public.notify(t.user_id, 'Flight ' || t.flight_number || ' looks cancelled',
        'If you''re not flying, cancel this trip so your ride buddy can find someone else.',
        '/trips/' || t.id, 'trip-' || t.id);
      for r in select * from public.trip_buddies(t.id) loop
        perform public.notify(r.user_id, who || '''s flight looks cancelled',
          'They may not need the shared ride. Check with them in the chat.', '/chat/' || r.request_id, 'chat-' || r.request_id);
      end loop;
      result := 'cancelled';
    end if;
    return result;
  end if;

  if p_status <> 'ok' or p_flight_time is null then return result; end if;
  shift := p_flight_time - t.flight_time;

  if t.direction = 'from_airport' then
    if abs(extract(epoch from shift)) < 20 * 60 then return result; end if;
    -- Same as kerbsideTime() in rideTime.ts: 45 minutes domestic, 75 international.
    new_ride := p_flight_time + case when t.is_international then interval '75 minutes' else interval '45 minutes' end;
    update public.trips set flight_time = p_flight_time, ride_time = new_ride where id = p_trip;
    perform public.notify(t.user_id,
      'Flight ' || t.flight_number || ' now lands at ' || public.alert_time(p_flight_time),
      'Your pickup time moved to ' || public.alert_time(new_ride) || '.', '/trips/' || t.id, 'trip-' || t.id);
    for r in select * from public.trip_buddies(t.id) loop
      perform public.notify(r.user_id,
        who || '''s flight now lands at ' || public.alert_time(p_flight_time),
        'Their pickup moves to ' || public.alert_time(new_ride) || '.' ||
        case when abs(extract(epoch from new_ride - r.ride_time)) > 3600
          then ' That''s over an hour from yours, so agree a new time in the chat or cancel.'
          else '' end,
        '/chat/' || r.request_id, 'chat-' || r.request_id);
    end loop;
    return 'moved';
  end if;

  -- To the airport: announce a delay of an hour or more once. Times stay as planned.
  if shift >= interval '1 hour' and t.flight_alert is distinct from 'delayed' then
    update public.trips set flight_alert = 'delayed' where id = p_trip;
    perform public.notify(t.user_id,
      'Flight ' || t.flight_number || ' is delayed, now ' || public.alert_time(p_flight_time),
      'Your leave-by time hasn''t changed. Change it with your buddy in the chat if you need to.',
      '/trips/' || t.id, 'trip-' || t.id);
    for r in select * from public.trip_buddies(t.id) loop
      perform public.notify(r.user_id,
        who || '''s flight is delayed, now ' || public.alert_time(p_flight_time),
        'Your shared ride time hasn''t changed. Check with them in the chat.',
        '/chat/' || r.request_id, 'chat-' || r.request_id);
    end loop;
    result := 'delayed';
  end if;
  return result;
end;
$$;

-- Riders this trip is chatting with or confirmed with, and their own ride times.
create or replace function public.trip_buddies(p_trip uuid)
returns table (user_id uuid, request_id uuid, ride_time timestamptz)
language sql stable security definer set search_path = '' as $$
  select case when r.from_trip_id = p_trip then r.to_user_id else r.from_user_id end,
         r.id,
         o.ride_time
  from public.match_requests r
  join public.trips o on o.id = case when r.from_trip_id = p_trip then r.to_trip_id else r.from_trip_id end
  where p_trip in (r.from_trip_id, r.to_trip_id) and r.status in ('accepted', 'confirmed')
$$;

revoke execute on function public.alert_time(timestamptz) from public, anon, authenticated;
revoke execute on function public.trip_buddies(uuid) from public, anon, authenticated;
revoke execute on function public.apply_flight_check(uuid, int, text, timestamptz) from public, anon, authenticated;
