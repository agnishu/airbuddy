-- Riders-at-airport count on the add-trip form. Run with: npm run test:db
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
  ('00000000-0000-0000-0000-00000000000c', '{"full_name": "Chitra Iyer"}'),
  ('00000000-0000-0000-0000-00000000000d', '{"full_name": "Dev Rao"}');

insert into trips (user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, status) values
  -- Bela: two open trips to BLR, far apart and at different times: counts once.
  ('00000000-0000-0000-0000-00000000000b', 'to_airport', '6E1', '2036-11-01', 'BLR', '2036-11-01 10:00+05:30', '2036-11-01 07:30+05:30', 'b', 'x', 'SRID=4326;POINT(77.64 12.98)', 'open'),
  ('00000000-0000-0000-0000-00000000000b', 'to_airport', '6E2', '2036-11-05', 'BLR', '2036-11-05 22:00+05:30', '2036-11-05 19:30+05:30', 'b', 'x', 'SRID=4326;POINT(77.50 13.10)', 'open'),
  -- Chitra: open to BLR, far away from Bela: counts (address doesn't matter).
  ('00000000-0000-0000-0000-00000000000c', 'to_airport', 'AI1', '2036-12-01', 'BLR', '2036-12-01 10:00+05:30', '2036-12-01 07:30+05:30', 'c', 'x', 'SRID=4326;POINT(77.80 12.80)', 'open'),
  -- Chitra from BLR: other direction.
  ('00000000-0000-0000-0000-00000000000c', 'from_airport', 'AI2', '2036-12-02', 'BLR', '2036-12-02 10:00+05:30', '2036-12-02 10:45+05:30', 'c', 'x', 'SRID=4326;POINT(77.80 12.80)', 'open'),
  -- Dev: already matched, a past trip, and a cancelled trip: none count.
  ('00000000-0000-0000-0000-00000000000d', 'to_airport', 'UK1', '2036-11-01', 'BLR', '2036-11-01 10:00+05:30', '2036-11-01 07:30+05:30', 'd', 'x', 'SRID=4326;POINT(77.64 12.98)', 'matched'),
  ('00000000-0000-0000-0000-00000000000d', 'to_airport', 'UK2', '2020-11-01', 'BLR', '2020-11-01 10:00+05:30', '2020-11-01 07:30+05:30', 'd', 'x', 'SRID=4326;POINT(77.64 12.98)', 'open'),
  ('00000000-0000-0000-0000-00000000000d', 'to_airport', 'UK3', '2036-11-01', 'BLR', '2036-11-01 10:00+05:30', '2036-11-01 07:30+05:30', 'd', 'x', 'SRID=4326;POINT(77.64 12.98)', 'cancelled'),
  -- Asha's own trip never counts for her.
  ('00000000-0000-0000-0000-00000000000a', 'to_airport', '6E9', '2036-11-01', 'BLR', '2036-11-01 10:00+05:30', '2036-11-01 07:30+05:30', 'a', 'x', 'SRID=4326;POINT(77.64 12.98)', 'open');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(airport_rider_count('BLR', 'to_airport') = 2, 'counts open future riders at the airport, once each, not me');
select pg_temp.check(airport_rider_count('blr', 'to_airport') = 2, 'airport code is case-insensitive');
select pg_temp.check(airport_rider_count('BLR', 'from_airport') = 1, 'counts per direction');
select pg_temp.check(airport_rider_count('DEL', 'to_airport') = 0, 'zero at an airport with no one');
reset role;

update profiles set paused = true where id = '00000000-0000-0000-0000-00000000000c';
set role authenticated;
select pg_temp.check(airport_rider_count('BLR', 'to_airport') = 1, 'paused riders are not counted');
reset role;

set role anon;
do $$ begin
  perform airport_rider_count('BLR', 'to_airport');
  raise exception 'FAILED: signed-out visitors cannot count';
exception when insufficient_privilege then raise notice 'ok: signed-out visitors cannot count';
end $$;
reset role;
