-- Flight changes: pending requests, cancelled flights, matching again, and what the app shows.
-- Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;
create function pg_temp.alert(who text, title_like text) returns text language sql as $$
  select string_agg(title || ' | ' || body || ' | ' || url, E'\n') from notifications where user_id = who::uuid and title like '%' || title_like || '%'
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"full_name": "Chitra Iyer"}');

-- Three riders landing at BLR around 19:00 IST, close together.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, flight_source) values
  ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'from_airport', '6E123', '2036-11-01', 'BLR',
   '2036-11-01 19:00+05:30', '2036-11-01 19:45+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', 'lookup'),
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'from_airport', 'AI501', '2036-11-01', 'BLR',
   '2036-11-01 19:10+05:30', '2036-11-01 19:55+05:30', 'b', 'Domlur', 'SRID=4326;POINT(77.6400 12.9880)', 'lookup');

-- Bela asks Asha; the request is still pending.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select request_match('20000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000a') as req \gset
reset request.jwt.claim.sub;
delete from notifications;

-- Asha lands 2 hours late: Bela, who only sent a request, is told it may no longer work.
select apply_flight_check('20000000-0000-0000-0000-00000000000a', 1, 'ok', '2036-11-01 21:00+05:30');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'now lands') =
  'Asha''s flight now lands at 9:00 PM | Their pickup moves to 9:45 PM. That''s over an hour from yours, so this may no longer work. | /trips/20000000-0000-0000-0000-00000000000b',
  'pending requester is told, with a link to her trip');

-- What the app shows Bela: Asha's new times and how far apart they are.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select flight_changes('20000000-0000-0000-0000-00000000000b') as fc \gset
reset request.jwt.claim.sub;
select pg_temp.check((:'fc'::jsonb -> 'partners' -> 0 ->> 'minutes_apart')::int = 110, 'Bela sees Asha is 110 minutes later');
select pg_temp.check((:'fc'::jsonb -> 'partners' -> 0 ->> 'scheduled_time')::timestamptz = '2036-11-01 19:00+05:30', 'and when Asha was due');
select pg_temp.check((:'fc'::jsonb -> 'partners' -> 0 ->> 'status') = 'pending', 'pending requests are included');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((flight_changes('20000000-0000-0000-0000-00000000000a') ->> 'scheduled_time')::timestamptz = '2036-11-01 19:00+05:30', 'Asha sees her own delay');
do $$ begin
  perform flight_changes('20000000-0000-0000-0000-00000000000b');
  raise exception 'FAILED: riders only see their own trips';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: riders only see their own trips';
end $$;
reset request.jwt.claim.sub;

-- Chitra adds a trip near Asha's new time; then Asha's flight is cancelled.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, flight_source) values
  ('20000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'from_airport', 'QP77', '2036-11-01', 'BLR',
   '2036-11-01 21:10+05:30', '2036-11-01 21:55+05:30', 'c', 'Domlur', 'SRID=4326;POINT(77.6410 12.9790)', 'lookup');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check(exists (select 1 from find_matches('20000000-0000-0000-0000-00000000000c') where trip_id = '20000000-0000-0000-0000-00000000000a'), 'Chitra sees Asha');
reset request.jwt.claim.sub;

delete from notifications;
select pg_temp.check(apply_flight_check('20000000-0000-0000-0000-00000000000a', 2, 'cancelled', null) = 'cancelled', 'cancellation applied');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'cancelled') like 'Asha''s flight looks cancelled%/trips/20000000-0000-0000-0000-00000000000b', 'pending requester is told about the cancellation');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check(not exists (select 1 from find_matches('20000000-0000-0000-0000-00000000000c') where trip_id = '20000000-0000-0000-0000-00000000000a'), 'cancelled flight hidden from matches');
reset request.jwt.claim.sub;
select pg_temp.check((select status from trips where id = '20000000-0000-0000-0000-00000000000a') = 'open', 'the trip itself stays open');
select pg_temp.check((select (status, flight_cancelled_status) = ('cancelled', 'pending') from match_requests where id = :'req'), 'Bela''s request is cancelled');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'cancelled') like '%So we''ve cancelled the request.%', 'Bela is told her request was cancelled');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((flight_changes('20000000-0000-0000-0000-00000000000b') -> 'reinstatable' -> 0 ->> 'request_id') = :'req', 'Bela can reinstate it');
reset request.jwt.claim.sub;

-- Back on: shown in matches again, Asha is told.
delete from notifications;
select pg_temp.check(apply_flight_check('20000000-0000-0000-0000-00000000000a', 2, 'ok', '2036-11-01 21:00+05:30') = 'back_on', 'flight back on');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'back on') like 'Flight 6E123 is back on%', 'Asha is told it is back on');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'back on') like 'Asha''s flight is back on | Want to share again?%', 'Bela is told she can share again');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check(exists (select 1 from find_matches('20000000-0000-0000-0000-00000000000c') where trip_id = '20000000-0000-0000-0000-00000000000a'), 'back in matches');
reset request.jwt.claim.sub;

-- Chitra's flight lands an hour earlier, which puts her next to Bela: Bela hears about a new match.
delete from notifications;
select pg_temp.check(apply_flight_check('20000000-0000-0000-0000-00000000000c', 1, 'ok', '2036-11-01 19:15+05:30') = 'moved', 'Chitra moved');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'New ride buddy') like '%Chitra''s flight changed and now fits your time.%', 'Bela hears about Chitra');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'New ride buddy') is null, 'Asha, now far away, does not');

-- Bela reinstates her request after it ran out of time: it comes back with an hour to reply.
update match_requests set expires_at = now() - interval '1 minute' where id = :'req';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check(reinstate_match(:'req') = 'pending', 'request reinstated');
reset request.jwt.claim.sub;
select pg_temp.check((select status = 'pending' and expires_at > now() + interval '50 minutes' from match_requests where id = :'req'), 'with an hour to reply');
