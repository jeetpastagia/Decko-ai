-- Decko AI — v3 Sprint 13: read-only share links (ADR-031).
-- Run once in the Supabase SQL editor, after 0006. Safe to run again.
--
-- A share is one secret token per presentation. Anyone with the link can view
-- and present the deck (with its motion, 3D world and 3D models); nobody can
-- edit it. Stopping sharing deletes the token, so the old link stops working;
-- sharing again makes a new one.

create table if not exists public.presentation_shares (
  presentation_id uuid primary key references public.presentations (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 64 hex characters from two random UUIDs (~244 random bits): not guessable.
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
    check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists presentation_shares_owner_idx on public.presentation_shares (owner_id);

alter table public.presentation_shares enable row level security;

drop policy if exists "shares: read own" on public.presentation_shares;
create policy "shares: read own" on public.presentation_shares
  for select to authenticated using (owner_id = (select auth.uid()));

-- Only the deck's owner can share it.
drop policy if exists "shares: create own" on public.presentation_shares;
create policy "shares: create own" on public.presentation_shares
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.presentations p where p.id = presentation_id and p.owner_id = (select auth.uid()))
  );

drop policy if exists "shares: delete own" on public.presentation_shares;
create policy "shares: delete own" on public.presentation_shares
  for delete to authenticated using (owner_id = (select auth.uid()));

-- No update policy: a token never changes (stop + share again for a new one).

-- The shared deck, by token. The only way to read someone else's deck.
-- Speaker notes are private: they are blanked before the deck leaves the database.
create or replace function public.get_shared_presentation(p_token text)
returns table (title text, document jsonb, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.title,
    jsonb_set(
      p.document,
      '{slides}',
      coalesce((
        select jsonb_agg(jsonb_set(sl, '{speakerNotes}', '""'::jsonb) order by ord)
        from jsonb_array_elements(p.document -> 'slides') with ordinality as t(sl, ord)
      ), '[]'::jsonb)
    ),
    p.updated_at
  from public.presentation_shares s
  join public.presentations p on p.id = s.presentation_id
  where p_token ~ '^[0-9a-f]{64}$' and s.token = p_token;
$$;

revoke all on function public.get_shared_presentation(text) from public;
grant execute on function public.get_shared_presentation(text) to anon, authenticated;

-- Is this uploaded model used in one of its owner's shared decks?
-- (Model paths start with the owner's id, so only that owner's shares are checked.)
create or replace function public.is_shared_model(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.presentation_shares s
    join public.presentations p on p.id = s.presentation_id
    where s.owner_id::text = split_part(p_name, '/', 1)
      and jsonb_path_exists(
        p.document,
        '$.slides[*].elements[*] ? (@.type == "model" && @.source.path == $path)',
        jsonb_build_object('path', p_name)
      )
  );
$$;

revoke all on function public.is_shared_model(text) from public;
grant execute on function public.is_shared_model(text) to anon, authenticated;

-- Viewers of a shared deck may download the 3D models it uses (read only).
drop policy if exists "models: read shared" on storage.objects;
create policy "models: read shared"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'models' and public.is_shared_model(name));
