-- Hand-typed flights show as "Flight not checked" on match cards. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"full_name": "Chitra Iyer"}');

insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, flight_source) values
  ('30000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E123', '2036-11-01', 'BLR',
   '2036-11-01 10:00+05:30', '2036-11-01 07:30+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', 'lookup'),
  ('30000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', 'QP1234', '2036-11-01', 'BLR',
   '2036-11-01 10:10+05:30', '2036-11-01 07:40+05:30', 'b', 'Domlur', 'SRID=4326;POINT(77.6400 12.9800)', 'manual'),
  ('30000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'to_airport', 'AI501', '2036-11-01', 'BLR',
   '2036-11-01 10:20+05:30', '2036-11-01 07:50+05:30', 'c', 'Domlur', 'SRID=4326;POINT(77.6410 12.9790)', null);

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select flight_checked from find_matches('30000000-0000-0000-0000-00000000000a') where trip_id = '30000000-0000-0000-0000-00000000000b') = false,
  'a typed-in flight is not checked');
select pg_temp.check((select flight_checked from find_matches('30000000-0000-0000-0000-00000000000a') where trip_id = '30000000-0000-0000-0000-00000000000c') = true,
  'older trips without a source are not flagged');
reset request.jwt.claim.sub;

-- Once the re-check finds the flight, the tag goes.
update trips set flight_source = 'lookup' where id = '30000000-0000-0000-0000-00000000000b';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select flight_checked from find_matches('30000000-0000-0000-0000-00000000000a') where trip_id = '30000000-0000-0000-0000-00000000000b') = true,
  'found flights are checked');
reset request.jwt.claim.sub;
