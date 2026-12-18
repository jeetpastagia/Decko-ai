-- Decko AI — Sprint 6: daily AI usage limits and self-service account deletion.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to re-run: every statement is idempotent. Run 0001 first.
--
-- Security model:
--   * Users can READ their own usage rows but never write them. Only the
--     consume_ai_quota() function (security definer) changes counters, and the
--     limits live inside the database, so a user can't raise or reset them.
--   * delete_my_account() deletes only the caller (auth.uid()); everything they
--     own is removed by the existing "on delete cascade" foreign keys.
--   * No service-role / secret key is needed for either.

-- ------------------------------------------------------------------ limits
-- Per user per day (UTC). Change the numbers here and re-run to adjust.
create or replace function public.ai_daily_limit(p_kind text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'outline' then 25   -- topic → editable outline (incl. "regenerate outline")
    when 'deck'    then 10   -- approved outline → full designed deck
    when 'slide'   then 60   -- "Rewrite this slide" in the editor
  end
$$;

-- Whole site per day (UTC): a safety cap on the AI bill. Only new decks are capped.
create or replace function public.ai_site_daily_limit(p_kind text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_kind when 'deck' then 500 end
$$;

-- ------------------------------------------------------------------ usage
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('outline', 'deck', 'slide')),
  count integer not null default 0 check (count >= 0),
  primary key (user_id, day, kind)
);

create index if not exists ai_usage_day_kind_idx on public.ai_usage (day, kind);

alter table public.ai_usage enable row level security;

drop policy if exists "ai_usage: read own" on public.ai_usage;
create policy "ai_usage: read own" on public.ai_usage
  for select to authenticated using (user_id = (select auth.uid()));
-- Deliberately no insert / update / delete policies.

-- Atomically uses one unit of today's allowance. Returns
--   { allowed, reason?, used, limit, resets_at }
-- reason is 'user' (personal limit) or 'site' (whole-site cap).
create or replace function public.consume_ai_quota(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  resets timestamptz := ((now() at time zone 'utc')::date + 1)::timestamp at time zone 'utc';
  lim integer := public.ai_daily_limit(p_kind);
  site_lim integer := public.ai_site_daily_limit(p_kind);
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
      return jsonb_build_object('allowed', false, 'reason', 'site', 'used', used, 'limit', lim, 'resets_at', resets);
    end if;
  end if;

  insert into public.ai_usage as u (user_id, day, kind, count)
  values (uid, today, p_kind, 1)
  on conflict (user_id, day, kind) do update set count = u.count + 1 where u.count < lim
  returning u.count into used;

  if used is null then
    return jsonb_build_object('allowed', false, 'reason', 'user', 'used', lim, 'limit', lim, 'resets_at', resets);
  end if;
  return jsonb_build_object('allowed', true, 'used', used, 'limit', lim, 'resets_at', resets);
end;
$$;

-- Today's usage for the signed-in user, for display: { outline: {used, limit}, deck: …, slide: …, resets_at }.
create or replace function public.my_ai_usage()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'outline', jsonb_build_object('used', coalesce((select u.count from public.ai_usage u where u.user_id = auth.uid() and u.day = (now() at time zone 'utc')::date and u.kind = 'outline'), 0), 'limit', public.ai_daily_limit('outline')),
    'deck',    jsonb_build_object('used', coalesce((select u.count from public.ai_usage u where u.user_id = auth.uid() and u.day = (now() at time zone 'utc')::date and u.kind = 'deck'), 0),    'limit', public.ai_daily_limit('deck')),
    'slide',   jsonb_build_object('used', coalesce((select u.count from public.ai_usage u where u.user_id = auth.uid() and u.day = (now() at time zone 'utc')::date and u.kind = 'slide'), 0),   'limit', public.ai_daily_limit('slide')),
    'resets_at', ((now() at time zone 'utc')::date + 1)::timestamp at time zone 'utc'
  )
$$;

-- ------------------------------------------------------ account deletion
-- Deletes the signed-in user. Profiles, presentations, versions and usage
-- rows go with it (on delete cascade).
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  delete from auth.users where id = uid;
end;
$$;

-- ------------------------------------------------------------ permissions
-- Only signed-in users may call these (not anonymous visitors, not "public").
revoke all on function public.consume_ai_quota(text) from public, anon;
revoke all on function public.my_ai_usage() from public, anon;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.consume_ai_quota(text) to authenticated;
grant execute on function public.my_ai_usage() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
