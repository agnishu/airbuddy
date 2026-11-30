-- Notifications: phone (web push) alerts for ride requests, replies, chat
-- messages, confirmed rides, bookings, cancellations and new matches.
--
-- Database triggers write each alert to public.notifications (an outbox).
-- The server sends them with web push right after the action that caused
-- them, and marks them sent. Only the server reads either table.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
-- No policies: riders change their own devices through the functions below.

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null default '',
  url text not null default '/trips',
  -- Alerts with the same tag replace each other on the phone (one per chat, one per trip).
  tag text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notifications_unsent_idx on public.notifications (id) where sent_at is null;
create index notifications_user_tag_idx on public.notifications (user_id, tag, created_at);
alter table public.notifications enable row level security;
-- No policies: only the service role touches this table.

-- A device (browser) signs up for alerts. The same browser moves to whoever logs in on it.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'invalid subscription';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

create function public.delete_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
revoke execute on function public.delete_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;

-- The server takes a batch of unsent alerts to deliver. Alerts older than an hour are dropped.
create function public.claim_notifications(p_limit int default 100)
returns setof public.notifications
language sql security definer set search_path = '' as $$
  update public.notifications n set sent_at = now()
  where n.id in (
    select id from public.notifications
    where sent_at is null and created_at > now() - interval '1 hour'
    order by id
    limit p_limit
    for update skip locked
  )
  returning n.*;
$$;
revoke execute on function public.claim_notifications(int) from public, anon, authenticated;

-- Helpers ---------------------------------------------------------------------

create function public.first_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(split_part(full_name, ' ', 1), ''), 'Your ride buddy') from public.profiles where id = p_user
$$;

create function public.notify(p_user uuid, p_title text, p_body text, p_url text, p_tag text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, title, body, url, tag)
  values (p_user, left(p_title, 120), left(p_body, 200), p_url, p_tag)
$$;

revoke execute on function public.first_name(uuid) from public, anon, authenticated;
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;

-- Requests, replies, confirmations, bookings and cancellations -----------------

create function public.notify_new_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  airport text := (select airport_iata from public.trips where id = new.to_trip_id);
begin
  perform public.notify(
    new.to_user_id,
    public.first_name(new.from_user_id) || ' wants to share a ride',
    'For your trip ' || coalesce('at ' || airport, '') || '. Tap to accept or decline.',
    '/trips/' || new.to_trip_id,
    'trip-' || new.to_trip_id
  );
  return null;
end;
$$;

create trigger match_requests_notify_insert
  after insert on public.match_requests
  for each row execute function public.notify_new_request();

-- Runs at the end of the transaction, so a cancellation sees the trips already back in matching.
create function public.notify_request_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  other uuid;
  other_trip uuid;
begin
  if new.status is distinct from old.status then
    if old.status = 'pending' and new.status = 'accepted' then
      perform public.notify(new.from_user_id, public.first_name(new.to_user_id) || ' accepted your request',
        'Say hi and agree where to meet.', '/chat/' || new.id, 'chat-' || new.id);
    elsif old.status = 'pending' and new.status = 'declined' then
      perform public.notify(new.from_user_id, public.first_name(new.to_user_id) || ' can''t share this time',
        'Your trip is still open. Check your other matches.', '/trips/' || new.from_trip_id, 'trip-' || new.from_trip_id);
    elsif new.status = 'confirmed' then
      other := case when actor = new.from_user_id then new.to_user_id else new.from_user_id end;
      perform public.notify(other, 'Ride confirmed with ' || public.first_name(case when other = new.from_user_id then new.to_user_id else new.from_user_id end),
        'Your ride plan was accepted. Decide who books the cab.', '/chat/' || new.id, 'chat-' || new.id);
    elsif new.status = 'cancelled' and old.status in ('accepted', 'confirmed') then
      foreach other in array array[new.from_user_id, new.to_user_id] loop
        continue when other = actor;
        other_trip := case when other = new.from_user_id then new.from_trip_id else new.to_trip_id end;
        -- Skipped when this rider's trip just got confirmed with someone else.
        continue when (select status from public.trips where id = other_trip) = 'matched';
        perform public.notify(other,
          case when actor is null then 'Your shared ride was cancelled'
               else public.first_name(actor) || ' cancelled the shared ride' end,
          'Your trip is back in matching, so you can find another buddy.', '/trips/' || other_trip, 'trip-' || other_trip);
      end loop;
    end if;
  elsif new.booked_at is not null and new.booked_at is distinct from old.booked_at and new.booker_id is not null then
    other := case when new.booker_id = new.from_user_id then new.to_user_id else new.from_user_id end;
    perform public.notify(other, public.first_name(new.booker_id) || ' booked the cab',
      'Open the chat for the trip link and driver details.', '/chat/' || new.id, 'chat-' || new.id);
  end if;
  return null;
