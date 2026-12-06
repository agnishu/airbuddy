-- Deleted accounts leave a minimal record for 180 days, which riders can't see. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;
create function pg_temp.error_of(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end;
$$;
grant execute on function pg_temp.error_of(text) to authenticated;

insert into deleted_accounts (user_id, phone, full_name, deleted_at) values
  ('00000000-0000-0000-0000-00000000000a', '9876543210', 'Asha Rao', now() - interval '179 days'),
  ('00000000-0000-0000-0000-00000000000b', '9876543211', 'Bela Shah', now() - interval '181 days');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(pg_temp.error_of('select count(*) from deleted_accounts') like 'permission denied%', 'riders can''t read deletion records');
select pg_temp.check(pg_temp.error_of('delete from deleted_accounts') like 'permission denied%', 'riders can''t remove deletion records');
reset role;

select purge_old_trips();
select pg_temp.check((select string_agg(full_name, ',') from deleted_accounts) = 'Asha Rao', 'records are kept for 180 days, then removed');
