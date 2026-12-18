-- Ask again after a request runs out (2026-12-18).
-- A request that nobody answered in time used to block the pair for good: the card said
-- "didn't reply in time" and there was no way to ask again, even with hours left before the ride.
-- Now either rider can ask again while the two trips still match and the earlier ride hasn't
-- started. The old, unanswered request is removed and a fresh one is sent, so the other rider
-- gets a new alert and a new reply-by time. Declined requests stay final.
-- An unanswered request has no chat messages (chat opens only after Accept), so nothing is lost.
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
