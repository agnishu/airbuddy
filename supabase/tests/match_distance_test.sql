-- Riders within 2 km come first, then riders 2 to 5 km away. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/x"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah", "avatar_url": "https://lh3.googleusercontent.com/a/x"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"full_name": "Chetan Iyer", "avatar_url": "https://lh3.googleusercontent.com/a/x"}'),
  ('00000000-0000-0000-0000-00000000000d', '{"full_name": "Dev Nair", "avatar_url": "https://lh3.googleusercontent.com/a/x"}');

-- Asha at 12.978 N. Bela ~3.3 km north (leaving at the same time), Chetan ~1.1 km north
-- (leaving 40 minutes later), Dev ~7.8 km north.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E2', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'b', 'Ulsoor', 'SRID=4326;POINT(77.6400 13.0080)'),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'to_airport', '6E3', '2036-11-01', 'BLR',
   '2036-11-01 09:10+05:30', '2036-11-01 06:40+05:30', 'c', 'Domlur', 'SRID=4326;POINT(77.6400 12.9880)'),
  ('10000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'to_airport', '6E4', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'd', 'Hebbal', 'SRID=4326;POINT(77.6400 13.0480)');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select count(*) from find_matches('10000000-0000-0000-0000-00000000000a')) = 2, 'riders within 5 km match, 7.8 km does not');
select pg_temp.check((select string_agg(first_name || ':' || distance_band, ', ') from find_matches('10000000-0000-0000-0000-00000000000a'))
  = 'Chetan:1 to 2 km, Bela:2 to 5 km', 'the rider within 2 km comes first, even with a worse time');

-- Bela can ask Asha, and Asha was alerted about Bela as a rider a bit further away.
reset request.jwt.claim.sub;
select pg_temp.check((select count(*) from notifications where user_id = '00000000-0000-0000-0000-00000000000a' and body like 'Bela is a bit further away%') = 1,
  'the alert says the new rider is a bit further away');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select request_match('10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a');
select pg_temp.check(true, 'riders 2 to 5 km apart can ask to share');