end;
$$;

create constraint trigger match_requests_notify_update
  after update on public.match_requests
  deferrable initially deferred
  for each row execute function public.notify_request_change();

-- Chat messages and ride plans --------------------------------------------------

create function public.notify_new_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  req public.match_requests;
  recipient uuid;
begin
  select * into req from public.match_requests where id = new.request_id;
  recipient := case when new.sender_id = req.from_user_id then req.to_user_id else req.from_user_id end;
  if new.kind = 'plan' then
    perform public.notify(recipient, public.first_name(new.sender_id) || ' proposed a ride plan',
      'Check the pickup point and time, then accept it.', '/chat/' || req.id, 'chat-' || req.id);
  -- One alert a minute per chat is enough; the rest arrive while the rider reads it.
  elsif not exists (
    select 1 from public.notifications
    where user_id = recipient and tag = 'chat-' || req.id and created_at > now() - interval '1 minute'
  ) then
    perform public.notify(recipient, public.first_name(new.sender_id), new.body, '/chat/' || req.id, 'chat-' || req.id);
  end if;
  return null;
end;
$$;

create trigger messages_notify_insert
  after insert on public.messages
  for each row execute function public.notify_new_message();

-- New matches -----------------------------------------------------------------

-- Whether two open trips could share a cab. Mirrors the rules in find_matches().
create function public.trips_can_share(a public.trips, b public.trips) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  a_gender text := (select gender from public.profiles where id = a.user_id);
  b_gender text := (select gender from public.profiles where id = b.user_id);
begin
  return a.id <> b.id and a.user_id <> b.user_id
    and a.status = 'open' and b.status = 'open'
    and a.direction = b.direction and a.airport_iata = b.airport_iata
    and b.ride_time between a.ride_time - interval '1 hour' and a.ride_time + interval '1 hour'
    and extensions.st_dwithin(a.location, b.location, 2000)
    and public.fits_in_cab(a, b)
    and not exists (select 1 from public.profiles p where p.id in (a.user_id, b.user_id) and p.paused)
    and (not (a.same_gender_only or b.same_gender_only)
         or (a_gender is not null and a_gender = b_gender and a_gender <> 'undisclosed'))
    and not exists (
      select 1 from public.blocks bl
      where (bl.blocker_id = a.user_id and bl.blocked_id = b.user_id)
         or (bl.blocker_id = b.user_id and bl.blocked_id = a.user_id)
    );
end;
$$;
revoke execute on function public.trips_can_share(public.trips, public.trips) from public, anon, authenticated;

-- Riders already waiting hear about a new trip that matches theirs (at most once every 30 minutes per trip).
create function public.notify_new_match() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.trips;
begin
  for o in
    select * from public.trips t
    where t.status = 'open' and t.airport_iata = new.airport_iata and t.direction = new.direction
      and t.ride_time between new.ride_time - interval '1 hour' and new.ride_time + interval '1 hour'
      and extensions.st_dwithin(t.location, new.location, 2000)
  loop
    continue when not public.trips_can_share(o, new);
    continue when exists (
      select 1 from public.notifications
      where user_id = o.user_id and tag = 'match-' || o.id and created_at > now() - interval '30 minutes'
    );
    perform public.notify(o.user_id, 'New ride buddy for your trip at ' || o.airport_iata,
      public.first_name(new.user_id) || ' is nearby and travelling around the same time.', '/trips/' || o.id, 'match-' || o.id);
  end loop;
  return null;
end;
$$;

create trigger trips_notify_new_match
  after insert on public.trips
  for each row execute function public.notify_new_match();

-- Cleanup ---------------------------------------------------------------------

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
  return deleted;
end;
$$;

revoke execute on function public.purge_old_trips() from public, anon, authenticated;
