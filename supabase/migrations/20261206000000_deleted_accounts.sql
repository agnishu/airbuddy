-- A minimal record of each deleted account, kept for 180 days as India's IT Rules 2021
-- (rule 3(1)(h)) ask, so a rider who was reported can't escape by deleting and re-joining,
-- and police requests can still be answered. Only the server reads and writes it.
-- Safe to run before or after the app update. Run once in the Supabase SQL Editor.

create table if not exists public.deleted_accounts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  phone text,
  email text,
  full_name text,
  signed_up_at timestamptz,
  deleted_at timestamptz not null default now(),
  reports_against int not null default 0
);
create index if not exists deleted_accounts_deleted_idx on public.deleted_accounts (deleted_at);

alter table public.deleted_accounts enable row level security;
-- No policies: only the server (service role) reads and writes it.
revoke all on public.deleted_accounts from anon, authenticated;

-- The nightly cleanup also drops deletion records after 180 days.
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
  delete from public.notifications where created_at < now() - interval '7 days';
  delete from public.app_errors where created_at < now() - interval '30 days';
  delete from public.daily_stats where day < current_date - 730;
  delete from public.api_usage where day < current_date - 7;
  delete from public.deleted_accounts where deleted_at < now() - interval '180 days';
  return deleted;
end;
$$;

revoke execute on function public.purge_old_trips() from public, anon, authenticated;
