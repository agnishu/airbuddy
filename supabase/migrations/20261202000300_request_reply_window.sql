-- Fix: match requests (and so the chat) showed "didn't reply in time" straight away
-- when either ride was less than an hour away.
-- The reply deadline was least(now + 2h, earliest ride - 1h). For a ride leaving
-- within the hour, or an arrival that has already landed, that deadline was
-- already in the past at the moment the request was sent.
-- New rule: the other rider has 2 hours to reply, cut back to 1 hour before the
-- earlier ride, but never less than 20 minutes from when the request is sent.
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

  if not exists (select 1 from public.find_matches(p_from_trip_id) m where m.trip_id = p_to_trip_id) then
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
