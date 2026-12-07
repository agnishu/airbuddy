-- Error-spike alerts: tell the admins when many server errors pile up in a short time.

-- When each kind of admin alert was last sent, so a burst of errors sends one alert, not hundreds.
create table public.admin_alert_state (
  kind text primary key,
  last_sent_at timestamptz not null
);

alter table public.admin_alert_state enable row level security;
revoke all on public.admin_alert_state from anon, authenticated;
-- No policies: only the service role touches this table.

-- Returns the number of errors in the window when an alert is due, else null.
-- Due means: at least p_threshold errors in the last p_window, and no alert in the last p_quiet.
-- Claiming is atomic, so errors logged at the same moment send one alert between them.
create function public.claim_error_alert(
  p_window interval default interval '15 minutes',
  p_threshold int default 10,
  p_quiet interval default interval '1 hour'
) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  select count(*) into n from public.app_errors where created_at > now() - p_window;
  if n < p_threshold then
    return null;
  end if;
  insert into public.admin_alert_state as s (kind, last_sent_at)
  values ('error_spike', now())
  on conflict (kind) do update set last_sent_at = excluded.last_sent_at
    where s.last_sent_at < now() - p_quiet;
  if not found then
    return null;
  end if;
  return n;
end;
$$;

revoke all on function public.claim_error_alert(interval, int, interval) from public, anon, authenticated;
