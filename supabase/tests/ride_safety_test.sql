-- Ride safety: the one-time safety note and the reminder before pickup. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/asha"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"name": "Bela Shah", "picture": "https://lh3.googleusercontent.com/a/bela"}');
update profiles set gender = 'female';

-- Safety note: recorded once, only for the rider themselves.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select acknowledge_safety();
select safety_ack_at as first_ack from profiles where id = '00000000-0000-0000-0000-00000000000a' \gset
select pg_temp.check(:'first_ack' <> '', 'safety note recorded');
select pg_temp.check((select safety_ack_at from profiles where id = '00000000-0000-0000-0000-00000000000b') is null, 'other rider untouched');
select acknowledge_safety();
select pg_temp.check((select safety_ack_at from profiles where id = '00000000-0000-0000-0000-00000000000a') = :'first_ack', 'first tick time kept');

begin;

-- Pickup in 50 minutes: too early for the reminder.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E123', current_date, 'BLR',
   now() + interval '4 hours', now() + interval '50 minutes', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', 'AI501', current_date, 'BLR',
   now() + interval '4 hours', now() + interval '60 minutes', 'b', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9800)');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b') as req \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select respond_to_request(:'req', true);
reset request.jwt.claim.sub;

update match_requests set status = 'confirmed' where id = :'req';
select pg_temp.check(queue_safety_reminders() = 0, 'pickup in 50 minutes: too early to remind');

-- The accepted plan moves pickup to 20 minutes from now: both riders are reminded, once.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into messages (request_id, sender_id, kind, plan, plan_status)
values (:'req', '00000000-0000-0000-0000-00000000000a', 'plan',
  jsonb_build_object('pickup', 'Gate 2', 'time', to_char((now() + interval '20 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'booker', 'proposer', 'split', '50/50'),
  'accepted');
reset request.jwt.claim.sub;
delete from notifications;
select pg_temp.check(queue_safety_reminders() = 1, 'pickup in 20 minutes: ride reminded');
select pg_temp.check((select count(*) from notifications where tag = 'safety-' || :'req') = 2, 'both riders get a reminder');
select pg_temp.check((select body from notifications where user_id = '00000000-0000-0000-0000-00000000000a') like 'When you meet, check Bela%', 'reminder names the other rider');
select pg_temp.check((select url from notifications limit 1) = '/chat/' || :'req' || '?safety=1', 'reminder opens the safety sheet');
select pg_temp.check(queue_safety_reminders() = 0, 'not reminded twice');

-- A cancelled ride, or one whose pickup has passed, is not reminded.
update match_requests set safety_reminded_at = null where id = :'req';
update match_requests set status = 'cancelled' where id = :'req';
select pg_temp.check(queue_safety_reminders() = 0, 'cancelled ride not reminded');
update match_requests set status = 'confirmed' where id = :'req';
update messages set plan = jsonb_set(plan, '{time}', to_jsonb(to_char((now() - interval '5 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) where request_id = :'req';
select pg_temp.check(queue_safety_reminders() = 0, 'pickup already passed: not reminded');

rollback;

-- Riders can't call the reminder queue themselves.
set role authenticated;
do $$ begin
  perform public.queue_safety_reminders();
  raise exception 'FAILED: riders could queue reminders';
exception when insufficient_privilege then raise notice 'ok: riders cannot queue reminders';
end $$;
reset role;
