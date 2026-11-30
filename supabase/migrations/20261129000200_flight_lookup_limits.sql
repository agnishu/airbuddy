-- One row per flight lookup that reached the paid flight API (cache misses only),
-- used to cap lookups per rider per day and across everyone per month.
-- Only the server (service role) reads and writes it.

create table public.flight_lookups (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  flight_number text not null,
  flight_date date not null,
  created_at timestamptz not null default now()
);

create index flight_lookups_user_idx on public.flight_lookups (user_id, created_at);
create index flight_lookups_created_idx on public.flight_lookups (created_at);

alter table public.flight_lookups enable row level security;
-- No policies: only the service role touches this table.

-- The nightly cleanup also drops lookup records once they no longer count towards a limit.
create or replace function public.purge_old_trips() returns int
language plpgsql security definer set search_path = '' as $$
declare
  deleted int;
begin
  delete from public.trips t
  where t.ride_time < now() - interval '7 days'
    and not exists (
      select 1
      from public.reports r
      left join public.match_requests m on r.trip_id in (m.from_trip_id, m.to_trip_id)
      where r.trip_id = t.id or t.id in (m.from_trip_id, m.to_trip_id)
    );
  get diagnostics deleted = row_count;

  delete from public.flight_cache where flight_date < current_date - 7;
  delete from public.phone_verifications where created_at < now() - interval '7 days';
  delete from public.flight_lookups where created_at < now() - interval '40 days';
  return deleted;
end;
$$;

revoke execute on function public.purge_old_trips() from public, anon, authenticated;
