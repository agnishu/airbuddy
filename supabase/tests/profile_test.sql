-- Consent on profile setup. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"full_name": "Bela Shah"}');

select pg_temp.check((select terms_accepted_at from profiles where full_name = 'Asha Rao') is null, 'new riders have not accepted the terms');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select accept_terms();
reset role;
select terms_accepted_at as first_time from profiles where full_name = 'Asha Rao' \gset
select pg_temp.check(:'first_time' is not null, 'accept_terms records the time');
select pg_temp.check((select terms_accepted_at from profiles where full_name = 'Bela Shah') is null, 'other riders are unaffected');

set role authenticated;
select pg_sleep(0.01);
select accept_terms();
reset role;
select pg_temp.check((select terms_accepted_at from profiles where full_name = 'Asha Rao') = :'first_time'::timestamptz,
  'accepting again keeps the first time');

-- Riders can't set the time themselves.
set role authenticated;
do $$ begin
  update profiles set terms_accepted_at = '2000-01-01' where id = auth.uid();
  raise exception 'FAILED: riders cannot write terms_accepted_at';
exception when insufficient_privilege then raise notice 'ok: riders cannot write terms_accepted_at';
end $$;
reset role;

-- Gender is set once, then locked for riders.
insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000f1', '{"full_name": "Gita Rao"}');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f1';
update profiles set gender = 'female' where id = auth.uid();
select pg_temp.check((select gender from profiles where id = auth.uid()) = 'female', 'rider sets gender the first time');
update profiles set gender = 'female', full_name = 'Gita R' where id = auth.uid();
select pg_temp.check((select full_name from profiles where id = auth.uid()) = 'Gita R', 'saving the same gender with a new name works');
do $$ begin
  update profiles set gender = 'male' where id = auth.uid();
  raise exception 'FAILED: rider changed gender';
exception when check_violation then
  raise notice 'ok: rider cannot change gender once set';
end $$;
reset role;
update profiles set gender = 'male' where id = '00000000-0000-0000-0000-0000000000f1';
select pg_temp.check((select gender from profiles where id = '00000000-0000-0000-0000-0000000000f1') = 'male', 'support can correct gender');

-- Names lock once the profile is set up (they're checked against boarding passes).
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f1';
update profiles set full_name = 'Gita Rao' where id = auth.uid();
select pg_temp.check((select full_name from profiles where id = auth.uid()) = 'Gita Rao', 'name editable before setup is finished');
select accept_terms();
do $$ begin
  update profiles set full_name = 'Someone Else' where id = auth.uid();
  raise exception 'FAILED: rider changed name after setup';
exception when check_violation then
  raise notice 'ok: rider cannot change name after setup';
end $$;
reset role;
update profiles set full_name = 'Gita R Rao' where id = '00000000-0000-0000-0000-0000000000f1';
select pg_temp.check((select full_name from profiles where id = '00000000-0000-0000-0000-0000000000f1') = 'Gita R Rao', 'support can correct a name');

-- "Prefer not to say" was removed: it can't be saved any more.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  update profiles set gender = 'undisclosed' where id = auth.uid();
  raise exception 'FAILED: rider saved undisclosed gender';
exception when check_violation then raise notice 'ok: "Prefer not to say" can no longer be saved';
end $$;
reset role;
