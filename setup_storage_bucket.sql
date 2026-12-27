-- =========================================================================
-- DCLM OSUN II — Enable 20MB Compressed Cloud Storage Bucket for Library & Radio Media
-- Run this once in your Supabase Dashboard -> SQL Editor -> New Query
-- =========================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'dclm-media',
  'dclm-media',
  true,
  20971520,
  array['audio/*', 'video/*', 'application/pdf', 'image/*']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 20971520,
  allowed_mime_types = array['audio/*', 'video/*', 'application/pdf', 'image/*'];

drop policy if exists "DCLM Media Public Read" on storage.objects;
create policy "DCLM Media Public Read"
  on storage.objects for select
  using (bucket_id = 'dclm-media');

drop policy if exists "DCLM Media Allow Insert" on storage.objects;
create policy "DCLM Media Allow Insert"
  on storage.objects for insert
  with check (bucket_id = 'dclm-media');

drop policy if exists "DCLM Media Allow Update" on storage.objects;
create policy "DCLM Media Allow Update"
  on storage.objects for update
  using (bucket_id = 'dclm-media')
  with check (bucket_id = 'dclm-media');

drop policy if exists "DCLM Media Allow Delete" on storage.objects;
create policy "DCLM Media Allow Delete"
  on storage.objects for delete
  using (bucket_id = 'dclm-media');
