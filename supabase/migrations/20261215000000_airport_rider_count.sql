-- How many people are looking for a ride buddy at an airport, in one direction.
-- Only the airport and direction count: not the rider's address or time. Returns just a number,
-- so riders learn nothing about who the others are.
create or replace function public.airport_rider_count(p_airport text, p_direction text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(distinct t.user_id)::int
  from public.trips t
  join public.profiles p on p.id = t.user_id
  where t.status = 'open'
    and t.airport_iata = upper(p_airport)
    and t.direction = p_direction
    and t.ride_time > now()
    and t.flight_alert is distinct from 'cancelled'
    and not p.paused
    and t.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
$$;

revoke all on function public.airport_rider_count(text, text) from public, anon;
grant execute on function public.airport_rider_count(text, text) to authenticated;
