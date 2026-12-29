-- Decko AI — give an AI credit back when Decko fails (v4 Sprint 21, ADR-050).
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to re-run. Run 0001–0008 first. Until it is run, the app works as before
-- (a failed try still counts).
--
-- How it stays safe:
--   * consume_ai_quota_ticket() uses one unit exactly like consume_ai_quota() and
--     returns a random ticket id. The server keeps the ticket; it is never sent to
--     the browser, and nobody can read the tickets table (RLS on, no policies).
--   * refund_ai_quota(ticket) gives that one unit back only to the same user, only
--     once, only on the same day, only within 10 minutes, and at most 3 times per
--     kind per day. The app calls it only when Decko (not the user's request) failed.

create table if not exists public.ai_quota_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('outline', 'deck', 'slide')),
  created_at timestamptz not null default now(),
  refunded_at timestamptz
);

create index if not exists ai_quota_tickets_user_day_idx on public.ai_quota_tickets (user_id, day, kind);

alter table public.ai_quota_tickets enable row level security;
-- No policies on purpose: only the functions below touch this table.

create or replace function public.consume_ai_quota_ticket(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb := public.consume_ai_quota(p_kind);
  today date := (now() at time zone 'utc')::date;
  ticket uuid;
begin
  if coalesce((result ->> 'allowed')::boolean, false) then
    -- Old tickets can't be refunded any more: keep the table small.
    delete from public.ai_quota_tickets t where t.user_id = auth.uid() and t.day < today - 1;
    insert into public.ai_quota_tickets (user_id, day, kind) values (auth.uid(), today, p_kind) returning id into ticket;
    result := result || jsonb_build_object('ticket', ticket);
  end if;
  return result;
end;
$$;

create or replace function public.refund_ai_quota(p_ticket uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.ai_quota_tickets%rowtype;
  refunds integer;
begin
  select * into t from public.ai_quota_tickets x
    where x.id = p_ticket and x.user_id = auth.uid() and x.refunded_at is null
      and x.day = (now() at time zone 'utc')::date and x.created_at > now() - interval '10 minutes'
    for update;
  if not found then
    return false;
  end if;
  select count(*) into refunds from public.ai_quota_tickets x
    where x.user_id = t.user_id and x.day = t.day and x.kind = t.kind and x.refunded_at is not null;
  if refunds >= 3 then
    return false;
  end if;
  update public.ai_quota_tickets set refunded_at = now() where id = t.id;
  update public.ai_usage u set count = greatest(0, u.count - 1) where u.user_id = t.user_id and u.day = t.day and u.kind = t.kind;
  return true;
end;
$$;

revoke all on function public.consume_ai_quota_ticket(text) from public, anon;
revoke all on function public.refund_ai_quota(uuid) from public, anon;
grant execute on function public.consume_ai_quota_ticket(text) to authenticated;
grant execute on function public.refund_ai_quota(uuid) to authenticated;
