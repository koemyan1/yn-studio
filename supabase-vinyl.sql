-- Record room: admin-only table and private storage bucket. Run once in the Supabase SQL editor.
create table if not exists public.vinyl_tracks(id uuid primary key default gen_random_uuid(), artist text not null, album text not null, title text not null, audio_path text not null, cover_path text, created_at timestamptz not null default now());
alter table public.vinyl_tracks enable row level security;
drop policy if exists vinyl_admin on public.vinyl_tracks;
create policy vinyl_admin on public.vinyl_tracks for all to authenticated using (public.yn_svc_is_admin()) with check (public.yn_svc_is_admin());
insert into storage.buckets(id,name,public) values('vinyl','vinyl',false) on conflict (id) do update set public=false;
drop policy if exists vinyl_admin_files on storage.objects;
create policy vinyl_admin_files on storage.objects for all to authenticated using (bucket_id='vinyl' and public.yn_svc_is_admin()) with check (bucket_id='vinyl' and public.yn_svc_is_admin());
