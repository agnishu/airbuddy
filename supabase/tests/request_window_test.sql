-- Reply deadline for match requests. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/asha"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"name": "Bela Shah", "picture": "https://lh3.googleusercontent.com/a/bela"}');
update profiles set gender = 'female';

begin; -- one transaction, so now() stays the same throughout

-- Both leave for BLR in 30 minutes (the case that used to expire on the spot).
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E123', current_date, 'BLR',
   now() + interval '3 hours', now() + interval '30 minutes', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', 'AI501', current_date, 'BLR',
   now() + interval '3 hours', now() + interval '40 minutes', 'b', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9800)');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b') as req \gset
select pg_temp.check((select expires_at from match_requests where id = :'req') = now() + interval '20 minutes',
  'ride within the hour: 20 minutes to reply, not already expired');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select respond_to_request(:'req', true);
select pg_temp.check((select status from match_requests where id = :'req') = 'accepted', 'can accept a request for a ride leaving soon');

-- Rides 2 hours away: deadline is 1 hour before the earlier ride.
update trips set ride_time = now() + interval '2 hours';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select request_match('10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a') as req2 \gset
select pg_temp.check((select expires_at from match_requests where id = :'req2') = now() + interval '1 hour',
  'ride 2 hours away: reply by 1 hour before the ride');

-- Rides far away: 2 hours to reply.
delete from match_requests;
update trips set ride_time = now() + interval '1 day';
select request_match('10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a') as req3 \gset
select pg_temp.check((select expires_at from match_requests where id = :'req3') = now() + interval '2 hours',
  'ride tomorrow: 2 hours to reply');
commit;
