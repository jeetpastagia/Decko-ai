-- Decko AI — private feedback and the first-deck success metric (v4 Sprint 21 part 2, ADR-052).
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to re-run. Run 0001–0009 first. Until it is run, the Help page says
-- feedback can't be sent yet, and deck creation works as before (nothing is recorded).
--
-- Feedback
--   * Sent from the Help & feedback page (signed-in users and guests). Replaces the
--     public GitHub issue link, so people can write without a GitHub account and
--     without their message being public.
--   * Nobody can read the table through the API (RLS on, no policies). The owner
--     reads it in the dashboard: Table Editor → feedback, or the query at the end.
--   * At most 5 messages per person per day and 300 for the whole site per day.
--
-- First-deck metric
--   * One row per account: when they first tried to make a deck, how many tries it
--     took to get the first one, and the error code of the last failed try.
--     Counts and error codes only: never the prompt, the outline or the deck.
--   * Written by the server (the generation API), through record_deck_outcome().

-- ---------- Feedback ----------

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('problem', 'idea', 'question', 'other')),
  message text not null check (char_length(message) between 3 and 2000),
  page text check (page is null or (char_length(page) <= 200 and page like '/%')),
  -- The person said we may reply to their account email (never shown in the app).
  can_reply boolean not null default false,
  guest boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists feedback_user_day_idx on public.feedback (user_id, created_at);
create index if not exists feedback_created_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;
-- No policies on purpose: only submit_feedback() writes, and only the owner reads.

create or replace function public.submit_feedback(p_kind text, p_message text, p_page text, p_can_reply boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  since timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  mine integer;
  everyone integer;
begin
  if me is null then
    return jsonb_build_object('ok', false, 'reason', 'signed-out');
  end if;
  if p_kind not in ('problem', 'idea', 'question', 'other') or char_length(coalesce(trim(p_message), '')) < 3 or char_length(p_message) > 2000 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  select count(*) into mine from public.feedback f where f.user_id = me and f.created_at >= since;
  if mine >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  select count(*) into everyone from public.feedback f where f.created_at >= since;
  if everyone >= 300 then
    return jsonb_build_object('ok', false, 'reason', 'site');
  end if;
  insert into public.feedback (user_id, kind, message, page, can_reply, guest)
  values (
    me, p_kind, trim(p_message),
    case when p_page like '/%' and char_length(p_page) <= 200 then p_page else null end,
    coalesce(p_can_reply, false),
    public.is_guest()
  );
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.submit_feedback(text, text, text, boolean) from public, anon;
grant execute on function public.submit_feedback(text, text, text, boolean) to authenticated;

-- ---------- First-deck metric ----------

create table if not exists public.deck_firsts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  guest boolean not null default false,
  first_try_at timestamptz not null default now(),
  -- Tries up to and including the first deck (stops counting after it).
  tries integer not null default 0,
  failures integer not null default 0,
  last_error text check (last_error is null or last_error ~ '^[A-Z_]{1,40}$'),
  first_deck_at timestamptz,
  -- Slides the AI couldn't write in that first deck (filled from the outline instead).
  fallback_slides integer
);

alter table public.deck_firsts enable row level security;
-- No policies on purpose: only record_deck_outcome() writes, and only the owner reads.

create or replace function public.record_deck_outcome(p_ok boolean, p_code text, p_fallback integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  code text := case when p_code ~ '^[A-Z_]{1,40}$' then p_code else null end;
begin
  if me is null then
    return;
  end if;
  insert into public.deck_firsts (user_id, guest) values (me, public.is_guest()) on conflict (user_id) do nothing;
  update public.deck_firsts d set
    tries = d.tries + 1,
    failures = d.failures + case when p_ok then 0 else 1 end,
    last_error = case when p_ok then d.last_error else coalesce(code, 'INTERNAL_ERROR') end,
    first_deck_at = case when p_ok then now() else null end,
    fallback_slides = case when p_ok then greatest(0, least(coalesce(p_fallback, 0), 100)) else null end
  where d.user_id = me and d.first_deck_at is null;
end;
$$;

revoke all on function public.record_deck_outcome(boolean, text, integer) from public, anon;
grant execute on function public.record_deck_outcome(boolean, text, integer) to authenticated;

-- ---------- For the owner (run in the SQL Editor; not callable from the app) ----------
--
-- Latest feedback:
--   select created_at, kind, guest, can_reply, page, message from public.feedback order by created_at desc limit 50;
--
-- First-deck success, last 30 days:
--   select count(*) as tried,
--          count(first_deck_at) as got_a_deck,
--          round(100.0 * count(first_deck_at) / nullif(count(*), 0), 1) as success_pct,
--          round(avg(tries) filter (where first_deck_at is not null), 2) as avg_tries_to_first,
--          round(avg(extract(epoch from first_deck_at - first_try_at)) filter (where first_deck_at is not null)) as avg_seconds_to_first
--   from public.deck_firsts where first_try_at > now() - interval '30 days';
--
-- Why first decks failed (people who never got one):
--   select last_error, count(*) from public.deck_firsts where first_deck_at is null and last_error is not null group by 1 order by 2 desc;
