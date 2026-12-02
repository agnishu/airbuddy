-- Wider matching: riders within 2 km are listed first, then riders 2 to 5 km
-- away ("a bit further"). Safe to run before or after the app update.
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
      when extensions.st_distance(me.location, o.location) < 1000 then 'under 1 km'
      when extensions.st_distance(me.location, o.location) < 2000 then '1 to 2 km'
      else '2 to 5 km'
    end,
    round(extract(epoch from (o.ride_time - me.ride_time)) / 60)::int,
    o.terminal,
    coalesce(o.terminal = me.terminal, false),
    o.ride_time,
    round((
      extensions.st_distance(me.location, o.location) / 1000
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
    and extensions.st_dwithin(me.location, o.location, 5000)
    and public.fits_in_cab(me, o)
    -- Same-gender: applies when either rider has it on, and both must have disclosed the same gender.
    and (
      not (me.same_gender_only or o.same_gender_only)
      or (my_gender is not null and my_gender = p.gender and my_gender <> 'undisclosed')
    )
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = me.user_id and b.blocked_id = o.user_id)
         or (b.blocker_id = o.user_id and b.blocked_id = me.user_id)
    )
  -- Riders within 2 km first, then those 2 to 5 km away; best match first within each.
  order by extensions.st_distance(me.location, o.location) >= 2000, score, o.ride_time;
end;
$$;

create or replace function public.trips_can_share(a public.trips, b public.trips) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  a_gender text := (select gender from public.profiles where id = a.user_id);
  b_gender text := (select gender from public.profiles where id = b.user_id);
begin
  return a.id <> b.id and a.user_id <> b.user_id
    and a.status = 'open' and b.status = 'open'
    and a.direction = b.direction and a.airport_iata = b.airport_iata
    and b.ride_time between a.ride_time - interval '1 hour' and a.ride_time + interval '1 hour'
    and extensions.st_dwithin(a.location, b.location, 5000)
    and public.fits_in_cab(a, b)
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

create or replace function public.notify_new_match() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.trips;
begin
  for o in
    select * from public.trips t
    where t.status = 'open' and t.airport_iata = new.airport_iata and t.direction = new.direction
      and t.ride_time between new.ride_time - interval '1 hour' and new.ride_time + interval '1 hour'
      and extensions.st_dwithin(t.location, new.location, 5000)
  loop
    continue when not public.trips_can_share(o, new);
    continue when exists (
      select 1 from public.notifications
      where user_id = o.user_id and tag = 'match-' || o.id and created_at > now() - interval '30 minutes'
    );
    perform public.notify(o.user_id, 'New ride buddy for your trip at ' || o.airport_iata,
      public.first_name(new.user_id) || case when extensions.st_distance(o.location, new.location) < 2000
        then ' is nearby and travelling around the same time.'
        else ' is a bit further away (2 to 5 km) and travelling around the same time.' end, '/trips/' || o.id, 'match-' || o.id);
  end loop;
  return null;
end;
$$;
