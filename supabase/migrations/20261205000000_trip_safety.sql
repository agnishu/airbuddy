-- Trip safety: stop riders writing server-only trip fields, cap how many trips one account can
-- add, and match on a rounded location so distances can't be used to pinpoint a home.
-- Safe to run before or after the app update. Run once in the Supabase SQL Editor.

-- 1. Trips added by riders (directly or through the app) can't carry server-only fields such as
--    the boarding-pass badge, and one account can't flood the map with trips.
-- Not security definer: it must see who is really inserting (current_user), and riders can
-- only count their own trips anyway.
create or replace function public.trips_guard_insert() returns trigger
language plpgsql set search_path = '' as $$
declare
  open_count int;
  day_count int;
begin
  -- The server's own jobs (service role) and the SQL Editor are not limited.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  new.status := 'open';
  new.boarding_pass_verified_at := null;
  new.flight_checks := 0;
  new.flight_checked_at := null;
  new.flight_alert := null;
  new.created_at := now();

  if new.ride_time > now() + interval '90 days' then
    raise exception 'Trips can be added up to 90 days ahead.' using errcode = 'check_violation';
  end if;

  -- One account at a time, so two requests at once can't both slip under the cap.
  perform pg_advisory_xact_lock(hashtextextended('trips:' || new.user_id::text, 0));

  select count(*) into open_count from public.trips
  where user_id = new.user_id and status = 'open' and ride_time > now();
  if open_count >= 4 then
    raise exception 'You can have up to 4 upcoming trips at a time. Cancel one you no longer need first.' using errcode = 'check_violation';
  end if;

  select count(*) into day_count from public.trips
  where user_id = new.user_id and created_at > now() - interval '24 hours';
  if day_count >= 8 then
    raise exception 'You''ve added a lot of trips today. Try again tomorrow.' using errcode = 'check_violation';
  end if;

  return new;
end;
$$;
revoke execute on function public.trips_guard_insert() from public, anon, authenticated;

drop trigger if exists trips_guard_insert on public.trips;
create trigger trips_guard_insert before insert on public.trips
  for each row execute function public.trips_guard_insert();

-- 2. Matching uses each trip's location rounded to a grid of about 550 m, so the distance
--    shown to other riders (and whether two riders match at all) can't be used to work out
--    where someone lives, however many trips a person adds. Exact addresses stay private.
alter table public.trips add column if not exists match_point extensions.geography(point, 4326)
  generated always as (extensions.st_snaptogrid(location::extensions.geometry, 0.005)::extensions.geography) stored;
create index if not exists trips_match_point_idx on public.trips using gist (match_point);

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
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = me.user_id and b.blocked_id = o.user_id)
         or (b.blocker_id = o.user_id and b.blocked_id = me.user_id)
    )
  -- Riders within 2 km first, then those 2 to 5 km away; best match first within each.
  order by extensions.st_distance(me.match_point, o.match_point) >= 2000, score, o.ride_time;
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

create or replace function public.notify_new_match() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.trips;
begin
  for o in
    select * from public.trips t
    where t.status = 'open' and t.airport_iata = new.airport_iata and t.direction = new.direction
      and t.ride_time between new.ride_time - interval '1 hour' and new.ride_time + interval '1 hour'
      and extensions.st_dwithin(t.match_point, new.match_point, 5000)
  loop
    continue when not public.trips_can_share(o, new);
    continue when exists (
      select 1 from public.notifications
      where user_id = o.user_id and tag = 'match-' || o.id and created_at > now() - interval '30 minutes'
    );
    perform public.notify(o.user_id, 'New ride buddy for your trip at ' || o.airport_iata,
      public.first_name(new.user_id) || case when extensions.st_distance(o.match_point, new.match_point) < 2000
        then ' is nearby and travelling around the same time.'
        else ' is a bit further away (2 to 5 km) and travelling around the same time.' end, '/trips/' || o.id, 'match-' || o.id);
  end loop;
  return null;
end;
$$;

-- 3. Daily caps on address search (Google Places and Geocoding are billed per call), so one
--    scripted account can't run up the Google bill. One row per rider, day and kind.
create table if not exists public.api_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default current_date,
  kind text not null,
  count int not null default 0,
  primary key (user_id, day, kind)
);
alter table public.api_usage enable row level security;
-- No policies: only the server (service role) reads and writes it.
revoke all on public.api_usage from anon, authenticated;

-- Counts one call and says whether it is within the rider's daily limit.
create or replace function public.use_api_quota(p_user uuid, p_kind text, p_limit int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  used int;
begin
  insert into public.api_usage as u (user_id, day, kind, count)
  values (p_user, current_date, p_kind, 1)
  on conflict (user_id, day, kind) do update set count = u.count + 1
  returning u.count into used;
  return used <= p_limit;
end;
$$;
revoke execute on function public.use_api_quota(uuid, text, int) from public, anon, authenticated;

-- The nightly cleanup also drops usage counts after 7 days.
create or replace function public.purge_old_trips() returns int
language plpgsql security definer set search_path = '' as $$
declare
  deleted int;
begin
  delete from public.trips t
  where t.ride_time < now() - interval '7 days'
    and not exists (
      select 1
      from public.reports r
      left join public.match_requests m on r.trip_id in (m.from_trip_id, m.to_trip_id)
      where r.trip_id = t.id or t.id in (m.from_trip_id, m.to_trip_id)
    );
  get diagnostics deleted = row_count;

  delete from public.flight_cache where flight_date < current_date - 7;
  delete from public.phone_verifications where created_at < now() - interval '7 days';
  delete from public.flight_lookups where created_at < now() - interval '40 days';
  delete from public.notifications where created_at < now() - interval '7 days';
  delete from public.app_errors where created_at < now() - interval '30 days';
  delete from public.daily_stats where day < current_date - 730;
  delete from public.api_usage where day < current_date - 7;
  return deleted;
end;
$$;

revoke execute on function public.purge_old_trips() from public, anon, authenticated;
