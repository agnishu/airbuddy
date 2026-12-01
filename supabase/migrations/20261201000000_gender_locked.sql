-- Gender is chosen once. It drives same-gender matching, so riders can't change it later.
-- Support can still correct it from the SQL Editor (which doesn't run as a rider).
create or replace function public.profiles_lock_gender() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.gender is not null and new.gender is distinct from old.gender and current_user in ('authenticated', 'anon') then
    raise exception 'Gender can''t be changed once set. Contact us if it''s wrong.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_lock_gender on public.profiles;
create trigger profiles_lock_gender before update of gender on public.profiles
  for each row execute function public.profiles_lock_gender();
