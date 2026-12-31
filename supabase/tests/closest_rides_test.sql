-- Closest riders when nobody matches: listed (at most 3), requestable, safety rules kept both ways,
-- and the rider who is asked sees who asked. Plus the public rider counts. Run with: npm run test:db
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
  ('00000000-0000-0000-0000-00000000000d', '{"full_name": "Dev Nair", "avatar_url": "https://lh3.googleusercontent.com/a/x"}'),
  ('00000000-0000-0000-0000-00000000000e', '{"full_name": "Esha Pillai", "avatar_url": "https://lh3.googleusercontent.com/a/x"}'),
  ('00000000-0000-0000-0000-00000000000f', '{"full_name": "Farhan Ali", "avatar_url": "https://lh3.googleusercontent.com/a/x"}'),
  ('00000000-0000-0000-0000-000000000010', '{"full_name": "Gita Menon", "avatar_url": "https://lh3.googleusercontent.com/a/x"}'),
  ('00000000-0000-0000-0000-000000000011', '{"full_name": "Hari Das", "avatar_url": "https://lh3.googleusercontent.com/a/x"}');
update profiles set gender = 'female' where id in ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-000000000010');
update profiles set gender = 'male' where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c',
  '00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-000000000011');

-- Asha (man, no filters) leaves Indiranagar at 06:00.
-- Bela: woman, same gender only, 8 km away, 06:30: never shown to Asha.
-- Chetan: 8 km away, 07:40: closest rider.  Dev: 15 km away, 05:00: closest rider.
-- Esha: 12 km, 06:00.  Farhan: 18 km, 08:30: fourth, so not listed.
-- Gita: 30 km away: too far.  Hari: 1 km away, 06:10: a normal match, so not listed again.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, same_gender_only) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', false),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E2', '2036-11-01', 'BLR',
   '2036-11-01 09:00+05:30', '2036-11-01 06:30+05:30', 'b', 'Hebbal', 'SRID=4326;POINT(77.6400 13.0500)', true),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'to_airport', '6E3', '2036-11-01', 'BLR',
   '2036-11-01 10:10+05:30', '2036-11-01 07:40+05:30', 'c', 'Hebbal', 'SRID=4326;POINT(77.6400 13.0500)', false),
  ('10000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'to_airport', '6E4', '2036-11-01', 'BLR',
   '2036-11-01 07:30+05:30', '2036-11-01 05:00+05:30', 'd', 'Jayanagar', 'SRID=4326;POINT(77.5800 12.8600)', false),
  ('10000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000e', 'to_airport', '6E5', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'e', 'Whitefield', 'SRID=4326;POINT(77.7500 12.9780)', false),
  ('10000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-00000000000f', 'to_airport', '6E6', '2036-11-01', 'BLR',
   '2036-11-01 11:00+05:30', '2036-11-01 08:30+05:30', 'f', 'Yelahanka', 'SRID=4326;POINT(77.6000 13.1350)', false),
  ('10000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000010', 'to_airport', '6E7', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'g', 'Far away', 'SRID=4326;POINT(77.6400 13.2500)', false),
  ('10000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000011', 'to_airport', '6E8', '2036-11-01', 'BLR',
   '2036-11-01 08:40+05:30', '2036-11-01 06:10+05:30', 'h', 'Indiranagar', 'SRID=4326;POINT(77.6450 12.9800)', false);

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select string_agg(first_name, ',') from find_matches('10000000-0000-0000-0000-00000000000a')) = 'Hari',
  'Asha''s only normal match is Hari');
select pg_temp.check((select string_agg(first_name, ',' order by score) from find_closest_rides('10000000-0000-0000-0000-00000000000a'))
  = 'Esha,Chetan,Dev',
  'the 3 closest riders are listed, best first; no women-only rider, nobody too far, no normal match again');
select pg_temp.check((select distance_band || '/' || minutes_apart from find_closest_rides('10000000-0000-0000-0000-00000000000a') where first_name = 'Chetan')
  = 'about 8 km/100', 'the card says how far and how long apart');

-- Asha asks Chetan anyway: allowed. Asking Farhan (not listed) or Bela (women only) is not.
select pg_temp.check(request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000c') is not null,
  'a rider can ask one of the closest riders');
do $$ begin
  perform request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b');
  raise exception 'FAILED: Asha could ask Bela';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a man cannot ask a woman who wants women only (%)', sqlerrm;
end $$;
do $$ begin
  perform request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000010');
  raise exception 'FAILED: Asha could ask Gita, 30 km away';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: riders too far away cannot be asked (%)', sqlerrm;
end $$;

-- Chetan sees who asked him, even if Asha weren't among his own 3 closest.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check(exists (select 1 from find_closest_rides('10000000-0000-0000-0000-00000000000c') where first_name = 'Asha'),
  'the asked rider sees the asker on the request');

-- Verified only holds both ways: Esha now wants verified riders only, and Asha isn't verified.
update trips set verified_only = true where id = '10000000-0000-0000-0000-00000000000e';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(not exists (select 1 from find_closest_rides('10000000-0000-0000-0000-00000000000a') where first_name = 'Esha'),
  'a rider who wants verified riders only isn''t shown to an unverified rider');

-- Blocked riders never show.
insert into blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(not exists (select 1 from find_closest_rides('10000000-0000-0000-0000-00000000000a') where first_name = 'Dev'),
  'blocked riders don''t show');

-- Someone else's trip can't be searched.
do $$ begin
  perform find_closest_rides('10000000-0000-0000-0000-00000000000c');
  raise exception 'FAILED: Asha searched Chetan''s trip';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only your own trip (%)', sqlerrm;
end $$;

-- Rider counts: anyone may read them; trips in the past don't count.
reset request.jwt.claim.sub;
select pg_temp.check((select riders from rider_counts_by_airport() where airport_iata = 'BLR' and direction = 'to_airport') = 8,
  'rider counts per airport');
update trips set ride_time = now() - interval '1 hour' where id = '10000000-0000-0000-0000-000000000010';
select pg_temp.check((select riders from rider_counts_by_airport() where airport_iata = 'BLR' and direction = 'to_airport') = 7,
  'past trips don''t count');
select pg_temp.check(has_function_privilege('anon', 'public.rider_counts_by_airport()', 'execute'), 'signed-out visitors may read the counts');
