-- Decko AI — free plan: 3 new decks per user per day (was 10).
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to re-run. Run 0001–0003 first.
--
-- Only the deck number changes. Outlines (25) and slide rewrites (60) stay the same.
-- Today's counters are kept: anyone who already made 3+ decks today is done until
-- midnight UTC. The app reads limits from here, so no app change is needed.

create or replace function public.ai_daily_limit(p_kind text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'outline' then 25   -- topic → editable outline (incl. "regenerate outline")
    when 'deck'    then 3    -- approved outline → full designed deck (free plan)
    when 'slide'   then 60   -- "Rewrite this slide" in the editor
  end
$$;
