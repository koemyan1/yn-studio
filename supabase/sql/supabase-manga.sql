-- Manga copy service. Run once in Supabase -> SQL Editor (safe to run again).
-- The admin adds a cover picture + the number of pages for each volume; the price is calculated by the app.
-- Customers can only see: cover, volume number, page count, price. (pdf_path / manga-pdfs are only kept for volumes uploaded as PDF before.)

create table if not exists public.manga_series (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null default '',
  enabled boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.manga_volumes (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.manga_series(id) on delete cascade,
  vol_no int not null check (vol_no > 0),
  cover_url text not null default '',
  pdf_path text not null default '',
  pages int not null default 180,
  price int not null default 12000,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (series_id, vol_no)
);

-- Who is an admin. ADJUST this one function if your admins are marked differently (this app: profiles.role = 'admin').
create or replace function public.manga_is_admin() returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  return exists (select 1 from public.profiles where user_id = auth.uid() and role = 'admin');
end $$;

alter table public.manga_series enable row level security;
alter table public.manga_volumes enable row level security;
drop policy if exists manga_series_admin on public.manga_series;
drop policy if exists manga_volumes_admin on public.manga_volumes;
create policy manga_series_admin on public.manga_series for all using (public.manga_is_admin()) with check (public.manga_is_admin());
create policy manga_volumes_admin on public.manga_volumes for all using (public.manga_is_admin()) with check (public.manga_is_admin());


-- New-volume defaults: 180 pages and 12,000 riel.
alter table public.manga_volumes
  alter column pages set default 180,
  alter column price set default 12000;

-- Backfill only volumes that have never had a page count entered.
-- Existing custom page counts and prices are preserved.
update public.manga_volumes
set pages = 180, price = 12000
where pages is null or pages <= 0;

-- What customers see: no pdf_path. Every volume that is on, whose manga is on, is listed - even with no picture or no pages yet (the shop shows a plain box / no price).
create or replace view public.manga_catalog as
  select v.id as volume_id, s.id as series_id, s.title, s.author, s.sort_order,
         v.vol_no, v.cover_url, v.pages, v.price
  from public.manga_series s
  left join public.manga_volumes v on v.series_id = s.id and v.enabled
  where s.enabled;

-- Titles stay visible immediately, even before a volume or cover exists.
grant usage on schema public to anon, authenticated;
grant select on public.manga_catalog to anon, authenticated;

-- Cover pictures: public (the app shrinks them to about 900 px, well under 5 MB). manga-pdfs: private, admin only, no longer used by the app.
insert into storage.buckets (id, name, public, file_size_limit) values ('manga-covers', 'manga-covers', true, 5242880) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit) values ('manga-pdfs', 'manga-pdfs', false, 52428800) on conflict (id) do nothing;
drop policy if exists manga_files_admin on storage.objects;
create policy manga_files_admin on storage.objects for all
  using (bucket_id in ('manga-covers', 'manga-pdfs') and public.manga_is_admin())
  with check (bucket_id in ('manga-covers', 'manga-pdfs') and public.manga_is_admin());

-- Starter manga (finished series, every volume). Volumes show to customers right away; the admin adds the cover picture and the pages after. Safe to run again.
with seed(title, author, sort_order, vols) as (values
  ('Death Note', 'Tsugumi Ohba / Takeshi Obata', 0, 12),
  ('Naruto', 'Masashi Kishimoto', 1, 72),
  ('Bleach', 'Tite Kubo', 2, 74),
  ('Fullmetal Alchemist', 'Hiromu Arakawa', 3, 27),
  ('Attack on Titan', 'Hajime Isayama', 4, 34),
  ('Dragon Ball', 'Akira Toriyama', 5, 42),
  ('Demon Slayer', 'Koyoharu Gotouge', 6, 23),
  ('Slam Dunk', 'Takehiko Inoue', 7, 31),
  ('Tokyo Ghoul', 'Sui Ishida', 8, 14),
  ('Fairy Tail', 'Hiro Mashima', 9, 63),
  ('My Hero Academia', 'Kohei Horikoshi', 10, 42),
  ('Dr. Stone', 'Riichiro Inagaki / Boichi', 11, 26),
  ('Haikyu!!', 'Haruichi Furudate', 12, 45),
  ('Assassination Classroom', 'Yusei Matsui', 13, 21),
  ('Soul Eater', 'Atsushi Ohkubo', 14, 25),
  ('Fruits Basket', 'Natsuki Takaya', 15, 23),
  ('Jujutsu Kaisen', 'Gege Akutami', 16, 30),
  ('Yu Yu Hakusho', 'Yoshihiro Togashi', 17, 19),
  ('Rurouni Kenshin', 'Nobuhiro Watsuki', 18, 28),
  ('Hell''s Paradise', 'Yuji Kaku', 19, 13)
), ins as (
  insert into public.manga_series (title, author, sort_order)
  select s.title, s.author, s.sort_order from seed s
  where not exists (select 1 from public.manga_series m where lower(m.title) = lower(s.title))
  returning id, title
)
insert into public.manga_volumes (series_id, vol_no)
select ins.id, g from ins join seed s on s.title = ins.title, generate_series(1, s.vols) g
on conflict (series_id, vol_no) do nothing;
