-- Flight day re-check: moving pickups and alerting riders. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;
create function pg_temp.alert(who text, title_like text) returns text language sql as $$
  select string_agg(title || ' | ' || body, E'\n') from notifications where user_id = who::uuid and title like '%' || title_like || '%'
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/asha"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah", "avatar_url": "https://lh3.googleusercontent.com/a/bela"}');

-- Two riders landing at BLR around 19:00 IST, chatting about a shared ride.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, flight_source) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'from_airport', '6E123', '2036-11-01', 'BLR',
   '2036-11-01 19:00+05:30', '2036-11-01 19:45+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', 'lookup'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'from_airport', 'AI501', '2036-11-01', 'BLR',
   '2036-11-01 19:10+05:30', '2036-11-01 19:55+05:30', 'b', 'Domlur', 'SRID=4326;POINT(77.6400 12.9880)', 'lookup');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b') as req \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select respond_to_request(:'req', true);
reset request.jwt.claim.sub;
delete from notifications;

-- A 10-minute change is ignored, but the check is recorded.
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-00000000000a', 1, 'ok', '2036-11-01 19:10+05:30') = 'none', 'small change ignored');
select pg_temp.check((select flight_checks from trips where id = '10000000-0000-0000-0000-00000000000a') = 1, 'check recorded');
select pg_temp.check(not exists (select 1 from notifications), 'no alert for a small change');

-- Landing 40 minutes late: pickup moves, both riders hear about it.
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-00000000000a', 2, 'ok', '2036-11-01 19:40+05:30') = 'moved', 'late landing moves the trip');
select pg_temp.check((select ride_time from trips where id = '10000000-0000-0000-0000-00000000000a') = '2036-11-01 20:25+05:30', 'pickup is 45 minutes after landing');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'now lands') = 'Flight 6E123 now lands at 7:40 PM | Your pickup time moved to 8:25 PM.', 'Asha is told her new pickup');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'now lands') = 'Asha''s flight now lands at 7:40 PM | Their pickup moves to 8:25 PM.', 'Bela is told Asha''s new pickup');

-- Landing 2 hours late: Bela is asked to agree a new time.
delete from notifications;
select apply_flight_check('10000000-0000-0000-0000-00000000000a', 2, 'ok', '2036-11-01 21:00+05:30');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'now lands') like '%over an hour from yours%', 'big gap asks the buddy to agree a new time');

-- Cancelled: alerted once.
delete from notifications;
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-00000000000b', 1, 'cancelled', null) = 'cancelled', 'cancellation applied');
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-00000000000b', 2, 'cancelled', null) = 'none', 'cancellation alerted once');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'cancelled') like 'Flight AI501 looks cancelled%', 'Bela is told her flight looks cancelled');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'cancelled') like 'Bela''s flight looks cancelled%', 'Asha is told Bela''s flight looks cancelled');

-- To the airport: times never move; a delay of an hour or more is announced once.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, flight_source) values
  ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', 'to_airport', 'UK811', '2036-11-02', 'BLR',
   '2036-11-02 08:30+05:30', '2036-11-02 06:00+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', 'lookup');
delete from notifications;
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-0000000000c1', 1, 'ok', '2036-11-02 09:00+05:30') = 'none', '30-minute departure delay not announced');
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-0000000000c1', 1, 'ok', '2036-11-02 10:00+05:30') = 'delayed', '90-minute delay announced');
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-0000000000c1', 1, 'ok', '2036-11-02 10:30+05:30') = 'none', 'delay announced once');
select pg_temp.check((select ride_time from trips where id = '10000000-0000-0000-0000-0000000000c1') = '2036-11-02 06:00+05:30', 'leave-by stays');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'delayed') = 'Flight UK811 is delayed, now 10:00 AM | Your leave-by time hasn''t changed. Change it with your buddy in the chat if you need to.', 'Asha is told about the delay');

-- Cancelled trips are left alone.
update trips set status = 'cancelled' where id = '10000000-0000-0000-0000-0000000000c1';
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-0000000000c1', 1, 'cancelled', null) = 'none', 'cancelled trips are not alerted');

-- Riders can't run re-checks themselves.
set role authenticated;
do $$ begin
  perform apply_flight_check('10000000-0000-0000-0000-00000000000a', 2, 'cancelled', null);
  raise exception 'FAILED: riders cannot apply flight checks';
exception when insufficient_privilege then raise notice 'ok: riders cannot apply flight checks';
end $$;
reset role;
