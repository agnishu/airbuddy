-- Ad tracking: visits and sign-ups per ad are server-only, and leave with the account. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao"}');
insert into ad_landings (source, campaign, content) values ('ig', 'blr', '3am-poster');
insert into signup_sources (user_id, source, campaign, content) values ('00000000-0000-0000-0000-00000000000a', 'ig', 'blr', '3am-poster');

do $$ begin
  insert into ad_landings (source) values (repeat('x', 81));
  raise exception 'FAILED: overlong tags are refused';
exception when check_violation then raise notice 'ok: overlong tags are refused';
end $$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  perform 1 from signup_sources;
  raise exception 'FAILED: riders cannot read sign-up sources';
exception when insufficient_privilege then raise notice 'ok: riders cannot read sign-up sources';
end $$;
do $$ begin
  insert into ad_landings (source) values ('spam');
  raise exception 'FAILED: riders cannot add ad visits';
exception when insufficient_privilege then raise notice 'ok: riders cannot add ad visits';
end $$;
reset role;

delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(not exists (select 1 from signup_sources), 'the ad a rider came from is deleted with their account');
select pg_temp.check((select count(*) from ad_landings) = 1, 'anonymous visit counts stay');
