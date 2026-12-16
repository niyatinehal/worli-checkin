-- Private bucket for ID files, 10 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guest-ids', 'guest-ids', false, 10485760,
        array['image/jpeg', 'image/png', 'image/heic', 'application/pdf']);

-- Deliberately no policies on storage.objects: RLS then denies everyone, hosts
-- included. Files move only through signed URLs from Edge Functions, so every
-- host view is logged.

-- For the daily purge job (scheduled in Phase 5).
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
