-- Rides outside your own filters: listed separately, requestable, and the other rider's
-- same-gender setting still holds. Run with: npm run test:db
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
update profiles set gender = 'female' where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
update profiles set gender = 'male' where id in ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000d');

-- Asha: same gender + verified only. Bela: woman, same gender on, unverified.
-- Chetan: man, verified pass, no filters. Dev: man, unverified, verified only.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, same_gender_only, verified_only, boarding_pass_verified_at) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', true, true, null),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'b', 'Indiranagar', 'SRID=4326;POINT(77.6410 12.9790)', true, false, null),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:10+05:30', 'c', 'Indiranagar', 'SRID=4326;POINT(77.6420 12.9800)', false, false, now()),
  ('10000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'to_airport', '6E1', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:20+05:30', 'd', 'Indiranagar', 'SRID=4326;POINT(77.6430 12.9810)', false, true, null);

-- Asha: no normal matches (Bela unverified, men hidden by same gender).
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(not exists (select 1 from find_matches('10000000-0000-0000-0000-00000000000a')), 'Asha has no normal matches');
select pg_temp.check((select string_agg(first_name || ':' || not_same_gender || '/' || not_verified, ',' order by first_name)
  from find_other_rides('10000000-0000-0000-0000-00000000000a')) = 'Bela:false/true,Chetan:true/false,Dev:true/true',
  'Asha sees everyone her filters hide, with the reasons');

-- Chetan (no filters): Asha and Bela keep their same-gender setting, so neither shows; Dev is a normal match.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check((select string_agg(first_name, ',') from find_matches('10000000-0000-0000-0000-00000000000c')) = 'Dev', 'Chetan matches Dev');
select pg_temp.check(not exists (select 1 from find_other_rides('10000000-0000-0000-0000-00000000000c')),
  'women with same gender on never appear in a man''s other rides');
do $$ begin
  perform request_match('10000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-00000000000a');
  raise exception 'FAILED: Chetan could ask Asha';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a man cannot ask a woman who wants women only (%)', sqlerrm;
end $$;

-- Asha asks Chetan anyway (outside her own filter): allowed.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000c') is not null,
  'a rider can ask someone outside their own filters');

-- Chetan now sees Asha's details on her request, with no "outside your filters" reason.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check((select first_name || ':' || not_same_gender || '/' || not_verified from find_other_rides('10000000-0000-0000-0000-00000000000c'))
  = 'Asha:false/false', 'Chetan sees who asked him');

-- Bela is still hidden from Dev; Dev (verified only) sees Chetan normally and nobody else.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check(not exists (select 1 from find_other_rides('10000000-0000-0000-0000-00000000000d')), 'Dev sees no women with same gender on');
