-- Decko AI — storage for uploaded 3D models (Sprint 10, ADR-026).
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to re-run. Run 0001–0004 first.
--
-- What it does:
--   * A PRIVATE Storage bucket "models": .glb files only, up to 15 MB each.
--   * Each person has one folder named after their user id. Policies let them
--     read, upload and delete ONLY files in their own folder. No public links.
--   * At most 20 models per person (change model_upload_limit() to adjust; keep
--     MAX_MODELS_PER_USER in src/features/models/uploads.ts the same).
--   * File names must look like "<user id>/<random id>__<name>.glb".
-- Deleting an account removes that person's folder (the app does it first).

-- ------------------------------------------------------------------ bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('models', 'models', false, 15728640, array['model/gltf-binary'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ------------------------------------------------------------------ limits
create or replace function public.model_upload_limit()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 20
$$;

-- How many models the caller already has. Security definer so the count sees
-- every file in their folder regardless of the policies being evaluated.
create or replace function public.my_model_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from storage.objects
  where bucket_id = 'models'
    and (storage.foldername(name))[1] = (select auth.uid())::text
$$;

revoke all on function public.my_model_count() from public, anon;
grant execute on function public.my_model_count() to authenticated;

-- ------------------------------------------------------------------ policies
drop policy if exists "models: read own" on storage.objects;
drop policy if exists "models: upload own" on storage.objects;
drop policy if exists "models: delete own" on storage.objects;

create policy "models: read own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'models'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "models: upload own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'models'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(__[a-z0-9-]{1,60})?\.glb$'
    and public.my_model_count() < public.model_upload_limit()
  );

create policy "models: delete own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'models'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- No update policy: files are never overwritten (each upload gets a new name).
