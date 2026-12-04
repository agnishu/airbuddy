-- Riders can't forge server-only trip fields, can't flood the map with trips, and matching
-- uses a rounded location. Run with: npm run test:db
\set ON_ERROR_STOP on

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end;
$$;

-- The error a statement raises, or null when it succeeds.
create function pg_temp.error_of(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end;
$$;
grant execute on function pg_temp.error_of(text) to authenticated;

-- A trip for Asha, `days` from now, at a point `north` degrees north of Indiranagar.
create function pg_temp.add_trip(days int, north numeric default 0, extra text default '') returns text language sql as $$
  select pg_temp.error_of(format(
    'insert into trips (user_id, direction, flight_number, flight_date, airport_iata, flight_time, ride_time, address, area, location%s)
     values (auth.uid(), ''to_airport'', ''6E1'', (now() + interval ''%s days'')::date, ''BLR'',
             now() + interval ''%s days'' + interval ''3 hours'', now() + interval ''%s days'', ''a'', ''Indiranagar'',
             ''SRID=4326;POINT(77.6412 %s)''%s)',
    case when extra = '' then '' else ', ' || split_part(extra, '=', 1) end,
    days, days, days, 12.9789 + north,
    case when extra = '' then '' else ', ' || split_part(extra, '=', 2) end));
$$;
grant execute on function pg_temp.add_trip(int, numeric, text) to authenticated;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"full_name": "Asha Rao", "avatar_url": "https://lh3.googleusercontent.com/a/x"}');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';

-- Server-only fields are reset on a rider's own insert, even straight through the API.
select pg_temp.check(pg_temp.add_trip(1, 0, 'boarding_pass_verified_at=now()') is null, 'a rider can still add a trip');
select pg_temp.check(pg_temp.add_trip(1, 0, 'status=''matched''') is null, 'a rider can add a second trip');
reset role;
select pg_temp.check((select count(*) from trips where boarding_pass_verified_at is not null) = 0,
  'a rider can''t give their own trip the boarding pass badge');
select pg_temp.check((select count(*) from trips where status <> 'open') = 0, 'new trips always start open');

-- Matching uses the location rounded to a ~550 m grid.
select pg_temp.check((select bool_and(extensions.st_astext(match_point) = 'POINT(77.64 12.98)') from trips),
  'matching uses the rounded location, not the exact address');

-- Up to 4 upcoming trips at a time.
set role authenticated;
select pg_temp.check(pg_temp.add_trip(2) is null and pg_temp.add_trip(3) is null, 'third and fourth trips are fine');
select pg_temp.check(pg_temp.add_trip(4) like 'You can have up to 4 upcoming trips%', 'a fifth upcoming trip is refused');

-- Cancelling frees a place, but no more than 8 new trips a day.
update trips set status = 'cancelled' where status = 'open';
select pg_temp.check(pg_temp.add_trip(5) is null and pg_temp.add_trip(6) is null and pg_temp.add_trip(7) is null
  and pg_temp.add_trip(8) is null, 'cancelled trips don''t count towards the 4');
update trips set status = 'cancelled' where status = 'open';
select pg_temp.check(pg_temp.add_trip(9) like 'You''ve added a lot of trips today%', 'a ninth trip in a day is refused');

-- Not too far ahead.
reset role;
delete from trips;
set role authenticated;
select pg_temp.check(pg_temp.add_trip(100) = 'Trips can be added up to 90 days ahead.', 'trips more than 90 days ahead are refused');
select pg_temp.check(pg_temp.add_trip(80) is null, 'trips 80 days ahead are fine');
reset role;

-- The server (service role, SQL Editor) is not limited.
select pg_temp.check(pg_temp.add_trip(200) is null, 'support can still add any trip');

-- Address search caps.
select pg_temp.check(use_api_quota('00000000-0000-0000-0000-00000000000a', 'address_search', 2), 'first search is within the limit');
select pg_temp.check(use_api_quota('00000000-0000-0000-0000-00000000000a', 'address_search', 2), 'second search is within the limit');
select pg_temp.check(not use_api_quota('00000000-0000-0000-0000-00000000000a', 'address_search', 2), 'third search is over the limit');
select pg_temp.check(use_api_quota('00000000-0000-0000-0000-00000000000a', 'place_details', 2), 'each kind has its own count');
set role authenticated;
select pg_temp.check(pg_temp.error_of('select use_api_quota(auth.uid(), ''address_search'', 1000000)') like 'permission denied%',
  'riders can''t reset or raise their own quota');
select pg_temp.check(pg_temp.error_of('select count(*) from api_usage') like 'permission denied%', 'riders can''t read the usage table');
reset role;
update api_usage set day = current_date - 8;
select purge_old_trips();
select pg_temp.check((select count(*) from api_usage) = 0, 'old usage counts are cleaned up');
