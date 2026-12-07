-- Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

select pg_temp.check((select value from app_settings where key = 'otp_provider') = 'verifynow',
  'login codes start on VerifyNow');

update app_settings set value = 'twofactor' where key = 'otp_provider';
select pg_temp.check((select value from app_settings where key = 'otp_provider') = 'twofactor',
  'the admin can switch login codes to 2Factor');

do $$ begin
  update app_settings set value = 'msg91' where key = 'otp_provider';
  raise exception 'FAILED: an unknown SMS service was accepted';
exception when check_violation then raise notice 'ok: an unknown SMS service is refused';
end $$;

select pg_temp.check(not has_table_privilege('anon', 'public.app_settings', 'select')
  and not has_table_privilege('authenticated', 'public.app_settings', 'select')
  and not has_table_privilege('authenticated', 'public.app_settings', 'update'),
  'riders and visitors can neither read nor change app settings');
