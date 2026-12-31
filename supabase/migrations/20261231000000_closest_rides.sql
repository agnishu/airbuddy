-- Closest riders when nobody matches, and rider counts for the home page (2026-12-31).
--
-- 1. find_closest_rides: with few riders, matching (within 5 km and 1 hour) often finds nobody.
--    Riders now also see the nearest riders going to or from the same airport, up to 20 km away and
--    3 hours apart, and can "Ask anyway". The safety rules of normal matching all still hold, both ways:
--    same-gender only (either rider's), verified only (either rider's), blocks and paused accounts.
--    Riders already in find_matches or find_other_rides are left out, so nobody shows twice.
--    At most 3 are listed, plus anyone you already have a live request with, so the rider who
--    receives an "Ask anyway" request sees who is asking.
-- 2. request_match also accepts these rides.
-- 3. rider_counts_by_airport: how many riders are looking for a ride buddy, per airport and
--    direction. Only counts, nothing about who they are; signed-out visitors may read it.

create or replace function public.find_closest_rides(p_trip_id uuid)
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
  bags int,
  flight_checked boolean,
  id_verified boolean,
  -- Whole kilometres between the two (rounded) pickup points, at least 1.
  km int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.trips;
  my_gender text;
  i_am_verified boolean;
begin
  select * into me from public.trips t where t.id = p_trip_id and t.user_id = auth.uid();
  if not found then
    raise exception 'trip not found';
  end if;

  select p.gender, (p.id_verified_at is not null or me.boarding_pass_verified_at is not null)
    into my_gender, i_am_verified
  from public.profiles p where p.id = me.user_id;

  return query
  select ranked.id, ranked.first_name, ranked.photo_url, ranked.area, 'about ' || ranked.km || ' km', ranked.minutes_apart,
         ranked.terminal, ranked.same_terminal, ranked.ride_time, ranked.score, ranked.boarding_pass_verified, ranked.seats,
         ranked.bags, ranked.flight_checked, ranked.id_verified, ranked.km
  from (
  select c.*, row_number() over (order by c.score, c.ride_time) as rn
  from (
    select
      o.id,
      split_part(p.full_name, ' ', 1) as first_name,
      p.photo_url,
      o.area,
      greatest(1, round(extensions.st_distance(me.match_point, o.match_point) / 1000))::int as km,
      round(extract(epoch from (o.ride_time - me.ride_time)) / 60)::int as minutes_apart,
      o.terminal,
      coalesce(o.terminal = me.terminal, false) as same_terminal,
      o.ride_time,
      round((
        extensions.st_distance(me.match_point, o.match_point) / 1000
        + abs(extract(epoch from (o.ride_time - me.ride_time))) / 60 / 20
        - case when o.terminal = me.terminal then 0.5 else 0 end
      )::numeric, 2) as score,
      o.boarding_pass_verified_at is not null as boarding_pass_verified,
      o.seats,
      o.bags,
      o.flight_source is distinct from 'manual' as flight_checked,
      p.id_verified_at is not null as id_verified,
      exists (
        select 1 from public.match_requests r
        where ((r.from_trip_id = me.id and r.to_trip_id = o.id) or (r.from_trip_id = o.id and r.to_trip_id = me.id))
          and r.status in ('pending', 'accepted', 'confirmed')
      ) as live
    from public.trips o
    join public.profiles p on p.id = o.user_id
    where o.status = 'open'
      and o.flight_alert is distinct from 'cancelled'
      and not p.paused
      and o.id <> me.id
      and o.user_id <> me.user_id
      and o.direction = me.direction
      and o.airport_iata = me.airport_iata
      and o.ride_time between me.ride_time - interval '3 hours' and me.ride_time + interval '3 hours'
      and extensions.st_dwithin(me.match_point, o.match_point, 20000)
      -- Same-gender: applies when either rider has it on, and both must have the same gender.
      and (
        not (me.same_gender_only or o.same_gender_only)
        or (my_gender is not null and my_gender = p.gender and my_gender <> 'undisclosed')
      )
      -- Verified only, either way round.
      and (not me.verified_only or o.boarding_pass_verified_at is not null or p.id_verified_at is not null)
      and (not o.verified_only or i_am_verified)
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = me.user_id and b.blocked_id = o.user_id)
           or (b.blocker_id = o.user_id and b.blocked_id = me.user_id)
      )
      and not exists (select 1 from public.find_matches(p_trip_id) m where m.trip_id = o.id)
      and not exists (select 1 from public.find_other_rides(p_trip_id) m where m.trip_id = o.id)
  ) c
  ) ranked
  -- The three closest (distance and time together), plus anyone you already have a live request with.
  where ranked.live or ranked.rn <= 3
  order by ranked.score, ranked.ride_time;
end;
$$;

-- Requests may go to your matches, a ride outside your own filters, or one of the closest riders.
create or replace function public.request_match(p_from_trip_id uuid, p_to_trip_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.trips;
  other public.trips;
  open_count int;
  new_id uuid;
begin
  select * into me from public.trips where id = p_from_trip_id and user_id = auth.uid() and status = 'open';
  if not found then raise exception 'trip not found'; end if;
  if (select paused from public.profiles where id = me.user_id) then
    raise exception 'your account is paused while we review a report';
  end if;
  perform public.require_photo();

  if not exists (select 1 from public.find_matches(p_from_trip_id) m where m.trip_id = p_to_trip_id)
     and not exists (select 1 from public.find_other_rides(p_from_trip_id) m where m.trip_id = p_to_trip_id)
     and not exists (select 1 from public.find_closest_rides(p_from_trip_id) m where m.trip_id = p_to_trip_id) then
    raise exception 'not a match';
  end if;
  select * into other from public.trips where id = p_to_trip_id;

  if least(me.ride_time, other.ride_time) <= now() then
    raise exception 'ride time has passed';
  end if;

  select count(*) into open_count from public.match_requests
  where from_trip_id = me.id and status = 'pending' and expires_at > now();
  if open_count >= 3 then raise exception 'at most 3 open requests per trip'; end if;

  -- Requests between these two trips (either way) that ran out unanswered make way for this one.
  delete from public.match_requests r
  where ((r.from_trip_id = me.id and r.to_trip_id = other.id) or (r.from_trip_id = other.id and r.to_trip_id = me.id))
    and (r.status = 'expired' or (r.status = 'pending' and r.expires_at <= now()));

  insert into public.match_requests (from_trip_id, to_trip_id, from_user_id, to_user_id, expires_at)
  values (
    me.id, other.id, me.user_id, other.user_id,
    least(now() + interval '2 hours',
          greatest(least(me.ride_time, other.ride_time) - interval '1 hour', now() + interval '20 minutes'))
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- Riders looking for a ride buddy right now, per airport and direction (busiest first). Counts only.
create or replace function public.rider_counts_by_airport()
returns table (airport_iata text, direction text, riders int)
language sql stable security definer set search_path = '' as $$
  select t.airport_iata, t.direction, count(distinct t.user_id)::int
  from public.trips t
  join public.profiles p on p.id = t.user_id
  where t.status = 'open'
    and t.ride_time > now()
    and t.flight_alert is distinct from 'cancelled'
    and not p.paused
  group by t.airport_iata, t.direction
  order by 3 desc, 1, 2
  limit 40;
$$;

revoke all on function public.rider_counts_by_airport() from public;
grant execute on function public.rider_counts_by_airport() to anon, authenticated;
