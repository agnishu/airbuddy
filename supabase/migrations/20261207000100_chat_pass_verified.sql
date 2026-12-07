-- The chat shows whether the other rider's boarding pass is verified for this trip, like the
-- match cards do. chat_details gains partner_pass_verified (a yes/no, never the pass itself).
-- Adding a column changes the return type, so the function is dropped and made again.
-- Safe to run more than once.
drop function if exists public.chat_details(uuid);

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
  partner_pass_verified boolean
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
    theirs.boarding_pass_verified_at is not null
  from public.match_requests r
  join public.trips mine on mine.id = case when r.from_user_id = auth.uid() then r.from_trip_id else r.to_trip_id end
  join public.trips theirs on theirs.id = case when r.from_user_id = auth.uid() then r.to_trip_id else r.from_trip_id end
  join public.profiles p on p.id = theirs.user_id
  where r.id = p_request_id and auth.uid() in (r.from_user_id, r.to_user_id)
$$;
