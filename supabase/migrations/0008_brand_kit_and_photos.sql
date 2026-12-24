-- Decko AI — v3 Sprint 14: Brand Kit and your own photos (ADR-033).
-- Run once in the Supabase SQL editor, after 0007. Safe to run again.
--
-- What it does:
--   * brand_kits: one Brand Kit per person (logo as a small PNG, colours, fonts,
--     footer, default template). Only its owner can read or change it.
--   * A PRIVATE Storage bucket "photos": JPG/PNG only, up to 5 MB each (the app
--     resizes photos before upload). One folder per person, named after their
--     user id; at most 200 photos each (keep MAX_PHOTOS_PER_USER in
--     src/features/photos/uploads.ts the same).
--   * Viewers of a shared deck (0007) may read the photos that deck uses.
-- Deleting an account removes the Brand Kit (cascade) and the photo folder (the app does it first).

-- ------------------------------------------------------------------ brand kits
create table if not exists public.brand_kits (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  kit jsonb not null default '{}'::jsonb
    check (jsonb_typeof(kit) = 'object' and pg_column_size(kit) < 300000),
  updated_at timestamptz not null default now()
);

alter table public.brand_kits enable row level security;

drop policy if exists "brand kits: read own" on public.brand_kits;
create policy "brand kits: read own" on public.brand_kits
  for select to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "brand kits: create own" on public.brand_kits;
create policy "brand kits: create own" on public.brand_kits
  for insert to authenticated with check (owner_id = (select auth.uid()));

drop policy if exists "brand kits: update own" on public.brand_kits;
create policy "brand kits: update own" on public.brand_kits
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

drop policy if exists "brand kits: delete own" on public.brand_kits;
create policy "brand kits: delete own" on public.brand_kits
  for delete to authenticated using (owner_id = (select auth.uid()));

-- ------------------------------------------------------------------ photos bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.photo_upload_limit()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 200
$$;

create or replace function public.my_photo_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from storage.objects
  where bucket_id = 'photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
$$;

revoke all on function public.my_photo_count() from public, anon;
grant execute on function public.my_photo_count() to authenticated;

drop policy if exists "photos: read own" on storage.objects;
drop policy if exists "photos: upload own" on storage.objects;
drop policy if exists "photos: delete own" on storage.objects;
drop policy if exists "photos: read shared" on storage.objects;

create policy "photos: read own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "photos: upload own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}_[0-9]{1,5}x[0-9]{1,5}\.(jpg|png)$'
    and public.my_photo_count() < public.photo_upload_limit()
  );

create policy "photos: delete own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- No update policy: files are never overwritten (each upload gets a new name).

-- Is this photo used in one of its owner's shared decks? (Paths start with the owner's id.)
create or replace function public.is_shared_photo(p_name text)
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
        '$.slides[*].elements[*] ? (@.type == "image" && @.upload.path == $path)',
        jsonb_build_object('path', p_name)
      )
  );
$$;

revoke all on function public.is_shared_photo(text) from public;
grant execute on function public.is_shared_photo(text) to anon, authenticated;

-- Viewers of a shared deck may download the photos it uses (read only).
create policy "photos: read shared"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'photos' and public.is_shared_photo(name));
