-- SwipeDine database. The app never writes to tables directly:
-- every change goes through a function below, which checks who is asking.
--
-- How it works: you add friends by username. Everyone has their own filters and swipes whenever they like.
-- A swipe counts for 24 hours, with every friend. When you and a friend both say yes to a place, it's a match.
-- When you both agree on a match, dinner is set.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  photo int,  -- goes up with each new picture; empty means no picture
  loc jsonb not null default '{"town": "New Haven", "lat": 41.308, "lng": -72.928}',
  filters jsonb not null default '{"mode": "me", "radius": 15, "max": 4, "cuisines": [], "area": null, "friend": null}',
  created_at timestamptz not null default now()
);

-- Small square pictures. Kept apart from profiles so only friends can load them.
create table public.pictures (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  jpeg text not null check (left(jpeg, 4) = '/9j/' and length(jpeg) < 120000)
);

-- One row per pair of people. The smaller ID always goes first.
create table public.friendships (
  a uuid not null references public.profiles (id) on delete cascade,
  b uuid not null references public.profiles (id) on delete cascade,
  asked_by uuid not null,
  accepted boolean not null default false,
  at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
create index on public.friendships (b);

create table public.blocks (
  blocker uuid not null references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  reported boolean not null default false,  -- look at these in the Supabase dashboard
  at timestamptz not null default now(),
  primary key (blocker, blocked)
);

create table public.restaurants (
  id bigint generated always as identity primary key,
  name text not null,
  cuisine text not null,
  town text not null,
  lat double precision not null,
  lng double precision not null,
  price int check (price between 1 and 4),  -- empty when unknown
  vibe text,
  menu jsonb not null default '[]',
  address text,
  serves_alcohol boolean,  -- empty when unknown
  website text,
  photo_url text,        -- only photos you have permission to use
  google_place_id text,  -- Google lets you store this ID, but not its photos
  source text not null default 'sample',
  source_id text unique  -- the Overture ID, so the notebook can update a place instead of copying it
);
create index on public.restaurants (lat, lng);

create table public.swipes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  restaurant_id bigint not null references public.restaurants (id) on delete cascade,
  liked boolean not null,
  at timestamptz not null default clock_timestamp(),
  primary key (user_id, restaurant_id)
);
create index on public.swipes (user_id, at);

create table public.matches (
  id bigint generated always as identity primary key,
  a uuid not null references public.profiles (id) on delete cascade,
  b uuid not null references public.profiles (id) on delete cascade,
  restaurant_id bigint not null references public.restaurants (id) on delete cascade,
  yes uuid[] not null default '{}',  -- who has agreed to go
  at timestamptz not null default clock_timestamp(),
  set_at timestamptz,                -- filled in once both agree
  check (a < b)
);
create index on public.matches (a, b);
create index on public.matches (b);

-- One counter per person. It goes up when a friend does something they should see, which wakes their phone.
create table public.wakes (user_id uuid primary key references public.profiles (id) on delete cascade, rev int not null default 0);

create table public.photo_budget (day date primary key, used int not null);

-- Who can read what. Nobody can read swipes, so friends never see what you passed on.
alter table public.profiles enable row level security;
alter table public.pictures enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.restaurants enable row level security;
alter table public.swipes enable row level security;
alter table public.matches enable row level security;
alter table public.wakes enable row level security;
alter table public.photo_budget enable row level security;

create policy "signed-in people see restaurants" on public.restaurants for select to authenticated using (true);
create policy "own counter" on public.wakes for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.profiles, public.pictures, public.friendships, public.blocks, public.restaurants, public.swipes,
  public.matches, public.wakes, public.photo_budget from anon, authenticated;
grant select on public.restaurants, public.wakes to authenticated;
grant all on public.restaurants, public.photo_budget to service_role;

-- A profile is made for each new account, with a starter username like sam4821.
create function public.add_profile(p_id uuid, p_name text) returns void language plpgsql security definer set search_path = '' as $$
declare v_name text := left(coalesce(nullif(trim(p_name), ''), 'Someone'), 40);
  base text := left(regexp_replace(lower(v_name), '[^a-z0-9]', '', 'g'), 12);
