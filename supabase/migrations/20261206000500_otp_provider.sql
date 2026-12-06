-- Settings the admin can change from the dashboard without a redeploy.
-- First one: which SMS service sends login codes (Message Central VerifyNow or 2Factor).
create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  constraint app_settings_otp_provider check (key <> 'otp_provider' or value in ('verifynow', 'twofactor'))
);

alter table public.app_settings enable row level security;
-- No policies: only the server (service role) reads or changes settings.
revoke all on public.app_settings from anon, authenticated;

insert into public.app_settings (key, value) values ('otp_provider', 'verifynow')
on conflict (key) do nothing;
