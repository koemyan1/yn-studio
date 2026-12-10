-- YN Studio manga: fixed 12,000៛ pricing, safe volume renumbering, and linked manga requests.
-- Run in Supabase SQL Editor AFTER supabase-manga.sql and supabase-services.sql.
-- Safe to re-run. Existing volume UUIDs, covers, series associations, and historical request text are preserved.

-- Internal compatibility defaults. Page counts remain in the schema for older code/data only.
alter table public.manga_volumes
  alter column pages set default 180,
  alter column price set default 12000;

-- Every existing volume, including volumes with previously customized prices, is now fixed at 12,000៛.
update public.manga_volumes set price = 12000 where price is distinct from 12000;

-- Enforce the fixed price on every database insert/update, regardless of values sent by a browser.
create or replace function public.manga_enforce_fixed_price()
returns trigger language plpgsql set search_path = public as $$
begin
  new.price := 12000;
  if new.pages is null or new.pages < 1 then new.pages := 180; end if;
  return new;
end $$;
drop trigger if exists manga_fixed_price_guard on public.manga_volumes;
create trigger manga_fixed_price_guard
before insert or update on public.manga_volumes
for each row execute function public.manga_enforce_fixed_price();

-- The original manga_volumes schema already has UNIQUE(series_id, vol_no), which is the
-- concurrency-safe database guard against duplicate numbers within one series.

-- Renumber the existing row by UUID. This cannot replace/delete another volume; a duplicate is rejected.
create or replace function public.manga_renumber_volume(p_volume_id uuid, p_new_vol_no integer)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_series_id uuid;
begin
  if auth.uid() is null or not public.manga_is_admin() then
    raise exception 'Administrator permission required.' using errcode = '42501';
  end if;
  if p_new_vol_no is null or p_new_vol_no < 1 then
    raise exception 'Volume number must be a positive whole number.' using errcode = '22023';
  end if;
  select series_id into v_series_id
  from public.manga_volumes where id = p_volume_id for update;
  if v_series_id is null then raise exception 'Volume not found.' using errcode = 'P0002'; end if;
  if exists (
    select 1 from public.manga_volumes
    where series_id = v_series_id and vol_no = p_new_vol_no and id <> p_volume_id
  ) then
    raise exception 'Volume % already exists in this manga series.', p_new_vol_no using errcode = '23505';
  end if;
  update public.manga_volumes set vol_no = p_new_vol_no where id = p_volume_id;
  return p_new_vol_no;
exception when unique_violation then
  raise exception 'That volume number is already in use in this manga series.' using errcode = '23505';
end $$;
revoke all on function public.manga_renumber_volume(uuid, integer) from public, anon;
grant execute on function public.manga_renumber_volume(uuid, integer) to authenticated;

-- Keep customer catalog price fixed even if legacy rows or clients contain stale values.
create or replace view public.manga_catalog as
  select v.id as volume_id, s.id as series_id, s.title, s.author, s.sort_order,
         v.vol_no, v.cover_url, v.pages, 12000::integer as price
  from public.manga_series s
  left join public.manga_volumes v on v.series_id = s.id and v.enabled
  where s.enabled;
grant select on public.manga_catalog to anon, authenticated;

-- Link new manga service requests to the immutable volume UUID so admin order/request displays
-- can show the current renumbered volume. Old requests remain untouched snapshots.
alter table public.service_requests
  add column if not exists manga_volume_id uuid,
  add column if not exists manga_unit_price integer;
do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'service_requests_manga_volume_id_fkey'
      and conrelid = 'public.service_requests'::regclass
  ) then
    alter table public.service_requests
      add constraint service_requests_manga_volume_id_fkey
      foreign key (manga_volume_id) references public.manga_volumes(id) on delete set null;
  end if;
end $$;
create index if not exists service_requests_manga_volume_idx
  on public.service_requests(manga_volume_id) where manga_volume_id is not null;

-- Store a trusted fixed-price snapshot for new manga requests; unrelated service requests stay NULL.
update public.service_requests set manga_unit_price = 12000
where service = 'manga' and manga_unit_price is null;
do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'service_requests_manga_price_fixed_check'
      and conrelid = 'public.service_requests'::regclass
  ) then
    alter table public.service_requests add constraint service_requests_manga_price_fixed_check
      check (manga_unit_price is null or manga_unit_price = 12000);
  end if;
end $$;
create or replace function public.manga_request_fixed_price_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.service = 'manga' then new.manga_unit_price := 12000;
  else new.manga_unit_price := null;
  end if;
  return new;
end $$;
drop trigger if exists manga_request_fixed_price_guard on public.service_requests;
create trigger manga_request_fixed_price_guard
before insert or update on public.service_requests
for each row execute function public.manga_request_fixed_price_guard();

-- Manga requests must use the trusted RPC below rather than browser-submitted request details/prices.
drop policy if exists "service requests own insert" on public.service_requests;
create policy "service requests own insert" on public.service_requests for insert
  with check (user_id = auth.uid() and status = 'new' and service <> 'manga');

-- Customer request creation uses the database volume/series data, not a client-submitted price or number.
create or replace function public.manga_create_request(p_volume_id uuid, p_contact text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_request_id uuid;
  v_title text;
  v_vol_no integer;
  v_enabled boolean;
begin
  if v_user_id is null then raise exception 'Please sign in again.' using errcode = '42501'; end if;
  select s.title, v.vol_no, (v.enabled and s.enabled)
    into v_title, v_vol_no, v_enabled
  from public.manga_volumes v
  join public.manga_series s on s.id = v.series_id
  where v.id = p_volume_id;
  if v_title is null or not coalesce(v_enabled, false) then
    raise exception 'This manga volume is no longer available.' using errcode = 'P0002';
  end if;
  insert into public.service_requests(user_id, service, service_label, details, contact, manga_volume_id, manga_unit_price)
  values (
    v_user_id, 'manga', 'Manga copy',
    format('%s · Vol %s · 12,000 ៛', v_title, v_vol_no),
    nullif(left(trim(coalesce(p_contact, '')), 80), ''), p_volume_id, 12000
  ) returning id into v_request_id;
  return v_request_id;
end $$;
revoke all on function public.manga_create_request(uuid, text) from public, anon;
grant execute on function public.manga_create_request(uuid, text) to authenticated;
