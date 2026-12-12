-- Which ad brought each visitor and sign-up (from the UTM tags on the ad's link).
-- Only the app's server writes these (service key); no rider can read or write them.

-- One row per first visit from a tagged link (the visitor's browser then keeps a cookie, so
-- reloading doesn't count again).
create table public.ad_landings (
  id bigint generated always as identity primary key,
  source text not null check (length(source) <= 80),
  medium text check (length(medium) <= 80),
  campaign text check (length(campaign) <= 80),
  content text check (length(content) <= 80),
  created_at timestamptz not null default now()
);
create index ad_landings_created_at on public.ad_landings (created_at);
alter table public.ad_landings enable row level security;

-- The ad a rider came from, saved when they finish signing up. Removed with their account.
create table public.signup_sources (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  source text not null check (length(source) <= 80),
  medium text check (length(medium) <= 80),
  campaign text check (length(campaign) <= 80),
  content text check (length(content) <= 80),
  created_at timestamptz not null default now()
);
create index signup_sources_created_at on public.signup_sources (created_at);
alter table public.signup_sources enable row level security;

revoke all on public.ad_landings, public.signup_sources from anon, authenticated;

-- Visit counts are only needed for a while: drop rows older than 13 months.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('purge-ad-landings', '30 21 * * *', $q$delete from public.ad_landings where created_at < now() - interval '13 months'$q$);
  end if;
end;
$$;
