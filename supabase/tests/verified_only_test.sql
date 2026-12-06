-- "Only riders with a verified boarding pass" hides unverified riders from that trip's matches.
-- Run with: npm run test:db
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
  ('00000000-0000-0000-0000-00000000000c', '{"full_name": "Chetan Iyer", "avatar_url": "https://lh3.googleusercontent.com/a/x"}');

-- Asha wants verified riders only. Bela's pass is verified, Chetan's isn't. All within 1 km, same time.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, verified_only, boarding_pass_verified_at) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', true, null),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'b', 'Indiranagar', 'SRID=4326;POINT(77.6410 12.9790)', false, now()),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'c', 'Indiranagar', 'SRID=4326;POINT(77.6420 12.9800)', false, null);

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select string_agg(first_name, ',') from find_matches('10000000-0000-0000-0000-00000000000a')) = 'Bela',
  'a verified-only trip sees only riders with a verified pass');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check((select count(*) from find_matches('10000000-0000-0000-0000-00000000000c')) = 2,
  'riders without the setting still see everyone, including the verified-only rider');
