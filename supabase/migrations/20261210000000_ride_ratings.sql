-- Ride ratings: after a confirmed ride, each rider says whether they actually shared it and,
-- if they did, gives the other rider a thumbs up or down with optional tags and a private
-- comment for the admins. Other riders see "Shared N rides · N 👍" once someone has two
-- ratings, and a rating only counts once both riders have rated or 7 days have passed.
--
-- Safe to run more than once (Supabase SQL editor, any device).

-- When the "How was your ride?" notification went out, so each ride is asked about once.
alter table public.match_requests add column if not exists rating_reminded_at timestamptz;

create table if not exists public.ride_ratings (
  id uuid primary key default gen_random_uuid(),
  -- Kept when the ride itself is cleaned up after 7 days; the rating stays.
  request_id uuid references public.match_requests (id) on delete set null,
  rater_id uuid not null references public.profiles (id) on delete cascade,
  rated_id uuid not null references public.profiles (id) on delete cascade,
  -- Did they share the ride: yes, no, or the other rider didn't show up.
  shared text not null check (shared in ('yes', 'no', 'no_show')),
  -- Only for shared rides.
  thumbs_up boolean,
  tags text[] not null default '{}',
  -- Seen only by the admins, never by other riders.
  comment text check (char_length(comment) <= 500),
  -- The ride's pickup time: ratings are revealed 7 days after it at the latest.
  ride_at timestamptz not null,
  created_at timestamptz not null default now(),
  check ((shared = 'yes') = (thumbs_up is not null)),
  check (rater_id <> rated_id)
);

create unique index if not exists ride_ratings_once_idx on public.ride_ratings (request_id, rater_id);
create index if not exists ride_ratings_rated_idx on public.ride_ratings (rated_id);

alter table public.ride_ratings enable row level security;
revoke all on public.ride_ratings from anon, authenticated;
-- No policies: riders rate through submit_rating() and see only summaries.

-- The tags a rider can pick, in the order they're shown.
create or replace function public.rating_tags() returns text[]
language sql immutable as $$
  select array['On time', 'Friendly', 'Paid fair share', 'Easy to find']
$$;

-- Confirmed rides of the signed-in rider whose pickup has passed (last 7 days) and that
-- they haven't rated yet. Newest first.
create or replace function public.rides_to_rate()
returns table (
  request_id uuid,
  partner_first_name text,
  partner_photo_url text,
  pickup_at timestamptz,
  direction text,
  airport_iata text
)
language sql stable security definer set search_path = '' as $$
  select
    r.id,
    split_part(p.full_name, ' ', 1),
    p.photo_url,
    public.ride_pickup_time(r),
    mine.direction,
    mine.airport_iata
  from public.match_requests r
  join public.trips mine on mine.id = case when r.from_user_id = auth.uid() then r.from_trip_id else r.to_trip_id end
  join public.profiles p on p.id = case when r.from_user_id = auth.uid() then r.to_user_id else r.from_user_id end
  where auth.uid() in (r.from_user_id, r.to_user_id)
    and r.status = 'confirmed'
    and public.ride_pickup_time(r) <= now()
    and public.ride_pickup_time(r) > now() - interval '7 days'
    and not exists (select 1 from public.ride_ratings x where x.request_id = r.id and x.rater_id = auth.uid())
  order by 4 desc
$$;

revoke execute on function public.rides_to_rate() from public, anon;
grant execute on function public.rides_to_rate() to authenticated;

