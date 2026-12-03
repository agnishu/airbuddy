-- Admin dashboard: rider feedback, an error log, daily usage counts that outlive the
-- nightly cleanup, and a read-out of the background jobs. Only the server (service role)
-- reads these for the dashboard; riders can only send and read their own feedback.

-- Feedback ("Report a problem / suggest a feature") ----------------------------

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('problem', 'idea', 'other')),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  -- The page the rider came from, so a problem report says where it happened.
  page text check (char_length(page) <= 200),
  -- Browser and phone, for "it doesn't work on my phone" reports.
  device text check (char_length(device) <= 300),
  status text not null default 'new' check (status in ('new', 'done')),
  created_at timestamptz not null default now()
);

create index feedback_created_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;

create policy "feedback: rider sends" on public.feedback
  for insert with check (user_id = auth.uid() and status = 'new');
create policy "feedback: rider reads own" on public.feedback
  for select using (user_id = auth.uid());
revoke update, delete on public.feedback from anon, authenticated;

-- At most 10 messages a day from one rider, so the inbox can't be flooded.
create function public.limit_feedback() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.feedback
      where user_id = new.user_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'too many messages today, please try again tomorrow';
  end if;
  return new;
end;
$$;

create trigger feedback_limit
  before insert on public.feedback
  for each row execute function public.limit_feedback();

-- Error log ---------------------------------------------------------------------

-- Server errors and crashes riders hit. Messages never hold codes, keys or phone numbers.
create table public.app_errors (
  id bigint generated always as identity primary key,
  source text not null,
  message text not null,
  created_at timestamptz not null default now()
);

create index app_errors_created_idx on public.app_errors (created_at desc);

alter table public.app_errors enable row level security;
-- No policies: only the service role touches this table.

-- Daily usage counts ------------------------------------------------------------

-- Trips and login records are deleted after a week, so the dashboard keeps its own
-- running counts per India-time day.
create table public.daily_stats (
  day date not null,
  metric text not null,
  count int not null default 0,
  primary key (day, metric)
);

alter table public.daily_stats enable row level security;
-- No policies: only the service role reads it.

create function public.bump_stat(p_metric text) returns void
language sql security definer set search_path = '' as $$
  insert into public.daily_stats (day, metric, count)
  values ((now() at time zone 'Asia/Kolkata')::date, p_metric, 1)
  on conflict (day, metric) do update set count = public.daily_stats.count + 1
$$;

-- One trigger function for every table: the metric name is the trigger's argument.
create function public.count_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bump_stat(tg_argv[0]);
  return null;
end;
$$;

create trigger stats_signup after insert on public.profiles
  for each row execute function public.count_event('signups');
create trigger stats_account_deleted after delete on public.profiles
  for each row execute function public.count_event('accounts_deleted');
create trigger stats_trip after insert on public.trips
  for each row execute function public.count_event('trips');
create trigger stats_request after insert on public.match_requests
  for each row execute function public.count_event('requests');
create trigger stats_confirmed after update of status on public.match_requests
  for each row when (new.status = 'confirmed' and old.status is distinct from 'confirmed')
  execute function public.count_event('confirmed_rides');
create trigger stats_otp after insert on public.phone_verifications
  for each row execute function public.count_event('sms_codes');
create trigger stats_flight_lookup after insert on public.flight_lookups
  for each row execute function public.count_event('flight_lookups');
create trigger stats_safety_report after insert on public.reports
  for each row execute function public.count_event('safety_reports');
create trigger stats_feedback after insert on public.feedback
  for each row execute function public.count_event('feedback');

-- Background jobs ----------------------------------------------------------------

-- The last run of each scheduled job (nightly cleanup, flight re-check).
-- Returns nothing where pg_cron isn't installed.
create function public.admin_job_status()
returns table (job text, schedule text, last_run timestamptz, last_status text, last_message text)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query execute $q$
    select j.jobname::text, j.schedule::text, r.start_time, r.status::text, left(r.return_message, 300)
    from cron.job j
    left join lateral (
      select d.start_time, d.status, d.return_message
      from cron.job_run_details d
      where d.jobid = j.jobid
      order by d.start_time desc
      limit 1
    ) r on true
    order by j.jobname
  $q$;
exception when invalid_schema_name or undefined_table then
  return;
end;
$$;

revoke execute on function public.bump_stat(text) from public, anon, authenticated;
revoke execute on function public.count_event() from public, anon, authenticated;
revoke execute on function public.limit_feedback() from public, anon, authenticated;
revoke execute on function public.admin_job_status() from public, anon, authenticated;

-- Cleanup ------------------------------------------------------------------------

-- The nightly cleanup also drops errors after 30 days and usage counts after 2 years.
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
  return deleted;
end;
$$;

revoke execute on function public.purge_old_trips() from public, anon, authenticated;
