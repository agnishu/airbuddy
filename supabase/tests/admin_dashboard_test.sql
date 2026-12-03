-- Admin dashboard: feedback, error log, daily usage counts. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

create function pg_temp.stat(m text) returns int language sql as $$
  select coalesce((select count from daily_stats where metric = m and day = (now() at time zone 'Asia/Kolkata')::date), 0)
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/asha"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah", "avatar_url": "https://lh3.googleusercontent.com/a/bela"}');
update profiles set gender = 'female';

select pg_temp.check(pg_temp.stat('signups') = 2, 'sign-ups are counted');

-- A trip, a request, a confirmed ride.
insert into trips (id, user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'to_airport', '6E123', '2036-11-01', 'BLR',
   '2036-11-01 08:30+05:30', '2036-11-01 06:00+05:30', 'a', 'Indiranagar', 'SRID=4326;POINT(77.6400 12.9780)'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'to_airport', 'AI501', '2036-11-01', 'BLR',
   '2036-11-01 09:00+05:30', '2036-11-01 06:30+05:30', 'b', 'Domlur', 'SRID=4326;POINT(77.6400 12.9880)');
select pg_temp.check(pg_temp.stat('trips') = 2, 'trips are counted');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select request_match('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b') as req \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select respond_to_request(:'req', true);
select propose_plan(:'req', '{"pickup": "Gate 2", "time": "2036-11-01T00:30:00Z", "booker": "proposer", "split": "50/50"}') as plan \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select accept_plan(:'plan');
select pg_temp.check(pg_temp.stat('requests') = 1, 'requests are counted');
select pg_temp.check(pg_temp.stat('confirmed_rides') = 1, 'confirmed rides are counted once');

insert into phone_verifications (phone, verification_id) values ('9876543210', 'x');
insert into flight_lookups (flight_number, flight_date) values ('6E123', '2036-11-01');
select pg_temp.check(pg_temp.stat('sms_codes') = 1 and pg_temp.stat('flight_lookups') = 1, 'SMS codes and flight lookups are counted');

-- Counts survive the nightly cleanup, which deletes old trips and login records.
update phone_verifications set created_at = now() - interval '8 days';
select purge_old_trips();
select pg_temp.check(pg_temp.stat('sms_codes') = 1, 'counts outlive the cleanup');

-- Feedback: riders send and read only their own.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into feedback (user_id, kind, message, page) values ('00000000-0000-0000-0000-00000000000a', 'problem', 'Map did not load', '/trips/new');
do $$ begin
  insert into feedback (user_id, kind, message) values ('00000000-0000-0000-0000-00000000000b', 'idea', 'pretending to be Bela');
  raise exception 'FAILED: riders cannot send feedback as someone else';
exception when insufficient_privilege then raise notice 'ok: riders cannot send feedback as someone else';
end $$;
do $$ begin
  insert into feedback (user_id, kind, message) values ('00000000-0000-0000-0000-00000000000a', 'idea', '   ');
  raise exception 'FAILED: empty feedback is refused';
exception when check_violation then raise notice 'ok: empty feedback is refused';
end $$;
do $$ begin
  update feedback set status = 'done';
  raise exception 'FAILED: riders cannot mark feedback done';
exception when insufficient_privilege then raise notice 'ok: riders cannot mark feedback done';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into feedback (user_id, kind, message) values ('00000000-0000-0000-0000-00000000000b', 'idea', 'Add trains');
select pg_temp.check((select count(*) from feedback) = 1, 'riders see only their own feedback');
select pg_temp.check(not exists (select 1 from app_errors) and not exists (select 1 from daily_stats), 'riders cannot read errors or usage');
do $$ begin
  perform admin_job_status();
  raise exception 'FAILED: riders cannot read background jobs';
exception when insufficient_privilege then raise notice 'ok: riders cannot read background jobs';
end $$;
do $$ begin
  perform bump_stat('signups');
  raise exception 'FAILED: riders cannot change usage counts';
exception when insufficient_privilege then raise notice 'ok: riders cannot change usage counts';
end $$;

-- Ten a day per rider.
insert into feedback (user_id, kind, message) select '00000000-0000-0000-0000-00000000000b', 'other', 'msg ' || g from generate_series(1, 9) g;
do $$ begin
  insert into feedback (user_id, kind, message) values ('00000000-0000-0000-0000-00000000000b', 'other', 'eleventh');
  raise exception 'FAILED: at most 10 messages a day';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: at most 10 messages a day';
end $$;
reset role;
select pg_temp.check(pg_temp.stat('feedback') = 11, 'feedback is counted');

-- Without pg_cron the job read-out is empty rather than an error.
select pg_temp.check((select count(*) from admin_job_status()) = 0, 'job status works without pg_cron');

-- Old errors are cleaned up.
insert into app_errors (source, message, created_at) values ('test', 'old', now() - interval '31 days'), ('test', 'new', now());
select purge_old_trips();
select pg_temp.check((select array_agg(message) from app_errors) = array['new'], 'errors older than 30 days are deleted');

-- Deleting an account is counted, and its feedback stays without the rider.
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(pg_temp.stat('accounts_deleted') = 1, 'account deletions are counted');
select pg_temp.check((select user_id from feedback where message = 'Map did not load') is null, 'feedback outlives a deleted account');
