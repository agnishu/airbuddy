-- Ride safety reminders.
--  1. Riders tick a short safety note once, before they first ask to share or accept a
--     request. profiles.safety_ack_at records when, set only through acknowledge_safety().
--  2. About 30 minutes before pickup on a confirmed ride, both riders get a reminder
--     notification. queue_safety_reminders() queues them; the app's
--     /api/cron/safety-reminders route calls it every 5 minutes and sends them.

alter table public.profiles add column if not exists safety_ack_at timestamptz;

create or replace function public.acknowledge_safety() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set safety_ack_at = now()
  where id = auth.uid() and safety_ack_at is null;
end;
$$;

revoke execute on function public.acknowledge_safety() from public, anon;
grant execute on function public.acknowledge_safety() to authenticated;

alter table public.match_requests add column if not exists safety_reminded_at timestamptz;

-- When the riders meet: the time in the ride plan they both accepted, otherwise the
-- earlier of their two ride times.
create or replace function public.ride_pickup_time(r public.match_requests) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (m.plan ->> 'time')::timestamptz from public.messages m
     where m.request_id = r.id and m.kind = 'plan' and m.plan_status = 'accepted'
     order by m.created_at desc limit 1),
    (select min(t.ride_time) from public.trips t where t.id in (r.from_trip_id, r.to_trip_id))
  )
$$;
revoke execute on function public.ride_pickup_time(public.match_requests) from public, anon, authenticated;

-- Queues one reminder for each rider on confirmed rides whose pickup is in the next
-- 30 minutes. Each ride is reminded once. Returns how many rides were reminded.
create or replace function public.queue_safety_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r public.match_requests;
  n int := 0;
begin
  for r in
    select * from public.match_requests mr
    where mr.status = 'confirmed' and mr.safety_reminded_at is null
      and public.ride_pickup_time(mr) > now()
      and public.ride_pickup_time(mr) <= now() + interval '30 minutes'
    for update skip locked
  loop
    perform public.notify(
      r.from_user_id,
      'Your ride with ' || public.first_name(r.to_user_id) || ' is soon',
      'When you meet, check ' || public.first_name(r.to_user_id) || ' looks like their photo. Share your live location with family. You can still say no.',
      '/chat/' || r.id || '?safety=1',
      'safety-' || r.id);
    perform public.notify(
      r.to_user_id,
      'Your ride with ' || public.first_name(r.from_user_id) || ' is soon',
      'When you meet, check ' || public.first_name(r.from_user_id) || ' looks like their photo. Share your live location with family. You can still say no.',
      '/chat/' || r.id || '?safety=1',
      'safety-' || r.id);
    update public.match_requests set safety_reminded_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.queue_safety_reminders() from public, anon, authenticated;