begin
  if base = '' then base := 'diner'; end if;
  loop
    begin
      insert into public.profiles (id, name, username) values (p_id, v_name, base || (1000 + floor(random() * 9000))::int);
      exit;
    exception when unique_violation then
      if exists (select 1 from public.profiles where id = p_id) then exit; end if;
    end;
  end loop;
  insert into public.wakes (user_id) values (p_id) on conflict do nothing;
end $$;
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.add_profile(new.id, new.raw_user_meta_data ->> 'name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Covers accounts made before this file was run.
select public.add_profile(id, raw_user_meta_data ->> 'name') from auth.users;

-- Straight-line miles between two points.
create function public.miles(a_lat float8, a_lng float8, b_lat float8, b_lng float8) returns float8
language sql immutable set search_path = '' as $$
  select sqrt(power((a_lat - b_lat) * 69.0, 2) + power((a_lng - b_lng) * 69.17 * cos(radians((a_lat + b_lat) / 2)), 2))
$$;

create function public.clean_loc(p jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if p is null or (p ->> 'lat')::float8 not between -90 and 90 or (p ->> 'lng')::float8 not between -180 and 180
     or p ->> 'lat' is null or p ->> 'lng' is null then
    raise exception 'Choose a starting point.';
  end if;
  return jsonb_build_object('town', left(coalesce(p ->> 'town', ''), 60),
    'lat', (p ->> 'lat')::float8, 'lng', (p ->> 'lng')::float8);
end $$;

-- Private helper: the caller's profile.
create function public.me() returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then raise exception 'Log in first.'; end if;
  return p;
end $$;

-- Private helper: the caller's friends.
create function public.friend_ids() returns setof uuid language sql stable security definer set search_path = '' as $$
  select case when a = auth.uid() then b else a end from public.friendships where accepted and auth.uid() in (a, b)
$$;

-- Private helper: makes changes between friends happen one at a time, so two swipes at the same moment still match.
create function public.lock_friends() returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform 1 from public.friendships where auth.uid() in (a, b) order by a, b for update;
end $$;

create function public.wake(p_user uuid) returns void language sql security definer set search_path = '' as $$
  update public.wakes set rev = rev + 1 where user_id = p_user
$$;

-- Everything the app shows one person.
create function public.get_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.profiles := public.me();
begin
  return jsonb_build_object(
    'me', jsonb_build_object('id', m.id, 'name', m.name, 'username', m.username, 'photo', m.photo),
    'loc', m.loc, 'filters', m.filters,
    'saved', (select count(*) from public.swipes where user_id = m.id and at > now() - interval '24 hours'),
    'friends', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username, 'photo', p.photo, 'loc', p.loc)
        order by lower(p.name), p.id), '[]') from public.profiles p where p.id in (select public.friend_ids())),
    'asks', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username, 'photo', p.photo) order by f.at), '[]')
      from public.friendships f join public.profiles p on p.id = f.asked_by where not f.accepted and m.id in (f.a, f.b) and f.asked_by <> m.id),
    'sent', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username, 'photo', null) order by f.at), '[]')
      from public.friendships f join public.profiles p on p.id = case when f.a = m.id then f.b else f.a end where not f.accepted and f.asked_by = m.id),
    'matches', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'restaurant', x.restaurant_id, 'at', x.at,
        'friend', case when x.a = m.id then x.b else x.a end, 'mine', m.id = any (x.yes),
        'theirs', case when x.a = m.id then x.b else x.a end = any (x.yes), 'set', x.set_at is not null) order by x.at desc, x.id desc), '[]')
      from public.matches x where m.id in (x.a, x.b) and x.at > now() - interval '24 hours'
        and case when x.a = m.id then x.b else x.a end in (select public.friend_ids())));
end $$;

-- Profile ---------------------------------------------------------------

