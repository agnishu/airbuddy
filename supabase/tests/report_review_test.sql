-- Reports from established accounts pause a rider; throwaway accounts can't. Run with: npm run test:db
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
  ('00000000-0000-0000-0000-00000000000c', '{"full_name": "Chetan Iyer"}'),
  ('00000000-0000-0000-0000-00000000000d', '{"full_name": "Dev Nair"}'),
  ('00000000-0000-0000-0000-00000000000e', '{"full_name": "Esha Pai"}');

-- Bela and Chetan are new accounts; Dev and Esha are established (a week old, verified number).
update profiles set created_at = now() - interval '7 days' where full_name in ('Dev Nair', 'Esha Pai');
insert into phone_logins (phone, user_id) values
  ('9000000002', '00000000-0000-0000-0000-00000000000b'),
  ('9000000003', '00000000-0000-0000-0000-00000000000c'),
  ('9000000004', '00000000-0000-0000-0000-00000000000d'),
  ('9000000005', '00000000-0000-0000-0000-00000000000e');

-- Two brand-new accounts report Asha: recorded, but she stays active until reviewed.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into reports (reporter_id, reported_id, reason) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'rude');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
insert into reports (reporter_id, reported_id, reason, status, outcome) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 'rude', 'done', 'cleared');
reset role;
select pg_temp.check((select count(*) from reports where status = 'new' and outcome is null) = 2, 'a rider''s report always starts unreviewed');
select pg_temp.check(not (select paused from profiles where full_name = 'Asha Rao'), 'reports from two new accounts don''t pause anyone');

-- Two established accounts report Asha: paused.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
insert into reports (reporter_id, reported_id, reason) values ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000a', 'followed me');
select pg_temp.check(not (select paused from profiles where full_name = 'Asha Rao'), 'one established report doesn''t pause');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
insert into reports (reporter_id, reported_id, reason) values ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000a', 'threatening');
reset role;
select pg_temp.check((select paused from profiles where full_name = 'Asha Rao'), 'two established reports pause the account');

-- After review (restored, reports marked done), one more report alone doesn't pause again.
update profiles set paused = false where full_name = 'Asha Rao';
update reports set status = 'done', outcome = 'cleared', reviewed_at = now();
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
insert into reports (reporter_id, reported_id, reason) values ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000a', 'again');
reset role;
select pg_temp.check(not (select paused from profiles where full_name = 'Asha Rao'), 'reviewed reports don''t count again');

-- A report can only point at a chat between the two riders.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location) values
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', '6E1', '2036-11-01', 'BLR', '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'b', 'x', 'SRID=4326;POINT(77.64 12.97)'),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'to_airport', '6E1', '2036-11-01', 'BLR', '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'c', 'x', 'SRID=4326;POINT(77.64 12.97)');
insert into match_requests (id, from_trip_id, to_trip_id, from_user_id, to_user_id, expires_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000c',
   '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', '2036-11-01');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into reports (reporter_id, reported_id, reason, request_id) values
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 'their chat', '20000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'someone else''s chat', '20000000-0000-0000-0000-000000000001');
reset role;
select pg_temp.check((select request_id from reports where reason = 'their chat') is not null, 'a report keeps the chat it came from');
select pg_temp.check((select request_id from reports where reason = 'someone else''s chat') is null, 'a report can''t point at an unrelated chat');
