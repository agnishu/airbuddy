-- One mobile number per account. A number added on Profile by someone who signed up
-- with Google logs in to that same account, so phone and Google reach one account.

create table public.phone_logins (
  phone text primary key check (phone ~ '^[6-9][0-9]{9}$'),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.phone_logins enable row level security;
-- No policies: only the server (service role) reads and writes it.
revoke all on public.phone_logins from anon, authenticated;

-- Accounts that signed up with their number before this table existed.
insert into public.phone_logins (phone, user_id)
select right(raw_user_meta_data ->> 'phone', 10), id
from auth.users
where raw_user_meta_data ->> 'phone' ~ '^\+91[6-9][0-9]{9}$'
on conflict do nothing;
