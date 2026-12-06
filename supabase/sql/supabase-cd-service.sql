-- YN Studio: CD service (ready-made CDs the admin adds + "make my own album" CDs).
-- Run once in Supabase -> SQL Editor. Safe to run again (it never overwrites prices or CDs you already edited).
--
-- Run AFTER: supabase-service-shop.sql (it creates service_orders, the admin check yn_svc_is_admin() and the private
-- service-private bucket that this service reuses).
--
-- How it works
--   * The ADMIN sets every price here: the price of a blank CD, the price of each "number of songs" choice (16, 30, ... you decide),
--     the price of a plain cover, of a picture from your gallery, and of the customer's own picture. The admin also adds ready-made
--     CDs (title, picture, songs, price) that customers can simply buy.
--   * A customer never writes to the order tables. The SERVER (service-role key) reads these tables, recomputes the price itself,
--     creates a normal service order (awaiting_payment) and its Bakong KHQR, and only marks it paid after Bakong confirms the money.
--     From then on it is a normal service order: Admin -> Service orders, pick-up or delivery, notifications, refunds.
--   * Ready-made CD pictures and the cover gallery live in the PUBLIC bucket cd-media (only admins can write to it).
--     A customer's own cover picture goes to the existing PRIVATE bucket service-private, in their own folder.

-- 0) the admin check (same helper as the service shop; re-created so this file also works if it ran first)
create or replace function public.yn_svc_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin')
$$;
revoke all on function public.yn_svc_is_admin() from public;
grant execute on function public.yn_svc_is_admin() to anon, authenticated;

-- 1) one bookkeeping row so a CD order can live in service_orders (service_key references service_catalog).
--    It stays SWITCHED OFF on purpose: the real on/off switch of this service is cd_settings.enabled below.
insert into public.service_catalog (key, kind, enabled, sort_order, name_en, name_km, desc_en, desc_km)
values ('cd', 'physical', false, 60, 'CD', 'ស៊ីឌី',
        'Ready-made CDs, or your own album burnt on a CD with the cover you choose.',
        'ស៊ីឌីដែលមានស្រាប់ ឬអាល់ប៊ុមផ្ទាល់ខ្លួនរបស់អ្នក ដុតលើស៊ីឌី ជាមួយគម្របដែលអ្នកជ្រើសរើស។')
on conflict (key) do nothing;

-- 2) prices + switches (exactly one row, id = 1)
create table if not exists public.cd_settings (
  id                   integer primary key default 1 check (id = 1),
  enabled              boolean not null default true,           -- the whole CD service (ON by default; the admin can switch it off in Admin -> CDs)
  shop_enabled         boolean not null default true,           -- the "ready-made CDs" list
  custom_enabled       boolean not null default true,           -- "make my own album"
  base_price           numeric(10,2) not null default 1.00 check (base_price >= 0 and base_price <= 10000),          -- every custom CD: the blank disc + burning
  plain_cover_price    numeric(10,2) not null default 0.00 check (plain_cover_price >= 0 and plain_cover_price <= 10000),   -- plain disc, no picture
  picture_cover_price  numeric(10,2) not null default 0.50 check (picture_cover_price >= 0 and picture_cover_price <= 10000), -- a picture from your gallery
  upload_cover_price   numeric(10,2) not null default 1.00 check (upload_cover_price >= 0 and upload_cover_price <= 10000),   -- the customer's own picture
  max_copies           integer not null default 20 check (max_copies between 1 and 100),
  note_en              text not null default '',                 -- optional text shown on the CD page (turnaround time, rules...)
  note_km              text not null default '',
  updated_at           timestamptz not null default now()
);
insert into public.cd_settings (id) values (1) on conflict (id) do nothing;
-- The CD service is meant to be always on: also switch it on if an earlier run of this file created it switched off.
alter table public.cd_settings alter column enabled set default true;
update public.cd_settings set enabled = true where id = 1 and enabled = false;   -- (so re-running this file switches it back on)

-- 3) "how many songs" choices the customer can pick (16, 30, 50 ... whatever the admin adds)
create table if not exists public.cd_song_tiers (
  id          uuid primary key default gen_random_uuid(),
  songs       integer not null check (songs between 1 and 500),
  label_en    text not null default '',                         -- optional; empty = "<songs> songs"
  label_km    text not null default '',
  price       numeric(10,2) not null check (price >= 0 and price <= 10000),   -- added to the base price, per CD
  enabled     boolean not null default true,
  sort_order  integer not null default 0
);
create index if not exists cd_song_tiers_sort_idx on public.cd_song_tiers(sort_order);

