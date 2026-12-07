-- Flight day re-check: moving pickups and alerting riders. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;
create function pg_temp.alert(who text, title_like text) returns text language sql as $$
  select string_agg(title || ' | ' || body, E'\n') from notifications where user_id = who::uuid and title like '%' || title_like || '%'
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/asha"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah", "avatar_url": "https://lh3.googleusercontent.com/a/bela"}');

-- Two riders landing at BLR around 19:00 IST, chatting about a shared ride.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, flight_source) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'from_airport', '6E123', '2036-11-01', 'BLR',
   '2036-11-01 19:00+05:30', '2036-11-01 19:45+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', 'lookup'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'from_airport', 'AI501', '2036-11-01', 'BLR',
   '2036-11-01 19:10+05:30', '2036-11-01 19:55+05:30', 'b', 'Domlur', 'SRID=4326;POINT(77.6400 12.9880)', 'lookup');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b') as req \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select respond_to_request(:'req', true);
reset request.jwt.claim.sub;
delete from notifications;

-- A 3-minute change is ignored, but the check is recorded.
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-00000000000a', 1, 'ok', '2036-11-01 19:03+05:30') = 'none', 'tiny change ignored');
select pg_temp.check((select flight_checks from trips where id = '10000000-0000-0000-0000-00000000000a') = 1, 'check recorded');

-- A 10-minute change is saved for the trip page, without an alert or a new pickup.
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-00000000000a', 1, 'ok', '2036-11-01 19:10+05:30') = 'updated', 'small change saved');
select pg_temp.check((select (flight_time, flight_scheduled_time, ride_time) = ('2036-11-01 19:10+05:30'::timestamptz, '2036-11-01 19:00+05:30'::timestamptz, '2036-11-01 19:45+05:30'::timestamptz)
  from trips where id = '10000000-0000-0000-0000-00000000000a'), 'new landing time and first schedule kept, pickup stays');
select pg_temp.check(not exists (select 1 from notifications), 'no alert for a small change');

-- Landing 40 minutes late: pickup moves, both riders hear about it.
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-00000000000a', 2, 'ok', '2036-11-01 19:40+05:30') = 'moved', 'late landing moves the trip');
select pg_temp.check((select ride_time from trips where id = '10000000-0000-0000-0000-00000000000a') = '2036-11-01 20:25+05:30', 'pickup is 45 minutes after landing');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'now lands') = 'Flight 6E123 now lands at 7:40 PM | Your pickup time moved to 8:25 PM.', 'Asha is told her new pickup');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'now lands') = 'Asha''s flight now lands at 7:40 PM | Their pickup moves to 8:25 PM.', 'Bela is told Asha''s new pickup');

-- Landing 2 hours late: Bela is asked to agree a new time, and Asha is warned too.
delete from notifications;
select apply_flight_check('10000000-0000-0000-0000-00000000000a', 2, 'ok', '2036-11-01 21:00+05:30');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'now lands') like '%over an hour from yours%', 'big gap asks the buddy to agree a new time');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'now lands') like '%over an hour from Bela''s time, so check with them.', 'Asha is warned about the gap too');

-- Cancelled: alerted once.
delete from notifications;
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-00000000000b', 1, 'cancelled', null) = 'cancelled', 'cancellation applied');
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-00000000000b', 2, 'cancelled', null) = 'none', 'cancellation alerted once');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'cancelled') like 'Flight AI501 looks cancelled%', 'Bela is told her flight looks cancelled');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'cancelled') like 'Bela''s flight looks cancelled%', 'Asha is told Bela''s flight looks cancelled');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'cancelled') like '%So we''ve cancelled your shared ride.%reinstate%', 'Asha is told the ride was cancelled and can be reinstated');
select pg_temp.check((select (status, flight_cancelled_status) = ('cancelled', 'accepted') from match_requests where id = :'req'), 'the chat is cancelled, remembering it was accepted');
select pg_temp.check(not exists (select 1 from notifications where title = 'Your shared ride was cancelled'), 'no second, generic cancellation alert');

