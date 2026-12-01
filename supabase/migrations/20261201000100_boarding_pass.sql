-- Boarding pass verification, and names locked once the profile is set up.

-- When the rider's boarding pass for this trip was checked (name, flight, date and airport matched).
-- Set only by the server after checking the barcode; riders can't write it (trips grant update on status only).
alter table public.trips add column if not exists boarding_pass_verified_at timestamptz;

-- The name is checked against boarding passes, so riders can't change it after setting up their profile.
-- Support can still correct it from the SQL Editor.
create or replace function public.profiles_lock_name() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.terms_accepted_at is not null and nullif(trim(old.full_name), '') is not null
     and new.full_name is distinct from old.full_name and current_user in ('authenticated', 'anon') then
    raise exception 'Your name can''t be changed once your profile is set up. Contact us if it''s wrong.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_lock_name on public.profiles;
create trigger profiles_lock_name before update of full_name on public.profiles
  for each row execute function public.profiles_lock_name();

-- Matches now say whether the other rider's boarding pass is verified.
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
  boarding_pass_verified boolean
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
      else '1 to 2 km'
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
    o.boarding_pass_verified_at is not null
  from public.trips o
  join public.profiles p on p.id = o.user_id
  where o.status = 'open'
    and not p.paused
    and o.id <> me.id
    and o.user_id <> me.user_id
    and o.direction = me.direction
    and o.airport_iata = me.airport_iata
    and o.ride_time between me.ride_time - interval '1 hour' and me.ride_time + interval '1 hour'
    and extensions.st_dwithin(me.location, o.location, 2000)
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
  order by score, o.ride_time;
end;
$$;
