-- Decko AI — Sprint 5: accounts, presentations and version history.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to re-run: every statement is idempotent.
--
-- Security model (docs/blueprint/06): Row Level Security on every table; a user
-- can only ever see or change their own rows. The API also checks ownership.

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Create a profile automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------- presentations
create table if not exists public.presentations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  theme_id text not null check (char_length(theme_id) between 1 and 64),
  schema_version integer not null check (schema_version > 0),
  -- The canonical deck (validated by the app's Zod schema before every write).
  document jsonb not null check (pg_column_size(document) < 2000000),
  -- First slide only, so the library can draw thumbnails without loading whole decks.
  cover jsonb,
  slide_count integer not null default 0 check (slide_count between 0 and 200),
  -- Bumped on every save; a save must name the revision it started from (no silent overwrites).
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists presentations_owner_updated_idx on public.presentations (owner_id, updated_at desc);

alter table public.presentations enable row level security;

drop policy if exists "presentations: read own" on public.presentations;
create policy "presentations: read own" on public.presentations
  for select to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "presentations: create own" on public.presentations;
create policy "presentations: create own" on public.presentations
  for insert to authenticated with check (owner_id = (select auth.uid()));

drop policy if exists "presentations: update own" on public.presentations;
create policy "presentations: update own" on public.presentations
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

drop policy if exists "presentations: delete own" on public.presentations;
create policy "presentations: delete own" on public.presentations
  for delete to authenticated using (owner_id = (select auth.uid()));

-- ------------------------------------------------------ presentation_versions
create table if not exists public.presentation_versions (
  id uuid primary key default gen_random_uuid(),
  presentation_id uuid not null references public.presentations (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version_number integer not null check (version_number > 0),
  document jsonb not null check (pg_column_size(document) < 2000000),
  change_summary text check (char_length(change_summary) <= 200),
  created_at timestamptz not null default now(),
  unique (presentation_id, version_number)
);

create index if not exists presentation_versions_deck_idx on public.presentation_versions (presentation_id, version_number desc);

alter table public.presentation_versions enable row level security;

drop policy if exists "versions: read own" on public.presentation_versions;
create policy "versions: read own" on public.presentation_versions
  for select to authenticated using (owner_id = (select auth.uid()));

-- A version can only be added to a presentation you own. Versions are never edited.
drop policy if exists "versions: create own" on public.presentation_versions;
create policy "versions: create own" on public.presentation_versions
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.presentations p where p.id = presentation_id and p.owner_id = (select auth.uid()))
  );

drop policy if exists "versions: delete own" on public.presentation_versions;
create policy "versions: delete own" on public.presentation_versions
  for delete to authenticated using (owner_id = (select auth.uid()));

-- ------------------------------------------------------------- updated_at
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists presentations_touch on public.presentations;
create trigger presentations_touch before update on public.presentations
  for each row execute function public.touch_updated_at();

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Owners can't be changed after creation (defence in depth on top of RLS).
create or replace function public.prevent_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id <> old.owner_id then
    raise exception 'owner_id cannot be changed';
  end if;
  return new;
end;
$$;

drop trigger if exists presentations_owner_lock on public.presentations;
create trigger presentations_owner_lock before update on public.presentations
  for each row execute function public.prevent_owner_change();
