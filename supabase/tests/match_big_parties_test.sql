-- Parties too big for a regular cab still match (the app suggests a bigger car). Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/x"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah", "avatar_url": "https://lh3.googleusercontent.com/a/x"}');

-- Two couples, 3 check-in bags each: 4 people and 6 bags together.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, seats, bags) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', 2, 3);
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, seats, bags) values
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E2', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'b', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9790)', 2, 3);

select pg_temp.check((select count(*) from notifications where user_id = '00000000-0000-0000-0000-00000000000a' and title like 'New ride buddy%') = 1,
  'a big party still gets a new-match alert');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select seats || '/' || bags from find_matches('10000000-0000-0000-0000-00000000000a')) = '2/3',
  'a party too big for a regular cab still matches, with its size');
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b');
select pg_temp.check(true, 'and can be asked to share');
