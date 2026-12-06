-- Safety reports get a review queue: each report remembers its chat and whether it has been
-- reviewed, and only reports from established accounts (over a day old, with a verified mobile
-- number) count towards the automatic pause, so two throwaway accounts can't silence someone.
-- Safe to run before or after the app update. Run once in the Supabase SQL Editor.

alter table public.reports
  add column if not exists request_id uuid references public.match_requests (id) on delete set null,
  add column if not exists status text not null default 'new',
  add column if not exists reviewed_at timestamptz,
  add column if not exists outcome text;
do $$ begin
  alter table public.reports add constraint reports_status_check check (status in ('new', 'done'));
exception when duplicate_object then null;
end $$;
create index if not exists reports_new_idx on public.reports (reported_id) where status = 'new';

-- A rider's report always starts unreviewed, and can only point at a chat between the two riders.
-- Not security definer: it must see who is inserting, and riders can read their own chats.
create or replace function public.reports_guard_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  new.status := 'new';
  new.reviewed_at := null;
  new.outcome := null;
  new.created_at := now();
  if new.request_id is not null and not exists (
    select 1 from public.match_requests m
    where m.id = new.request_id
      and ((m.from_user_id = new.reporter_id and m.to_user_id = new.reported_id)
        or (m.to_user_id = new.reporter_id and m.from_user_id = new.reported_id))
  ) then
    new.request_id := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.reports_guard_insert() from public, anon, authenticated;

drop trigger if exists reports_guard_insert on public.reports;
create trigger reports_guard_insert before insert on public.reports
  for each row execute function public.reports_guard_insert();

-- Two unreviewed reports from different established riders pause an account until it is reviewed.
create or replace function public.pause_after_reports() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (
    select count(distinct r.reporter_id)
    from public.reports r
    join public.profiles rp on rp.id = r.reporter_id
    where r.reported_id = new.reported_id
      and r.status = 'new'
      and rp.created_at < now() - interval '1 day'
      and exists (select 1 from public.phone_logins pl where pl.user_id = r.reporter_id)
  ) >= 2 then
    update public.profiles set paused = true where id = new.reported_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.pause_after_reports() from public, anon, authenticated;
