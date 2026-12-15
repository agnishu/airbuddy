-- Rides outside your own filters (2026-12-15).
-- A rider with "same gender only" or "verified riders only" also sees, at the end of their matches,
-- riders those filters hide, marked as outside their filters. Only the searching rider's own filters
-- are relaxed: the other rider's "same gender only" still holds, so a woman who asked for women only
-- never shows up in a man's list. Asking someone outside your filters is your choice, so it is allowed.
-- When a rider asks you despite their own same-gender setting, you see who they are on the request.

create or replace function public.find_other_rides(p_trip_id uuid)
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
  -- Why the ride is outside your filters; both false for a rider who asked you outside their own.
  not_same_gender boolean,
  not_verified boolean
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
    o.bags,
    o.flight_source is distinct from 'manual',
    p.id_verified_at is not null,
    me.same_gender_only and (my_gender is null or my_gender is distinct from p.gender),
    me.verified_only and o.boarding_pass_verified_at is null and p.id_verified_at is null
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
    -- Their same-gender setting still holds, unless they chose to ask you anyway.
    and (
      not o.same_gender_only
      or (my_gender is not null and my_gender = p.gender)
      or exists (
        select 1 from public.match_requests r
        where r.from_trip_id = o.id and r.to_trip_id = me.id and r.status in ('pending', 'accepted', 'confirmed')
      )
    )
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = me.user_id and b.blocked_id = o.user_id)
         or (b.blocker_id = o.user_id and b.blocked_id = me.user_id)
    )
    -- Only what your normal matches don't already show.
    and not exists (select 1 from public.find_matches(p_trip_id) m where m.trip_id = o.id)
  order by extensions.st_distance(me.match_point, o.match_point) >= 2000, score, o.ride_time;
end;
$$;

-- Requests may go to your matches or to a ride outside your own filters (the app asks you first).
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
     and not exists (select 1 from public.find_other_rides(p_from_trip_id) m where m.trip_id = p_to_trip_id) then
    raise exception 'not a match';
  end if;
  select * into other from public.trips where id = p_to_trip_id;

  select count(*) into open_count from public.match_requests
  where from_trip_id = me.id and status = 'pending' and expires_at > now();
  if open_count >= 3 then raise exception 'at most 3 open requests per trip'; end if;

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
