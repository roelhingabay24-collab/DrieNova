-- Storage buckets. Private media is never readable through storage RLS by members; access is
-- granted per request by the get-signed-media edge function after public.authorize_media().
-- Size limits keep the free-tier 1 GB storage quota from being exhausted by a single upload.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('course-media',  'course-media',  false, 209715200, array['video/mp4', 'video/webm', 'application/pdf']),
  ('trade-charts',  'trade-charts',  false, 5242880,   array['image/png', 'image/jpeg', 'image/webp']),
  ('public-assets', 'public-assets', true,  2097152,   array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "admins manage private media" on storage.objects for all to authenticated
  using (bucket_id in ('course-media', 'trade-charts', 'public-assets') and private.is_admin())
  with check (bucket_id in ('course-media', 'trade-charts', 'public-assets') and private.is_admin());

create policy "public assets are readable" on storage.objects for select to anon, authenticated
  using (bucket_id = 'public-assets');
