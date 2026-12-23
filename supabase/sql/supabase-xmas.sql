-- Season theme switch. Everyone can read it; only admins can change it.
create table if not exists public.yn_site_theme(id int primary key check (id=1), christmas boolean not null default true);
insert into public.yn_site_theme(id) values(1) on conflict do nothing;
alter table public.yn_site_theme enable row level security;
drop policy if exists yn_site_theme_read on public.yn_site_theme;
create policy yn_site_theme_read on public.yn_site_theme for select using (true);
drop policy if exists yn_site_theme_admin on public.yn_site_theme;
create policy yn_site_theme_admin on public.yn_site_theme for all to authenticated using (public.yn_svc_is_admin()) with check (public.yn_svc_is_admin());
grant select on public.yn_site_theme to anon, authenticated;
grant insert, update on public.yn_site_theme to authenticated;