-- Rate the other rider on a confirmed ride, once, from pickup time until 7 days after.
create or replace function public.submit_rating(
  p_request_id uuid,
  p_shared text,
  p_thumbs_up boolean default null,
  p_tags text[] default '{}',
  p_comment text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.match_requests;
  pickup timestamptz;
  tags text[];
  note text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  select * into r from public.match_requests
  where id = p_request_id and auth.uid() in (from_user_id, to_user_id) and status = 'confirmed';
  if not found then raise exception 'ride not found'; end if;

  pickup := public.ride_pickup_time(r);
  if pickup > now() then raise exception 'you can rate after the ride'; end if;
  if pickup <= now() - interval '7 days' then raise exception 'too late to rate this ride'; end if;

  if p_shared not in ('yes', 'no', 'no_show') then raise exception 'choose if you shared the ride'; end if;
  if p_shared = 'yes' and p_thumbs_up is null then raise exception 'choose thumbs up or down'; end if;
  if char_length(coalesce(note, '')) > 500 then raise exception 'keep the note under 500 characters'; end if;

  -- Tags only go with a thumbs up, and only the known ones, each once.
  select coalesce(array_agg(t order by array_position(public.rating_tags(), t)), '{}') into tags
  from (select distinct t from unnest(coalesce(p_tags, '{}')) t where t = any (public.rating_tags())) s;
  if p_shared <> 'yes' or not p_thumbs_up then tags := '{}'; end if;

  insert into public.ride_ratings (request_id, rater_id, rated_id, shared, thumbs_up, tags, comment, ride_at)
  values (
    r.id, auth.uid(),
    case when r.from_user_id = auth.uid() then r.to_user_id else r.from_user_id end,
    p_shared,
    case when p_shared = 'yes' then p_thumbs_up end,
    tags, note, pickup)
  on conflict (request_id, rater_id) do nothing;
  if not found then raise exception 'you already rated this ride'; end if;
end;
$$;

revoke execute on function public.submit_rating(uuid, text, boolean, text[], text) from public, anon;
grant execute on function public.submit_rating(uuid, text, boolean, text[], text) to authenticated;

-- A rider's shared rides, thumbs up and top tags, counting only revealed ratings: both
-- riders have rated that ride, or 7 days have passed since it.
create or replace function public.rating_stats(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with revealed as (
    select x.* from public.ride_ratings x
    where x.rated_id = p_user and x.shared = 'yes'
      and (
        x.ride_at <= now() - interval '7 days'
        or exists (select 1 from public.ride_ratings y where y.request_id = x.request_id and y.rater_id = x.rated_id)
      )
  )
  select jsonb_build_object(
    'rides', (select count(*) from revealed),
    'up', (select count(*) from revealed where thumbs_up),
    'tags', (
      select coalesce(jsonb_agg(tag order by n desc, array_position(public.rating_tags(), tag)), '[]'::jsonb)
      from (
        select t as tag, count(*) as n from revealed, unnest(revealed.tags) t
        where revealed.thumbs_up group by t
        order by n desc, array_position(public.rating_tags(), t) limit 2
      ) s
    ))
$$;

revoke execute on function public.rating_stats(uuid) from public, anon, authenticated;

-- Ratings shown on match cards: only for riders with at least 2 revealed ratings.
create or replace function public.trip_ratings(p_trip_ids uuid[])
returns table (trip_id uuid, rides int, up int, tags text[])
language sql stable security definer set search_path = '' as $$
  select t.id, (s ->> 'rides')::int, (s ->> 'up')::int, array(select jsonb_array_elements_text(s -> 'tags'))
  from public.trips t
  cross join lateral public.rating_stats(t.user_id) s
  where t.id = any (p_trip_ids[1:50])
    and auth.uid() is not null
    and (s ->> 'rides')::int >= 2
$$;

revoke execute on function public.trip_ratings(uuid[]) from public, anon;
grant execute on function public.trip_ratings(uuid[]) to authenticated;

-- The signed-in rider's own ratings, for their profile.
create or replace function public.my_rating_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.rating_stats(auth.uid()) where auth.uid() is not null
$$;

revoke execute on function public.my_rating_stats() from public, anon;
grant execute on function public.my_rating_stats() to authenticated;

-- About 3 hours after pickup on a confirmed ride, asks each rider who hasn't rated yet how
-- it went. Runs from the safety-reminders job every 5 minutes. Rides more than a day old
-- are not asked about, so turning this on doesn't send a burst for older rides.
create or replace function public.queue_rating_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r public.match_requests;
  n int := 0;
begin
  for r in
    select * from public.match_requests mr
    where mr.status = 'confirmed' and mr.rating_reminded_at is null
      and public.ride_pickup_time(mr) <= now() - interval '3 hours'
      and public.ride_pickup_time(mr) > now() - interval '1 day'
    for update skip locked
  loop
    if not exists (select 1 from public.ride_ratings x where x.request_id = r.id and x.rater_id = r.from_user_id) then
      perform public.notify(
        r.from_user_id,
        'How was your ride with ' || public.first_name(r.to_user_id) || '?',
        'Tell us if you shared the ride. It takes 10 seconds and helps riders trust each other.',
        '/rate/' || r.id,
        'rate-' || r.id);
    end if;
    if not exists (select 1 from public.ride_ratings x where x.request_id = r.id and x.rater_id = r.to_user_id) then
      perform public.notify(
        r.to_user_id,
        'How was your ride with ' || public.first_name(r.from_user_id) || '?',
        'Tell us if you shared the ride. It takes 10 seconds and helps riders trust each other.',
        '/rate/' || r.id,
        'rate-' || r.id);
    end if;
    update public.match_requests set rating_reminded_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function public.queue_rating_reminders() from public, anon, authenticated;