create function public.save_profile(p_name text, p_username text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me(); n text := trim(p_name); u text := lower(trim(leading '@' from trim(p_username)));
begin
  if n is null or char_length(n) not between 1 and 40 then raise exception 'Add your name.'; end if;
  if u is null or u !~ '^[a-z0-9_]{3,20}$' then raise exception 'Usernames need 3 to 20 letters, numbers or underscores.'; end if;
  begin
    update public.profiles set name = n, username = u where id = m.id;
  exception when unique_violation then raise exception 'That username is taken.'; end;
  perform public.wake(f) from public.friend_ids() f;
  return public.get_state();
end $$;

create function public.save_picture(p_jpeg text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me();
begin
  if p_jpeg is null then
    delete from public.pictures where user_id = m.id;
    update public.profiles set photo = null where id = m.id;
  else
    if left(p_jpeg, 4) <> '/9j/' or length(p_jpeg) >= 120000 then raise exception 'That picture didn''t work. Try another one.'; end if;
    insert into public.pictures (user_id, jpeg) values (m.id, p_jpeg) on conflict (user_id) do update set jpeg = excluded.jpeg;
    update public.profiles set photo = floor(extract(epoch from clock_timestamp()))::int where id = m.id;
  end if;
  perform public.wake(f) from public.friend_ids() f;
  return public.get_state();
end $$;

-- You can load your own picture, a friend's, and that of someone who asked to be your friend.
create function public.get_picture(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select jpeg from public.pictures where user_id = p_user and (p_user = auth.uid() or exists (
    select 1 from public.friendships f where auth.uid() in (f.a, f.b) and p_user in (f.a, f.b) and (f.accepted or f.asked_by = p_user)))
$$;

create function public.save_search(p_loc jsonb, p_filters jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me(); v_mode text := p_filters ->> 'mode';
begin
  if v_mode is null or v_mode not in ('me', 'mid', 'area') then raise exception 'Choose where to look.'; end if;
  if jsonb_typeof(coalesce(p_filters -> 'cuisines', '[]')) <> 'array' or jsonb_array_length(coalesce(p_filters -> 'cuisines', '[]')) > 50 then
    raise exception 'Choose fewer cuisines.'; end if;
  update public.profiles set loc = public.clean_loc(p_loc), filters = jsonb_build_object('mode', v_mode,
    'radius', least(greatest(coalesce((p_filters ->> 'radius')::float8, 15), 1), 100),
    'max', least(greatest(coalesce((p_filters ->> 'max')::int, 4), 1), 4),
    'cuisines', coalesce(p_filters -> 'cuisines', '[]'),
    'area', case when v_mode = 'area' then public.clean_loc(p_filters -> 'area') end,
    'friend', case when v_mode = 'mid' then p_filters -> 'friend' end) where id = m.id;
  return public.get_state();
end $$;

-- Swiping ---------------------------------------------------------------

-- The next cards for the caller, using only the caller's own filters.
-- Places your friends already like tend to come sooner, so matches happen faster.
create function public.feed(p_skip bigint[] default '{}') returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare m public.profiles := public.me(); c jsonb := m.loc; ol jsonb; friends uuid[] := array(select public.friend_ids());
  rad float8 := (m.filters ->> 'radius')::float8; cu text[]; la float8; ln float8;
begin
  if m.filters ->> 'mode' = 'area' then c := m.filters -> 'area';
  elsif m.filters ->> 'mode' = 'mid' then
    select loc into ol from public.profiles where id::text = m.filters ->> 'friend' and id = any (friends);
    if ol is not null then
      c := jsonb_build_object('lat', ((m.loc ->> 'lat')::float8 + (ol ->> 'lat')::float8) / 2,
                              'lng', ((m.loc ->> 'lng')::float8 + (ol ->> 'lng')::float8) / 2);
    end if;
  end if;
  la := (c ->> 'lat')::float8; ln := (c ->> 'lng')::float8;
  cu := array(select jsonb_array_elements_text(m.filters -> 'cuisines'));
  return (select coalesce(jsonb_agg(id), '[]') from (
    select r.id from public.restaurants r
    where (r.price is null or r.price <= (m.filters ->> 'max')::int)
      and (cardinality(cu) = 0 or r.cuisine = any (cu))
      and r.lat between la - rad / 69.0 and la + rad / 69.0
      and public.miles(r.lat, r.lng, la, ln) <= rad
      and not r.id = any (coalesce(p_skip, '{}'))
      and not exists (select 1 from public.swipes s where s.user_id = m.id and s.restaurant_id = r.id and s.at > now() - interval '24 hours')
    order by random() * case when exists (select 1 from public.swipes s where s.user_id = any (friends) and s.restaurant_id = r.id
      and s.liked and s.at > now() - interval '24 hours') then 0.4 else 1 end
    limit 15) f);
end $$;

-- Private helper: turns likes shared with friends into matches, and wakes those friends.
create function public.find_matches() returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); f uuid;
begin
  for f in
    with made as (
      insert into public.matches (a, b, restaurant_id)
      select least(u, t.user_id), greatest(u, t.user_id), s.restaurant_id
      from public.swipes s join public.swipes t on t.restaurant_id = s.restaurant_id and t.user_id in (select public.friend_ids())
      where s.user_id = u and s.liked and t.liked
        and s.at > now() - interval '24 hours' and t.at > now() - interval '24 hours'
        and not exists (select 1 from public.matches x where x.restaurant_id = s.restaurant_id
          and x.a = least(u, t.user_id) and x.b = greatest(u, t.user_id) and x.at > now() - interval '24 hours')
      returning a, b)
    select distinct case when a = u then b else a end from made
  loop perform public.wake(f); end loop;
end $$;

create function public.swipe(p_restaurant bigint, p_liked boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me();
begin
  perform public.lock_friends();
  delete from public.swipes where user_id = m.id and at <= now() - interval '24 hours';
  insert into public.swipes (user_id, restaurant_id, liked) values (m.id, p_restaurant, p_liked)
    on conflict (user_id, restaurant_id) do nothing;
  if p_liked then perform public.find_matches(); end if;
  return public.get_state();
end $$;

create function public.undo_swipe() returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me(); v bigint;
begin
  perform public.lock_friends();
  select restaurant_id into v from public.swipes where user_id = m.id order by at desc limit 1;
  if exists (select 1 from public.matches where restaurant_id = v and m.id in (a, b) and at > now() - interval '24 hours') then
    raise exception 'You already matched on that one.'; end if;
  delete from public.swipes where user_id = m.id and restaurant_id = v;
  return public.get_state();
end $$;

-- Forgets the caller's swipes and any matches not yet agreed. Dinners that are set stay.
create function public.reset_swipes() returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me();
begin
  perform public.lock_friends();
  delete from public.swipes where user_id = m.id;
  delete from public.matches where m.id in (a, b) and set_at is null;
  perform public.wake(f) from public.friend_ids() f;
  return public.get_state();
end $$;

create function public.agree(p_match bigint, p_ok boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me(); x public.matches; o uuid;
begin
  perform public.lock_friends();
  select * into x from public.matches where id = p_match and m.id in (a, b) and at > now() - interval '24 hours' for update;
  o := case when x.a = m.id then x.b else x.a end;
  if x.id is null or o not in (select public.friend_ids()) then raise exception 'That match has expired.'; end if;
  if x.set_at is null then
    update public.matches set yes = case when p_ok then array(select distinct unnest(yes || m.id)) else array_remove(yes, m.id) end
      where id = x.id returning * into x;
    if cardinality(x.yes) = 2 then update public.matches set set_at = now() where id = x.id; end if;
    perform public.wake(o);
  end if;
  return public.get_state();
end $$;

-- Dinners you and one friend have agreed on.
create function public.dinners_with(p_friend uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'at', x.set_at, 'restaurant', x.restaurant_id) order by x.set_at desc), '[]')
  from (select * from public.matches where set_at is not null and a = least(auth.uid(), p_friend) and b = greatest(auth.uid(), p_friend)
    order by set_at desc limit 50) x
$$;

-- Friends ---------------------------------------------------------------

-- Asks someone to be friends, or accepts if they already asked. Needs their exact username, so nobody can browse people.
create function public.add_friend(p_username text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me(); o uuid; f public.friendships;
begin
  select id into o from public.profiles where username = lower(trim(leading '@' from trim(p_username)));
  if o = m.id then raise exception 'That''s you. Enter a friend''s username.'; end if;
  if o is null or exists (select 1 from public.blocks where blocker = o and blocked = m.id) then
    raise exception 'No one has that username. Check the spelling.'; end if;
  delete from public.blocks where blocker = m.id and blocked = o;
  if (select count(*) from public.friendships where asked_by = m.id and not accepted) >= 50 then
    raise exception 'You have a lot of requests waiting. Try again once some are answered.'; end if;
  insert into public.friendships (a, b, asked_by) values (least(m.id, o), greatest(m.id, o), m.id) on conflict do nothing;
  select * into f from public.friendships where a = least(m.id, o) and b = greatest(m.id, o) for update;
  if f.accepted then raise exception 'You''re already friends.'; end if;
  if f.asked_by = o then return public.answer_friend(o, true); end if;
  perform public.wake(o);
  return public.get_state();
end $$;

create function public.answer_friend(p_user uuid, p_ok boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me();
begin
  perform public.lock_friends();
  if p_ok then
    update public.friendships set accepted = true, at = now()
      where a = least(m.id, p_user) and b = greatest(m.id, p_user) and asked_by = p_user and not accepted;
    if not found then raise exception 'That request is no longer there.'; end if;
    perform public.find_matches();
  else
    delete from public.friendships where a = least(m.id, p_user) and b = greatest(m.id, p_user) and asked_by = p_user and not accepted;
  end if;
  perform public.wake(p_user);
  return public.get_state();
end $$;

-- Ends a friendship, or takes back a request.
create function public.remove_friend(p_user uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me();
begin
  perform public.lock_friends();
  delete from public.friendships where a = least(m.id, p_user) and b = greatest(m.id, p_user);
  delete from public.matches where a = least(m.id, p_user) and b = greatest(m.id, p_user) and set_at is null;
  perform public.wake(p_user);
  return public.get_state();
end $$;

-- A blocked person can't find you or ask again. Adding them yourself undoes it.
create function public.block_user(p_user uuid, p_report boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.profiles := public.me();
begin
  if p_user = m.id then raise exception 'You can''t block yourself.'; end if;
  insert into public.blocks (blocker, blocked, reported) values (m.id, p_user, coalesce(p_report, false))
    on conflict (blocker, blocked) do update set reported = public.blocks.reported or excluded.reported;
  return public.remove_friend(p_user);
end $$;

-- Apple requires apps with accounts to offer this.
create function public.delete_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.wake(f) from public.friend_ids() f;
  delete from auth.users where id = auth.uid();
end $$;

-- Counts Google photo loads so a busy day can't run up a bill.
create function public.take_photo_slot(p_cap int) returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.photo_budget as b (day, used) values (current_date, 1)
    on conflict (day) do update set used = b.used + 1 where b.used < p_cap returning used into n;
  return n is not null and n <= p_cap;
end $$;

-- Only signed-in people can call the app's functions; helpers stay private.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.get_state(), public.save_profile(text, text), public.save_picture(text), public.get_picture(uuid),
  public.save_search(jsonb, jsonb), public.feed(bigint[]), public.swipe(bigint, boolean), public.undo_swipe(), public.reset_swipes(),
  public.agree(bigint, boolean), public.dinners_with(uuid), public.add_friend(text), public.answer_friend(uuid, boolean),
  public.remove_friend(uuid), public.block_user(uuid, boolean), public.delete_account() to authenticated;
grant execute on function public.take_photo_slot(int) to service_role;

alter publication supabase_realtime add table public.wakes;
