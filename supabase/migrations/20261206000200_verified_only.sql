-- Riders can choose, per trip, to see only riders whose boarding pass is verified: a stronger
-- check than self-declared gender, since the pass name must match the rider's profile.
-- Safe to run before or after the app update. Run once in the Supabase SQL Editor.

alter table public.trips add column if not exists verified_only boolean not null default false;

drop function if exists public.find_matches(uuid);
-- Open trips that can share a cab with p_trip_id, best first.
-- Only callable by the trip's owner; never returns exact addresses.
create function public.find_matches(p_trip_id uuid)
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
