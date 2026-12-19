-- Decko AI — public user count for the home page.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to re-run. Run 0001 and 0002 first.
--
-- Security model:
--   * Returns two numbers only (no emails, ids or deck content), so it is safe
--     to call without signing in.
--   * security definer lets it count auth.users without the service-role key.

create or replace function public.site_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    -- Everyone who has signed up.
    'users', (select count(*) from auth.users),
    -- People who used the AI (outline, deck or slide rewrite) in the last 7 days (UTC).
    'active_week', (
      select count(distinct u.user_id) from public.ai_usage u
      where u.day >= (now() at time zone 'utc')::date - 6
    )
  )
$$;

revoke all on function public.site_stats() from public;
grant execute on function public.site_stats() to anon, authenticated;
