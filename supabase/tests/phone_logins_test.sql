-- One number per account, and existing phone accounts carried over. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

-- The migration already ran; add accounts the way the app does and re-run its carry-over step.
insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"phone": "+919876543210"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"email": "rider@gmail.com"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"phone": "not a number"}');
insert into public.phone_logins (phone, user_id)
select right(raw_user_meta_data ->> 'phone', 10), id from auth.users
where raw_user_meta_data ->> 'phone' ~ '^\+91[6-9][0-9]{9}$'
on conflict do nothing;

select pg_temp.check((select user_id from phone_logins where phone = '9876543210') = '00000000-0000-0000-0000-00000000000a', 'phone account carried over');
select pg_temp.check((select count(*) from phone_logins) = 1, 'only real numbers carried over');

do $$ begin
  insert into phone_logins (phone, user_id) values ('9876543210', '00000000-0000-0000-0000-00000000000b');
  raise exception 'FAILED: one number on two accounts';
exception when unique_violation then raise notice 'ok: a number belongs to one account';
end $$;

do $$ begin
  insert into phone_logins (phone, user_id) values ('9123456780', '00000000-0000-0000-0000-00000000000a');
  raise exception 'FAILED: two numbers on one account';
exception when unique_violation then raise notice 'ok: one number per account';
end $$;

do $$ begin
  insert into phone_logins (phone, user_id) values ('12345', '00000000-0000-0000-0000-00000000000b');
  raise exception 'FAILED: stored a bad number';
exception when check_violation then raise notice 'ok: only 10-digit Indian mobiles';
end $$;

-- Deleting an account frees its number.
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check(not exists (select 1 from phone_logins where phone = '9876543210'), 'deleting the account frees the number');

-- Riders can't read or change it directly.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  perform 1 from phone_logins;
  raise exception 'FAILED: rider read phone_logins';
exception when insufficient_privilege then raise notice 'ok: riders cannot read numbers';
end $$;
reset role;
