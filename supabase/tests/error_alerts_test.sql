-- Error-spike alerts: one alert per burst, none for a trickle. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

-- A few errors, or many old ones, are not a spike.
insert into app_errors (source, message, created_at) select 'app', 'old', now() - interval '1 hour' from generate_series(1, 20);
insert into app_errors (source, message) select 'places', 'blip' from generate_series(1, 9);
select pg_temp.check(claim_error_alert() is null, '9 recent errors (and 20 old ones) send no alert');

-- The tenth recent error is a spike: one alert, with the count.
insert into app_errors (source, message) values ('places', 'blip');
select pg_temp.check(claim_error_alert() = 10, 'tenth error in 15 minutes sends an alert with the count');
insert into app_errors (source, message) select 'places', 'blip' from generate_series(1, 30);
select pg_temp.check(claim_error_alert() is null, 'more errors within the hour send no second alert');

-- An hour after the last alert, a new burst alerts again.
update admin_alert_state set last_sent_at = now() - interval '61 minutes';
select pg_temp.check(claim_error_alert() = 40, 'a burst after a quiet hour alerts again');

-- Riders can't call it or read the alert state.
set role authenticated;
do $$
begin
  perform claim_error_alert();
  raise exception 'FAILED: riders could call claim_error_alert';
exception when insufficient_privilege then
  raise notice 'ok: riders cannot call claim_error_alert';
end;
$$;
do $$
begin
  perform 1 from admin_alert_state;
  raise exception 'FAILED: riders could read admin_alert_state';
exception when insufficient_privilege then
  raise notice 'ok: riders cannot read admin_alert_state';
end;
$$;
reset role;
