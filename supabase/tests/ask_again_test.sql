-- Asking again after a request runs out unanswered. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

create function pg_temp.fails(sql text) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  return true;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/asha"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"name": "Bela Shah", "picture": "https://lh3.googleusercontent.com/a/bela"}');
update profiles set gender = 'female';

insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E123', current_date + 1, 'BLR',
   now() + interval '1 day 3 hours', now() + interval '1 day', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', 'AI501', current_date + 1, 'BLR',
   now() + interval '1 day 3 hours', now() + interval '1 day 10 minutes', 'b', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9800)');

-- Asha asks Bela; Bela doesn't reply in time.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b') as req1 \gset
select pg_temp.check(pg_temp.fails($$select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b')$$),
  'cannot ask again while the first request is still open');
update match_requests set expires_at = now() - interval '1 minute';

-- Asha can ask again: the old request makes way for a fresh one with a new reply-by time.
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b') as req2 \gset
select pg_temp.check(:'req1' <> :'req2', 'asking again after the request ran out works');
select pg_temp.check((select count(*) from match_requests) = 1, 'the old request is gone');
select pg_temp.check((select status = 'pending' and expires_at > now() from match_requests where id = :'req2'), 'new request is open again');
select pg_temp.check((select count(*) from notifications where user_id = '00000000-0000-0000-0000-00000000000b' and title like '%wants to share%') = 2,
  'Bela is alerted again');

-- It runs out again; this time Bela, who missed it, asks Asha.
update match_requests set expires_at = now() - interval '1 minute';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select request_match('10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a') as req3 \gset
select pg_temp.check((select count(*) from match_requests) = 1
  and (select from_user_id from match_requests) = '00000000-0000-0000-0000-00000000000b',
  'the rider who missed the request can ask instead');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select respond_to_request(:'req3', true);
select pg_temp.check((select status from match_requests where id = :'req3') = 'accepted', 'the new request can be accepted');

-- A declined request stays final.
delete from match_requests;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b') as req4 \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select respond_to_request(:'req4', false);
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(pg_temp.fails($$select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b')$$),
  'cannot ask again after a decline');

-- Not once the earlier ride has started.
delete from match_requests;
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b');
update match_requests set expires_at = now() - interval '1 minute';
update trips set ride_time = now() - interval '5 minutes' where id = '10000000-0000-0000-0000-00000000000a';
select pg_temp.check(pg_temp.fails($$select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b')$$),
  'cannot ask again once the ride time has passed');
select pg_temp.check((select count(*) from match_requests) = 1, 'the run-out request is left alone when asking fails');
