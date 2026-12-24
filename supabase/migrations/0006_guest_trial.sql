-- Decko AI — guest trial (v3 Sprint 11, ADR-028).
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to re-run. Run 0001–0005 first.
-- Also turn on: Authentication → Sign In / Providers → "Allow anonymous sign-ins".
--
-- Guests are Supabase *anonymous users*: real accounts with no email, so Row
-- Level Security, saving and usage limits work exactly as for everyone else.
-- "Save your work" adds an email + password to the same account, so the decks
-- stay. Guests get a smaller allowance, and all guests together share a daily
-- cap, so a wave of visitors can't run up the AI bill.

-- True when the caller is a guest (anonymous sign-in).
create or replace function public.is_guest()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
$$;

-- Per-guest daily allowance.
create or replace function public.ai_guest_limit(p_kind text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'outline' then 3   -- a couple of tries at the outline
    when 'deck'    then 1   -- one full deck to see the quality
    when 'slide'   then 5   -- a few "Rewrite this slide"
  end
$$;

-- All guests together, per day (on top of the site-wide limit from 0002).
create or replace function public.ai_guest_site_limit(p_kind text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'outline' then 150
    when 'deck'    then 50
    when 'slide'   then 250
  end
$$;

-- The allowance that applies to the caller.
create or replace function public.ai_my_limit(p_kind text)
returns integer
language sql
stable
set search_path = ''
as $$
  select case when public.is_guest() then public.ai_guest_limit(p_kind) else public.ai_daily_limit(p_kind) end
$$;

create or replace function public.consume_ai_quota(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  guest boolean := public.is_guest();
  today date := (now() at time zone 'utc')::date;
  resets timestamptz := ((now() at time zone 'utc')::date + 1)::timestamp at time zone 'utc';
  lim integer := public.ai_my_limit(p_kind);
  site_lim integer := public.ai_site_daily_limit(p_kind);
  guest_lim integer := public.ai_guest_site_limit(p_kind);
  used integer;
  site_used integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if lim is null then
    raise exception 'unknown usage kind' using errcode = '22023';
  end if;

  if site_lim is not null then
    select coalesce(sum(u.count), 0) into site_used from public.ai_usage u where u.day = today and u.kind = p_kind;
    if site_used >= site_lim then
      select coalesce(max(u.count), 0) into used from public.ai_usage u where u.user_id = uid and u.day = today and u.kind = p_kind;
      return jsonb_build_object('allowed', false, 'reason', 'site', 'used', used, 'limit', lim, 'resets_at', resets, 'guest', guest);
    end if;
  end if;

  if guest and guest_lim is not null then
    select coalesce(sum(u.count), 0) into site_used
      from public.ai_usage u join auth.users a on a.id = u.user_id
      where u.day = today and u.kind = p_kind and a.is_anonymous;
    if site_used >= guest_lim then
      select coalesce(max(u.count), 0) into used from public.ai_usage u where u.user_id = uid and u.day = today and u.kind = p_kind;
      return jsonb_build_object('allowed', false, 'reason', 'guests', 'used', used, 'limit', lim, 'resets_at', resets, 'guest', guest);
    end if;
  end if;

  insert into public.ai_usage as u (user_id, day, kind, count)
  values (uid, today, p_kind, 1)
  on conflict (user_id, day, kind) do update set count = u.count + 1 where u.count < lim
  returning u.count into used;

  if used is null then
    return jsonb_build_object('allowed', false, 'reason', 'user', 'used', lim, 'limit', lim, 'resets_at', resets, 'guest', guest);
  end if;
  return jsonb_build_object('allowed', true, 'used', used, 'limit', lim, 'resets_at', resets, 'guest', guest);
end;
$$;

create or replace function public.my_ai_usage()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'outline', jsonb_build_object('used', coalesce((select u.count from public.ai_usage u where u.user_id = auth.uid() and u.day = (now() at time zone 'utc')::date and u.kind = 'outline'), 0), 'limit', public.ai_my_limit('outline')),
    'deck',    jsonb_build_object('used', coalesce((select u.count from public.ai_usage u where u.user_id = auth.uid() and u.day = (now() at time zone 'utc')::date and u.kind = 'deck'), 0),    'limit', public.ai_my_limit('deck')),
    'slide',   jsonb_build_object('used', coalesce((select u.count from public.ai_usage u where u.user_id = auth.uid() and u.day = (now() at time zone 'utc')::date and u.kind = 'slide'), 0),   'limit', public.ai_my_limit('slide')),
    'resets_at', ((now() at time zone 'utc')::date + 1)::timestamp at time zone 'utc',
    'guest', public.is_guest()
  )
$$;

-- Public numbers on Home count real accounts only, never guests.
create or replace function public.site_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'users', (select count(*) from auth.users a where not a.is_anonymous),
    'active_week', (
      select count(distinct u.user_id) from public.ai_usage u join auth.users a on a.id = u.user_id
      where u.day >= (now() at time zone 'utc')::date - 6 and not a.is_anonymous
    )
  )
$$;

-- Guests can't upload their own 3D models (built-in models still work).
drop policy if exists "models: upload own" on storage.objects;
create policy "models: upload own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'models'
    and not public.is_guest()
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(__[a-z0-9-]{1,60})?\.glb$'
    and public.my_model_count() < public.model_upload_limit()
  );

revoke all on function public.is_guest() from public;
revoke all on function public.ai_my_limit(text) from public;
grant execute on function public.is_guest() to authenticated;
grant execute on function public.ai_my_limit(text) to authenticated;
revoke all on function public.my_ai_usage() from public, anon;
grant execute on function public.my_ai_usage() to authenticated;
revoke all on function public.consume_ai_quota(text) from public, anon;
grant execute on function public.consume_ai_quota(text) to authenticated;
revoke all on function public.site_stats() from public;
grant execute on function public.site_stats() to anon, authenticated;
