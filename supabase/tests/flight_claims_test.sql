-- Only one request at a time may fetch a given flight. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

select pg_temp.check(claim_flight_fetch('6E123', '2036-11-01'), 'first request gets to fetch');
select pg_temp.check(not claim_flight_fetch('6E123', '2036-11-01'), 'second request waits');
select pg_temp.check(claim_flight_fetch('6E123', '2036-11-02'), 'another date is a separate flight');
select pg_temp.check(claim_flight_fetch('AI505', '2036-11-01'), 'another flight is separate');

update flight_fetch_claims set claimed_at = now() - interval '30 seconds' where flight_number = '6E123' and flight_date = '2036-11-01';
select pg_temp.check(claim_flight_fetch('6E123', '2036-11-01'), 'an abandoned claim can be taken over');

delete from flight_fetch_claims where flight_number = 'AI505';
select pg_temp.check(claim_flight_fetch('AI505', '2036-11-01'), 'released claim can be taken again');

insert into flight_fetch_claims values ('UK811', '2036-11-01', now() - interval '2 days');
select claim_flight_fetch('QP1100', '2036-11-01');
select pg_temp.check(not exists (select 1 from flight_fetch_claims where flight_number = 'UK811'), 'old claims tidied up');

set role anon;
do $$ begin
  perform public.claim_flight_fetch('6E1', '2036-11-01');
  raise exception 'FAILED: anon could claim';
exception when insufficient_privilege then raise notice 'ok: riders cannot call it directly';
end $$;
reset role;
