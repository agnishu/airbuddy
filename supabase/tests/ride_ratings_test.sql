-- Ride ratings: who can rate, when, what others see, and the reminder. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

create function pg_temp.fails(sql text, what text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise notice 'ok: % (%)', what, sqlerrm;
    return;
  end;
  raise exception 'FAILED: % (no error)', what;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"full_name": "Chitra Iyer"}'),
  ('00000000-0000-0000-0000-00000000000d', '{"full_name": "Divya Nair"}');
update profiles set gender = 'female';

-- Three rides with Bela: with Asha (4 hours ago), Chitra (5 hours ago) and Divya (in 2 hours).
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, status) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E1', current_date, 'BLR', now(), now() - interval '4 hours', 'a', 'Indiranagar', 'SRID=4326;POINT(77.64 12.978)', 'matched'),
  ('10000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E1', current_date, 'BLR', now(), now() - interval '4 hours', 'b', 'Indiranagar', 'SRID=4326;POINT(77.64 12.98)', 'matched'),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'to_airport', '6E2', current_date, 'BLR', now(), now() - interval '5 hours', 'c', 'Indiranagar', 'SRID=4326;POINT(77.64 12.978)', 'matched'),
  ('10000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E2', current_date, 'BLR', now(), now() - interval '5 hours', 'b', 'Indiranagar', 'SRID=4326;POINT(77.64 12.98)', 'matched'),
  ('10000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'to_airport', '6E3', current_date, 'BLR', now() + interval '5 hours', now() + interval '2 hours', 'd', 'Indiranagar', 'SRID=4326;POINT(77.64 12.978)', 'matched'),
  ('10000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E3', current_date, 'BLR', now() + interval '5 hours', now() + interval '2 hours', 'b', 'Indiranagar', 'SRID=4326;POINT(77.64 12.98)', 'matched');

insert into match_requests (id, from_trip_id, to_trip_id, from_user_id, to_user_id, status, expires_at) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'confirmed', now()),
  ('20000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000b', 'confirmed', now()),
  ('20000000-0000-0000-0000-00000000000d', '10000000-0000-0000-0000-00000000000d', '10000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000b', 'confirmed', now());

-- Reminders: both rides more than 3 hours ago, each rider asked once; the future ride isn't.
select pg_temp.check(queue_rating_reminders() = 2, 'two past rides get a rating reminder');
select pg_temp.check((select count(*) from notifications where tag like 'rate-%') = 4, 'both riders on each ride are asked');
select pg_temp.check((select title from notifications where user_id = '00000000-0000-0000-0000-00000000000a' and tag like 'rate-%') = 'How was your ride with Bela?', 'reminder names the other rider');
select pg_temp.check((select url from notifications where user_id = '00000000-0000-0000-0000-00000000000a' and tag like 'rate-%') = '/rate/20000000-0000-0000-0000-00000000000a', 'reminder opens the rating page');
select pg_temp.check(queue_rating_reminders() = 0, 'not asked twice');

-- Bela sees the two past rides to rate, newest first, and not the one still to come.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select array_agg(partner_first_name) from rides_to_rate()) = array['Asha', 'Chitra'], 'rides to rate: past rides only, newest first');
select pg_temp.fails($$select submit_rating('20000000-0000-0000-0000-00000000000d', 'yes', true)$$, 'cannot rate before the ride');
select pg_temp.fails($$select submit_rating('20000000-0000-0000-0000-00000000000a', 'yes', null)$$, 'a shared ride needs thumbs up or down');
select pg_temp.fails($$select submit_rating('20000000-0000-0000-0000-00000000000a', 'maybe')$$, 'shared must be yes, no or no_show');

-- Asha can't rate a ride she wasn't on.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.fails($$select submit_rating('20000000-0000-0000-0000-00000000000c', 'yes', true)$$, 'cannot rate someone else''s ride');

