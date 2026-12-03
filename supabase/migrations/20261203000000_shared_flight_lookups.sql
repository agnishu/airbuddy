-- Share one flight lookup across every rider on the same flight and date.
-- flight_cache already keeps one result per flight and date. This adds a short "claim"
-- so that when several riders (or the delay re-check) look up the same flight at the
-- same moment, only one of them calls the paid flight API and the rest wait for it.
-- Only the server (service role) uses these.

create table if not exists public.flight_fetch_claims (
  flight_number text not null,
  flight_date date not null,
  claimed_at timestamptz not null default now(),
  primary key (flight_number, flight_date)
);

alter table public.flight_fetch_claims enable row level security;
-- No policies: only the service role touches this table.

-- True when the caller may fetch this flight now; false while another request is
-- fetching it (claims older than p_hold_seconds are treated as abandoned).
create or replace function public.claim_flight_fetch(p_number text, p_date date, p_hold_seconds int default 20)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  got boolean;
begin
  insert into public.flight_fetch_claims as c (flight_number, flight_date, claimed_at)
  values (p_number, p_date, now())
  on conflict (flight_number, flight_date) do update set claimed_at = now()
    where c.claimed_at < now() - make_interval(secs => p_hold_seconds)
  returning true into got;

  -- Tidy up claims left behind by requests that crashed.
  delete from public.flight_fetch_claims where claimed_at < now() - interval '1 day';
  return coalesce(got, false);
end;
$$;

revoke execute on function public.claim_flight_fetch(text, date, int) from public, anon, authenticated;
