-- Notifications written by the database. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

-- How many alerts a rider has whose title contains the text.
create function pg_temp.alerts(who text, title_like text) returns int language sql as $$
  select count(*)::int from notifications where user_id = who::uuid and title like '%' || title_like || '%'
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/asha"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah", "avatar_url": "https://lh3.googleusercontent.com/a/bela"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"full_name": "Chetan Iyer", "avatar_url": "https://lh3.googleusercontent.com/a/chetan"}');
update profiles set gender = 'female' where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
update profiles set gender = 'male' where id = '00000000-0000-0000-0000-00000000000c';

-- Asha's trip is open; then Bela adds a matching one, and Chetan one far away.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E123', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)');
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location) values
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', 'AI501', '2036-11-01', 'BLR',
   '2036-11-01 09:00+05:30', '2036-11-01 06:30+05:30', 'b', 'Domlur', 'SRID=4326;POINT(77.6400 12.9880)');
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location) values
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'to_airport', 'UK811', '2036-11-01', 'BLR',
   '2036-11-01 08:40+05:30', '2036-11-01 06:10+05:30', 'c', 'Whitefield', 'SRID=4326;POINT(77.7500 12.9700)');

select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000a', 'New ride buddy') = 1, 'Asha hears about Bela''s new matching trip');
select pg_temp.check((select body from notifications where title like 'New ride buddy%') like 'Bela is nearby%', 'match alert names the new rider');
select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000b', 'New ride buddy') = 0, 'the new rider is not told about their own trip');
select pg_temp.check((select count(*) from notifications where title like 'New ride buddy%') = 1, 'no alert for the trip 12 km away');

-- Request, accept.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b') as req \gset
select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000b', 'Asha wants to share a ride') = 1, 'Bela is told about the request');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select respond_to_request(:'req', true);
select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000a', 'Bela accepted your request') = 1, 'Asha is told Bela accepted');

-- Chat: one alert per minute per chat.
insert into messages (request_id, sender_id, body) values (:'req', '00000000-0000-0000-0000-00000000000a', 'Hi! Meet at the gate?');
insert into messages (request_id, sender_id, body) values (:'req', '00000000-0000-0000-0000-00000000000a', 'I have one bag');
select pg_temp.check((select count(*) from notifications where user_id = '00000000-0000-0000-0000-00000000000b' and title = 'Asha') = 1,
  'chat messages alert once a minute');
select pg_temp.check((select body from notifications where title = 'Asha') = 'Hi! Meet at the gate?', 'chat alert shows the message');

-- Plan, accept, booking.
select propose_plan(:'req', '{"pickup": "Gate 2", "time": "2036-11-01T00:30:00Z", "booker": "proposer", "split": "50/50"}') as plan \gset
select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000a', 'Bela proposed a ride plan') = 1, 'Asha is told about the plan');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select accept_plan(:'plan');
select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000b', 'Ride confirmed with Asha') = 1, 'Bela is told the ride is confirmed');
select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000a', 'Ride confirmed') = 0, 'the rider who confirmed is not told');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select claim_booking(:'req');
select save_booking(:'req', 'https://m.uber.com/trip/abc', 'Ravi, white Dzire KA01 1234');
select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000a', 'Bela booked the cab') = 1, 'Asha is told Bela booked');

-- Cancel: the other rider is told, and their trip is back in matching.
select cancel_match(:'req');
select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000a', 'Bela cancelled the shared ride') = 1, 'Asha is told Bela cancelled');
select pg_temp.check(pg_temp.alerts('00000000-0000-0000-0000-00000000000b', 'cancelled') = 0, 'the rider who cancelled is not told');

-- Delivery: the server claims each alert once.
select pg_temp.check((select count(*) from claim_notifications(100)) = (select count(*) from notifications), 'all alerts claimed');
select pg_temp.check((select count(*) from claim_notifications(100)) = 0, 'claimed alerts are not sent twice');

-- Riders can't read alerts or devices, and manage only their own device.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(not exists (select 1 from notifications), 'riders cannot read notifications');
select save_push_subscription('https://fcm.googleapis.com/fcm/send/abc', 'key', 'auth');
select pg_temp.check(not exists (select 1 from push_subscriptions), 'riders cannot read push subscriptions');
do $$ begin
  perform claim_notifications(10);
  raise exception 'FAILED: riders cannot claim notifications';
exception when insufficient_privilege then raise notice 'ok: riders cannot claim notifications';
end $$;
-- Bela logs in on the same phone: the device moves to her.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select save_push_subscription('https://fcm.googleapis.com/fcm/send/abc', 'key2', 'auth2');
reset role;
select pg_temp.check((select user_id from push_subscriptions) = '00000000-0000-0000-0000-00000000000b', 'a device belongs to whoever logged in last');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select delete_push_subscription('https://fcm.googleapis.com/fcm/send/abc');
reset role;
select pg_temp.check((select count(*) from push_subscriptions) = 1, 'riders cannot remove someone else''s device');
