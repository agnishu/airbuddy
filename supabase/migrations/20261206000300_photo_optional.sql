-- A profile photo is now optional: riders can ask to share and accept requests without one.
-- The app asks for a photo on the trip page instead, and warns that riders without one are trusted less.
-- Safe to run before or after the app update. Run once in the Supabase SQL Editor.

-- request_match and respond_to_request still call this, so it stays, but no longer blocks anyone.
create or replace function public.require_photo() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  return;
end;
$$;