-- 4) the cover gallery: pictures the customer may put on the disc
create table if not exists public.cd_covers (
  id          uuid primary key default gen_random_uuid(),
  name_en     text not null,
  name_km     text not null default '',
  image_url   text not null,
  extra_price numeric(10,2) not null default 0 check (extra_price >= 0 and extra_price <= 10000),   -- on top of picture_cover_price
  enabled     boolean not null default true,
  sort_order  integer not null default 0
);
create index if not exists cd_covers_sort_idx on public.cd_covers(sort_order);

-- 5) ready-made CDs the admin adds
create table if not exists public.cd_products (
  id          uuid primary key default gen_random_uuid(),
  title_en    text not null,
  title_km    text not null default '',
  artist      text not null default '',
  desc_en     text not null default '',
  desc_km     text not null default '',
  image_url   text not null default '',
  songs       integer not null default 0 check (songs between 0 and 500),
  tracklist   text not null default '',                          -- one song per line (optional)
  price       numeric(10,2) not null check (price >= 0 and price <= 10000),
  enabled     boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists cd_products_sort_idx on public.cd_products(sort_order, created_at desc);

-- 6) row level security: everyone reads what is switched on, only admins write. Customers never write here.
alter table public.cd_settings   enable row level security;
alter table public.cd_song_tiers enable row level security;
alter table public.cd_covers     enable row level security;
alter table public.cd_products   enable row level security;

revoke all on public.cd_settings, public.cd_song_tiers, public.cd_covers, public.cd_products from anon, authenticated;
grant select on public.cd_settings, public.cd_song_tiers, public.cd_covers, public.cd_products to anon, authenticated;
grant insert, update, delete on public.cd_settings, public.cd_song_tiers, public.cd_covers, public.cd_products to authenticated;   -- RLS below limits writes to admins

drop policy if exists "cd settings read" on public.cd_settings;
create policy "cd settings read" on public.cd_settings for select to anon, authenticated using (true);
drop policy if exists "cd settings admin" on public.cd_settings;
create policy "cd settings admin" on public.cd_settings for all to authenticated
  using (public.yn_svc_is_admin()) with check (public.yn_svc_is_admin());

drop policy if exists "cd tiers read" on public.cd_song_tiers;
create policy "cd tiers read" on public.cd_song_tiers for select to anon, authenticated using (enabled or public.yn_svc_is_admin());
drop policy if exists "cd tiers admin" on public.cd_song_tiers;
create policy "cd tiers admin" on public.cd_song_tiers for all to authenticated
  using (public.yn_svc_is_admin()) with check (public.yn_svc_is_admin());

drop policy if exists "cd covers read" on public.cd_covers;
create policy "cd covers read" on public.cd_covers for select to anon, authenticated using (enabled or public.yn_svc_is_admin());
drop policy if exists "cd covers admin" on public.cd_covers;
create policy "cd covers admin" on public.cd_covers for all to authenticated
  using (public.yn_svc_is_admin()) with check (public.yn_svc_is_admin());

drop policy if exists "cd products read" on public.cd_products;
create policy "cd products read" on public.cd_products for select to anon, authenticated using (enabled or public.yn_svc_is_admin());
drop policy if exists "cd products admin" on public.cd_products;
create policy "cd products admin" on public.cd_products for all to authenticated
  using (public.yn_svc_is_admin()) with check (public.yn_svc_is_admin());

-- 7) public bucket for ready-made CD pictures and the cover gallery (anyone can see them, only admins can add / remove)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cd-media', 'cd-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "cd media read" on storage.objects;
create policy "cd media read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'cd-media');
drop policy if exists "cd media admin" on storage.objects;
create policy "cd media admin" on storage.objects for all to authenticated
  using (bucket_id = 'cd-media' and public.yn_svc_is_admin())
  with check (bucket_id = 'cd-media' and public.yn_svc_is_admin());

-- 8) starter song choices. Every price is a PLACEHOLDER and the service is ON: set your real prices in Admin -> CDs.
--    Re-running this file never adds them twice.
insert into public.cd_song_tiers (songs, price, sort_order)
select v.songs, v.price, v.sort_order
from (values (16, 2.00, 10), (30, 3.50, 20)) as v(songs, price, sort_order)
where not exists (select 1 from public.cd_song_tiers);
