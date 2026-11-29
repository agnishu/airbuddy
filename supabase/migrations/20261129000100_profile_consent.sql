-- Profile setup: a record of when each rider agreed to the Terms and Privacy
-- Policy (and confirmed they are 18 or older), set only through accept_terms().

alter table public.profiles add column terms_accepted_at timestamptz;

create function public.accept_terms() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set terms_accepted_at = now()
  where id = auth.uid() and terms_accepted_at is null;
end;
$$;

revoke execute on function public.accept_terms() from public, anon;
grant execute on function public.accept_terms() to authenticated;
