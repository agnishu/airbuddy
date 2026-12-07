-- "Prefer not to say" is gone: same-gender matching needs a stated gender, and riders who
-- chose it could never match anyone with same-gender rides on. Riders who chose it get their
-- gender cleared, so the app sends them back to profile setup to pick Woman, Man or
-- Non-binary or other (their name, photo and consent are kept). Runs as the database owner,
-- so the gender lock (which only stops riders) doesn't block it. Safe to run more than once.
update public.profiles set gender = null where gender = 'undisclosed';

alter table public.profiles drop constraint if exists profiles_gender_check;
alter table public.profiles add constraint profiles_gender_check check (gender in ('female', 'male', 'other'));
