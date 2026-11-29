-- Login records: a daily cap on codes sent needs an index on created_at, and
-- old records are deleted by the nightly cleanup (they hold phone numbers and IPs).

create index if not exists phone_verifications_created_idx on public.phone_verifications (created_at);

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
  return deleted;
end;
$$;

revoke execute on function public.purge_old_trips() from public, anon, authenticated;
