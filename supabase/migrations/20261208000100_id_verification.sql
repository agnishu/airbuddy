-- DigiLocker ID verification. A rider can verify their ID once, through DigiLocker (via Message
-- Central eKYC Now). We keep only WHEN it was verified: never the Aadhaar number, date of birth,
-- address, photo or document. The name and gender on the ID replace the profile's.
-- Match cards and the chat show "ID verified", and "Only verified riders" accepts a verified
-- boarding pass or a verified ID. Safe to run more than once. Run in the Supabase SQL Editor.

alter table public.profiles add column if not exists id_verified_at timestamptz;

-- Only the server sets id_verified_at. Riders already can't update it (column grants);
-- this also stops a rider from setting it when their profile row is first made.
create or replace function public.profiles_guard_id_verified() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.id_verified_at := case when tg_op = 'INSERT' then null else old.id_verified_at end;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard_id_verified on public.profiles;
create trigger profiles_guard_id_verified before insert or update on public.profiles
  for each row execute function public.profiles_guard_id_verified();

-- One row per DigiLocker link we create, for the rider's daily limit and the monthly cap.
-- Holds the provider's reference only, nothing from the ID.
create table if not exists public.id_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  reference_id text,
  status text not null default 'started' check (status in ('started', 'verified', 'failed', 'expired', 'denied')),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists id_checks_user_created on public.id_checks (user_id, created_at desc);
create index if not exists id_checks_created on public.id_checks (created_at);
alter table public.id_checks enable row level security;
-- No policies: only the server (service role) reads and writes it.
revoke all on public.id_checks from anon, authenticated;

-- Saves a verified ID: the name and gender from the ID replace the profile's (Nishant's choice),
-- and the profile is marked ID verified. If the gender changed, requests and shared rides that
-- relied on same-gender matching and no longer fit are cancelled (both riders are alerted by the
-- usual cancel alert), and their trips go back into matching.
-- Server only. Returns {"name_changed", "gender_changed", "cancelled"}.
create or replace function public.apply_id_verification(p_user uuid, p_name text, p_gender text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  old_p public.profiles;
  q public.match_requests;
  cancelled int := 0;
begin
  if p_gender not in ('female', 'male', 'other') then raise exception 'bad gender'; end if;
  if nullif(trim(p_name), '') is null then raise exception 'missing name'; end if;
  select * into old_p from public.profiles where id = p_user for update;
  if not found then raise exception 'profile not found'; end if;

  update public.profiles
  set full_name = trim(p_name), gender = p_gender, id_verified_at = now()
  where id = p_user;

  if old_p.gender is distinct from p_gender then
    for q in
      select r.* from public.match_requests r
      join public.trips a on a.id = r.from_trip_id
      join public.trips b on b.id = r.to_trip_id
      join public.profiles pa on pa.id = r.from_user_id
      join public.profiles pb on pb.id = r.to_user_id
      where p_user in (r.from_user_id, r.to_user_id)
        and (r.status in ('accepted', 'confirmed') or (r.status = 'pending' and r.expires_at > now()))
        and (a.same_gender_only or b.same_gender_only)
        and pa.gender is distinct from pb.gender
      for update of r
    loop
      update public.match_requests set status = 'cancelled' where id = q.id;
      update public.trips set status = 'open' where id in (q.from_trip_id, q.to_trip_id) and status = 'matched';
      cancelled := cancelled + 1;
    end loop;
  end if;

  return jsonb_build_object(
    'name_changed', old_p.full_name is distinct from trim(p_name),
    'gender_changed', old_p.gender is distinct from p_gender,
    'cancelled', cancelled);
end;
$$;
revoke execute on function public.apply_id_verification(uuid, text, text) from public, anon, authenticated;

drop function if exists public.find_matches(uuid);
-- Same as in the manual_flights migration, plus id_verified, and "Only verified riders"
-- (verified_only) now accepts a verified boarding pass OR a verified ID.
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
  bags int,
  flight_checked boolean,
  id_verified boolean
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
    p.id_verified_at is not null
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
    -- Riders who asked for verified riders only see riders with a verified boarding pass or ID.
    and (not me.verified_only or o.boarding_pass_verified_at is not null or p.id_verified_at is not null)
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = me.user_id and b.blocked_id = o.user_id)
         or (b.blocker_id = o.user_id and b.blocked_id = me.user_id)
    )
  -- Riders within 2 km first, then those 2 to 5 km away; best match first within each.
  order by extensions.st_distance(me.match_point, o.match_point) >= 2000, score, o.ride_time;
end;
$$;

drop function if exists public.chat_details(uuid);
-- Same as in the chat_pass_verified migration, plus partner_id_verified.
create function public.chat_details(p_request_id uuid)
returns table (
  status text,
  partner_id uuid,
  partner_first_name text,
  partner_photo_url text,
  partner_area text,
  my_trip_id uuid,
  direction text,
  airport_iata text,
  my_ride_time timestamptz,
  partner_ride_time timestamptz,
  partner_pass_verified boolean,
  partner_id_verified boolean
)
language sql stable security definer set search_path = '' as $$
  select
    r.status,
    p.id,
    split_part(p.full_name, ' ', 1),
    p.photo_url,
    theirs.area,
    mine.id,
    mine.direction,
    mine.airport_iata,
    mine.ride_time,
    theirs.ride_time,
    theirs.boarding_pass_verified_at is not null,
    p.id_verified_at is not null
  from public.match_requests r
  join public.trips mine on mine.id = case when r.from_user_id = auth.uid() then r.from_trip_id else r.to_trip_id end
  join public.trips theirs on theirs.id = case when r.from_user_id = auth.uid() then r.to_trip_id else r.from_trip_id end
  join public.profiles p on p.id = theirs.user_id
  where r.id = p_request_id and auth.uid() in (r.from_user_id, r.to_user_id)
$$;