-- Asha knows Bela is still flying and reinstates the ride; Bela is told.
delete from notifications;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(reinstate_match(:'req') = 'accepted', 'Asha reinstates the chat');
reset request.jwt.claim.sub;
select pg_temp.check((select (status, flight_cancelled_status) = ('accepted', null) from match_requests where id = :'req'), 'chat open again');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000b', 'reinstated') = 'Asha reinstated your shared ride | They''re still flying, so it''s back on.', 'Bela is told');
select pg_temp.check((select count(*) from notifications) = 1, 'only that one alert');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  perform reinstate_match((select id from match_requests limit 1));
  raise exception 'FAILED: only cancelled rides can be reinstated';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only cancelled rides can be reinstated';
end $$;
reset request.jwt.claim.sub;

-- To the airport: a delay suggests a later leave time; nothing moves until the rider says so.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location, flight_source) values
  ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', 'to_airport', 'UK811', '2036-11-02', 'BLR',
   '2036-11-02 08:30+05:30', '2036-11-02 06:00+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)', 'lookup');
delete from notifications;
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-0000000000c1', 1, 'ok', '2036-11-02 08:50+05:30') = 'updated', '20-minute departure delay saved quietly');
select pg_temp.check(not exists (select 1 from notifications), 'no alert for 20 minutes');
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-0000000000c1', 1, 'ok', '2036-11-02 09:20+05:30') = 'suggested', '50-minute delay suggests a new leave time');
select pg_temp.check((select (ride_time, suggested_ride_time) = ('2036-11-02 06:00+05:30'::timestamptz, '2036-11-02 06:50+05:30'::timestamptz)
  from trips where id = '10000000-0000-0000-0000-0000000000c1'), 'leave time stays, 6:50 AM suggested');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'delayed') = 'Flight UK811 is delayed 50 min, now 9:20 AM | You could leave home at 6:50 AM instead. Tap to update your trip.', 'Asha is told about the delay');
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-0000000000c1', 2, 'ok', '2036-11-02 09:25+05:30') = 'updated', 'same delay not alerted twice');
select pg_temp.check((select suggested_ride_time from trips where id = '10000000-0000-0000-0000-0000000000c1') = '2036-11-02 06:50+05:30', 'suggestion kept');

-- Asha takes the suggestion: her leave time moves to the suggested time.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select use_suggested_ride_time('10000000-0000-0000-0000-0000000000c1', true);
reset request.jwt.claim.sub;
select pg_temp.check((select (ride_time, suggested_ride_time, leave_planned_for) = ('2036-11-02 06:50+05:30'::timestamptz, null::timestamptz, '2036-11-02 09:25+05:30'::timestamptz)
  from trips where id = '10000000-0000-0000-0000-0000000000c1'), 'leave time moved and suggestion cleared');

-- The flight now leaves 40 minutes earlier than she planned for: she's told to leave earlier.
delete from notifications;
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-0000000000c1', 2, 'ok', '2036-11-02 08:45+05:30') = 'suggested', 'earlier departure suggests leaving earlier');
select pg_temp.check(pg_temp.alert('00000000-0000-0000-0000-00000000000a', 'earlier') = 'Flight UK811 now leaves earlier, at 8:45 AM | Leave home by 6:10 AM to be safe. Tap to update your trip.', 'Asha is told to leave earlier');

-- "Keep my time" clears the suggestion and doesn't bring it back for the same change.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select use_suggested_ride_time('10000000-0000-0000-0000-0000000000c1', false);
reset request.jwt.claim.sub;
select pg_temp.check((select (ride_time, suggested_ride_time) = ('2036-11-02 06:50+05:30'::timestamptz, null::timestamptz)
  from trips where id = '10000000-0000-0000-0000-0000000000c1'), 'kept her time');

-- Someone else can't change her trip.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  perform use_suggested_ride_time('10000000-0000-0000-0000-0000000000c1', true);
  raise exception 'FAILED: others cannot take the suggestion';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: others cannot take the suggestion';
end $$;
reset request.jwt.claim.sub;

-- Cancelled trips are left alone.
update trips set status = 'cancelled' where id = '10000000-0000-0000-0000-0000000000c1';
select pg_temp.check(apply_flight_check('10000000-0000-0000-0000-0000000000c1', 1, 'cancelled', null) = 'none', 'cancelled trips are not alerted');

-- Riders can't run re-checks themselves.
set role authenticated;
do $$ begin
  perform apply_flight_check('10000000-0000-0000-0000-00000000000a', 2, 'cancelled', null);
  raise exception 'FAILED: riders cannot apply flight checks';
exception when insufficient_privilege then raise notice 'ok: riders cannot apply flight checks';
end $$;
reset role;
