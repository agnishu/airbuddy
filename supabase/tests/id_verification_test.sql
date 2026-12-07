-- DigiLocker ID verification: only the server marks a profile ID verified; the ID's name and
-- gender replace the profile's; same-gender rides that no longer fit are cancelled.
-- Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"full_name": "Chitra Iyer"}');
update profiles set gender = 'female', terms_accepted_at = now();

insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, same_gender_only) values
  ('30000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E123', '2036-11-01', 'BLR',
   '2036-11-01 10:00+05:30', '2036-11-01 07:30+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', true),
  ('30000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E124', '2036-11-01', 'BLR',
   '2036-11-01 10:10+05:30', '2036-11-01 07:40+05:30', 'b', 'Domlur', 'SRID=4326;POINT(77.6400 12.9800)', true),
  ('30000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'to_airport', 'AI501', '2036-11-01', 'BLR',
   '2036-11-01 10:20+05:30', '2036-11-01 07:50+05:30', 'c', 'Domlur', 'SRID=4326;POINT(77.6410 12.9790)', false);

-- Riders can't mark themselves verified.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  update profiles set id_verified_at = now() where id = '00000000-0000-0000-0000-00000000000a';
  raise exception 'FAILED: rider could set id_verified_at';
exception when insufficient_privilege then raise notice 'ok: riders cannot update id_verified_at';
end $$;
do $$ begin
  perform apply_id_verification('00000000-0000-0000-0000-00000000000a', 'Asha Rao', 'female');
  raise exception 'FAILED: rider could call apply_id_verification';
exception when insufficient_privilege then raise notice 'ok: riders cannot call apply_id_verification';
end $$;
reset role;
reset request.jwt.claim.sub;


-- A confirmed same-gender ride between A and B, and a pending request from C to A.
insert into match_requests (id, from_trip_id, to_trip_id, from_user_id, to_user_id, status, expires_at) values
  ('40000000-0000-0000-0000-0000000000ab', '30000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000a',
   '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'confirmed', '2036-11-01 05:00+05:30'),
  ('40000000-0000-0000-0000-0000000000ca', '30000000-0000-0000-0000-00000000000c', '30000000-0000-0000-0000-00000000000a',
   '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 'pending', '2036-11-01 05:00+05:30');
update trips set status = 'matched' where id in ('30000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000b');

-- Same gender on the ID: name updated, nothing cancelled.
select pg_temp.check(apply_id_verification('00000000-0000-0000-0000-00000000000b', 'Bela Shah', 'female')
  = '{"name_changed": false, "gender_changed": false, "cancelled": 0}'::jsonb, 'unchanged details cancel nothing');
select pg_temp.check((select id_verified_at is not null from profiles where id = '00000000-0000-0000-0000-00000000000b'), 'B is ID verified');

-- A's ID says male: name and gender replaced; A's trip is same-gender, so the ride with B and C's request are cancelled.
select pg_temp.check(apply_id_verification('00000000-0000-0000-0000-00000000000a', 'Asha Rao', 'male')
  = '{"name_changed": true, "gender_changed": true, "cancelled": 2}'::jsonb, 'gender change cancels rides and requests that relied on same-gender');
select pg_temp.check((select full_name = 'Asha Rao' and gender = 'male' from profiles where id = '00000000-0000-0000-0000-00000000000a'), 'name and gender come from the ID');
select pg_temp.check((select status from match_requests where id = '40000000-0000-0000-0000-0000000000ab') = 'cancelled', 'ride with B cancelled');
select pg_temp.check((select status from match_requests where id = '40000000-0000-0000-0000-0000000000ca') = 'cancelled', 'request from C cancelled too (A asked for same-gender)');
select pg_temp.check((select count(*) from trips where status = 'open' and id in ('30000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000b')) = 2,
  'both trips back in matching');

-- Match cards and chat show the ID badge; "verified only" accepts a verified ID.
update trips set same_gender_only = false;
update trips set verified_only = true where id = '30000000-0000-0000-0000-00000000000c';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check((select id_verified from find_matches('30000000-0000-0000-0000-00000000000c') where trip_id = '30000000-0000-0000-0000-00000000000a'),
  'match card says ID verified');
select pg_temp.check((select count(*) from find_matches('30000000-0000-0000-0000-00000000000c')) = 2, 'verified-only sees ID-verified riders');
reset request.jwt.claim.sub;
update profiles set id_verified_at = null where id = '00000000-0000-0000-0000-00000000000b';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check((select count(*) from find_matches('30000000-0000-0000-0000-00000000000c')) = 1, 'verified-only hides unverified riders');
reset request.jwt.claim.sub;

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select partner_id_verified from chat_details('40000000-0000-0000-0000-0000000000ab')), 'chat says partner ID verified');
reset request.jwt.claim.sub;
