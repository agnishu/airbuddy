-- Applied to the LOCAL test database only, by e2e/global-setup.ts. Never run this on the live project.
--
-- The live check only accepts photos served over https from Supabase storage. The local Supabase serves
-- them over plain http from 127.0.0.1, so tests also allow that address. Everything else stays the same.
create or replace function public.check_photo_url() returns trigger
language plpgsql as $$
begin
  if new.photo_url is not null
     and new.photo_url !~ ('^https://[a-z0-9.-]+/storage/v1/object/public/avatars/' || new.id::text || '/[A-Za-z0-9._-]+$')
     and new.photo_url !~ ('^http://127\.0\.0\.1:54321/storage/v1/object/public/avatars/' || new.id::text || '/[A-Za-z0-9._-]+$')
     and new.photo_url !~ '^https://lh3\.googleusercontent\.com/' then
    raise exception 'photo must be uploaded through Airbuddy';
  end if;
  return new;
end;
$$;

-- A clean start: removing the logins removes their profiles, trips, requests and chats too.
delete from auth.users;
truncate public.phone_verifications, public.flight_cache, public.flight_lookups, public.flight_fetch_claims;