-- Asha rates Bela: thumbs up, tags (unknown ones dropped), private note.
select submit_rating('20000000-0000-0000-0000-00000000000a', 'yes', true, array['Friendly', 'On time', 'Rude', 'Friendly'], '  Lovely ride  ');
select pg_temp.fails($$select submit_rating('20000000-0000-0000-0000-00000000000a', 'yes', false)$$, 'only one rating per ride');
select pg_temp.check(not exists (select 1 from rides_to_rate()), 'rated ride leaves the list');
reset role;
select pg_temp.check((select tags from ride_ratings where rater_id = '00000000-0000-0000-0000-00000000000a') = array['On time', 'Friendly'], 'only known tags, each once, in order');
select pg_temp.check((select comment from ride_ratings where rater_id = '00000000-0000-0000-0000-00000000000a') = 'Lovely ride', 'note is trimmed');

-- Riders can't read ratings directly.
set role authenticated;
select pg_temp.fails($$select * from ride_ratings$$, 'ratings table is not readable by riders');

-- Chitra also rates Bela up. Neither is revealed yet: Bela hasn't rated back, and 7 days haven't passed.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select submit_rating('20000000-0000-0000-0000-00000000000c', 'yes', true, array['On time']);
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check(not exists (select 1 from trip_ratings(array['10000000-0000-0000-0000-0000000000b3'::uuid])), 'unrevealed ratings are not shown');

-- Bela rates both back (Chitra didn't show up): both ratings of Bela are now revealed.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select submit_rating('20000000-0000-0000-0000-00000000000a', 'yes', true);
select submit_rating('20000000-0000-0000-0000-00000000000c', 'no_show', null, array['On time'], 'Never came');
select pg_temp.check((my_rating_stats() ->> 'rides')::int = 2, 'Bela sees her own 2 shared rides');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check(
  (select rides = 2 and up = 2 and tags = array['On time', 'Friendly'] from trip_ratings(array['10000000-0000-0000-0000-0000000000b3'::uuid])),
  'match card: 2 rides, 2 thumbs up, top tags');
-- Asha has one rating only: nothing shown under two.
select pg_temp.check(not exists (select 1 from trip_ratings(array['10000000-0000-0000-0000-00000000000a'::uuid])), 'fewer than 2 ratings: nothing shown');
reset role;
select pg_temp.check((select shared from ride_ratings where rater_id = '00000000-0000-0000-0000-00000000000b' and rated_id = '00000000-0000-0000-0000-00000000000c') = 'no_show'
  and (select tags from ride_ratings where rater_id = '00000000-0000-0000-0000-00000000000b' and rated_id = '00000000-0000-0000-0000-00000000000c') = '{}', 'no-show is stored, without tags');

-- After 7 days an unanswered rating is revealed anyway, and survives the ride being cleaned up.
update ride_ratings set ride_at = now() - interval '8 days' where rated_id = '00000000-0000-0000-0000-00000000000c';
insert into ride_ratings (rater_id, rated_id, shared, thumbs_up, ride_at) values
  ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000c', 'yes', false, now() - interval '9 days'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'yes', true, now() - interval '9 days');
delete from match_requests where id = '20000000-0000-0000-0000-00000000000c';
select pg_temp.check((select count(*) from ride_ratings) = 6, 'ratings outlive the ride');
select pg_temp.check((rating_stats('00000000-0000-0000-0000-00000000000c') ->> 'rides')::int = 2
  and (rating_stats('00000000-0000-0000-0000-00000000000c') ->> 'up')::int = 1, 'after 7 days: revealed; no-shows don''t count as rides');

-- Riders can't run the reminder queue or read anyone's stats directly.
set role authenticated;
select pg_temp.fails($$select queue_rating_reminders()$$, 'riders cannot queue reminders');
select pg_temp.fails($$select rating_stats('00000000-0000-0000-0000-00000000000c')$$, 'riders cannot read stats by user id');
set role anon;
select pg_temp.fails($$select * from trip_ratings(array['10000000-0000-0000-0000-0000000000b3'::uuid])$$, 'logged-out visitors see no ratings');
reset role;
