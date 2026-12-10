-- Unified marketplace cart for regular products, Manga volumes and ready-made CDs.
-- Run once in Supabase SQL Editor before deploying the updated frontend.
-- Legacy manga_orders / service_orders are intentionally retained for order-history compatibility.

begin;

alter table public.cart_items
  alter column product_id drop not null,
  add column if not exists item_type text not null default 'product',
  add column if not exists item_ref uuid,
  add column if not exists item_snapshot jsonb not null default '{}'::jsonb;

alter table public.cart_items drop constraint if exists cart_items_item_type_check;
alter table public.cart_items add constraint cart_items_item_type_check
  check (item_type in ('product','manga','cd'));
create index if not exists cart_items_external_ref_idx
  on public.cart_items(cart_id, item_type, item_ref) where item_type <> 'product';

alter table public.order_items
  alter column product_id drop not null,
  add column if not exists item_type text not null default 'product',
  add column if not exists item_ref uuid,
  add column if not exists item_details jsonb not null default '{}'::jsonb;

alter table public.order_items drop constraint if exists order_items_item_type_check;
alter table public.order_items add constraint order_items_item_type_check
  check (item_type in ('product','manga','cd'));
create index if not exists order_items_external_ref_idx
  on public.order_items(item_type, item_ref) where item_type <> 'product';

-- Replace the former 12,000 KHR fixed price with the new $3.00 USD catalogue price.
-- The integer column can safely store 3; the storefront and order function use USD.
drop trigger if exists manga_fixed_price_guard on public.manga_volumes;
drop function if exists public.manga_enforce_fixed_price();
update public.manga_volumes set price = 3 where price is distinct from 3;
alter table public.manga_volumes alter column price set default 3;

drop view if exists public.manga_catalog;
create view public.manga_catalog as
  select v.id as volume_id, s.id as series_id, s.title, s.author, s.sort_order,
         v.vol_no, v.cover_url, v.pages, 3::numeric(10,2) as price
  from public.manga_series s
  left join public.manga_volumes v on v.series_id = s.id and v.enabled
  where s.enabled;
grant select on public.manga_catalog to anon, authenticated;

create or replace function public.yn_place_order(
  p_cart_item_ids  uuid[],
  p_pin_lat        double precision default null,
  p_pin_lng        double precision default null,
  p_coupon_code    text             default null,
  p_expected_total numeric          default null   -- what the customer saw; only used to detect drift (see integrity_mode)
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid       uuid := auth.uid();
  prof        jsonb;
  ds          jsonb;
  ci          record;
  p           record;
  opt         record;
  cat         record;
  v_pick      text;
  v_adj       numeric;
  v_unit      numeric;
  v_qty       integer;
  v_kind      text;
  v_name      text;
  v_image     text;
  v_product_id uuid;
  v_ref_id    uuid;
  v_details   jsonb;
  v_subtotal  numeric := 0;
  v_lines     jsonb   := '[]'::jsonb;
  v_cat_ids   uuid[]  := '{}';
  v_cat_id    uuid;
  v_found     integer;
  v_has_pin   boolean := (p_pin_lat is not null and p_pin_lng is not null);
  v_has_store boolean := false;
  v_km        double precision;
  v_base_fee  numeric;
  v_base_km   numeric;
  v_extra_fee numeric;
  v_extra_km  numeric;
  v_steps     numeric;
  v_global    numeric;
  v_fee       numeric := 0;
  v_cat_fee   numeric;
  v_total     numeric;
  v_order_id  uuid;
  v_num       text;
  v_discount  numeric := 0;
  v_row       record;
  v_int_mode  text;
begin
  if v_uid is null then raise exception 'Please log in first.'; end if;
  if p_cart_item_ids is null or coalesce(array_length(p_cart_item_ids, 1), 0) = 0 then
    raise exception 'Your cart is empty.';
  end if;
  if array_length(p_cart_item_ids, 1) > 50 then raise exception 'Too many items in one order.'; end if;

  -- crude abuse brake: lots of unpaid orders in the last hour
  if (select count(*) from public.orders
        where user_id = v_uid and coalesce(payment_status, 'pending') = 'pending'
          and created_at > now() - interval '1 hour') >= 15 then
    raise exception 'You have many unpaid orders. Please pay or cancel them first.';
  end if;

  -- delivery details come from the customer's own profile, never from the request
  select to_jsonb(pr) into prof from public.profiles pr where pr.user_id = v_uid limit 1;
  if prof is null
     or coalesce(btrim(prof->>'delivery_address'), '') = ''
     or coalesce(btrim(prof->>'phone'), '') = '' then
    raise exception 'Please save your phone number and city/province before placing an order.';
  end if;

  -- delivery settings (single row, id = 1)
  select to_jsonb(d) into ds from public.delivery_settings d where d.id = 1;
  v_has_store := ds is not null and (ds->>'store_lat') is not null and (ds->>'store_lng') is not null;

  if v_has_pin and (p_pin_lat not between -90 and 90 or p_pin_lng not between -180 and 180) then
    raise exception 'Invalid delivery location.';
  end if;
  if not v_has_pin and v_has_store and public.yn_security_setting('require_delivery_pin', 'off') = 'on' then
    raise exception 'Please choose your delivery location on the map first.';
  end if;

  -- 1) Price every cart line from the catalogue ------------------------------------------------------
  select count(*) into v_found
    from public.cart_items c join public.carts k on k.id = c.cart_id
   where c.id = any (p_cart_item_ids) and k.user_id = v_uid;
  if v_found <> (select count(distinct x) from unnest(p_cart_item_ids) x) then
    raise exception 'Some items in your cart are no longer available. Please review your cart.';
  end if;

  for ci in
    select c.* from public.cart_items c join public.carts k on k.id = c.cart_id
     where c.id = any (p_cart_item_ids) and k.user_id = v_uid
     order by array_position(p_cart_item_ids, c.id), c.id
  loop
    v_kind := coalesce(nullif(ci.item_type, ''), 'product');
    v_qty := coalesce(ci.quantity, 0);
    if v_qty < 1 or v_qty > 999 then raise exception 'Invalid cart quantity.'; end if;
    v_product_id := null;
    v_ref_id := null;
    v_details := '{}'::jsonb;
    v_cat_id := '00000000-0000-0000-0000-000000000000'::uuid;

    if v_kind = 'manga' then
      select v.id, s.id as series_id, s.title, s.author, v.vol_no, v.cover_url, v.pages
        into p
        from public.manga_volumes v
        join public.manga_series s on s.id = v.series_id and s.enabled
       where v.id = ci.item_ref and v.enabled;
      if not found then raise exception 'A Manga volume in your cart is no longer available.'; end if;
      v_unit := 3.00;
      v_ref_id := p.id;
      v_name := p.title || ' · Vol ' || p.vol_no::text;
      v_image := nullif(p.cover_url, '');
      v_details := jsonb_build_object('type','manga','series_id',p.series_id,'title',p.title,
        'author',p.author,'vol_no',p.vol_no,'cover_url',p.cover_url,'pages',p.pages,'currency','USD');
    elsif v_kind = 'cd' then
      select id, title_en, title_km, artist, desc_en, desc_km, image_url, disc_image_url,
             songs, tracklist, cover_frame, disc_frame, price
        into p from public.cd_products where id = ci.item_ref and enabled;
      if not found then raise exception 'A CD in your cart is no longer available.'; end if;
      v_unit := coalesce(p.price, 0);
      v_ref_id := p.id;
      v_name := coalesce(nullif(p.title_en,''), nullif(p.title_km,''), 'CD');
      if coalesce(p.artist,'') <> '' then v_name := v_name || ' · ' || p.artist; end if;
      v_image := nullif(p.image_url, '');
      v_details := jsonb_build_object('type','cd','title_en',p.title_en,'title_km',p.title_km,
        'artist',p.artist,'description_en',p.desc_en,'description_km',p.desc_km,
        'image_url',p.image_url,'disc_image_url',p.disc_image_url,'songs',p.songs,
        'tracklist',p.tracklist,'cover_frame',p.cover_frame,'disc_frame',p.disc_frame,'currency','USD');
    elsif v_kind = 'product' then
      select * into p from public.products where id = ci.product_id and status = 'published';
      if not found then raise exception 'A product in your cart is no longer available.'; end if;
      v_product_id := p.id;
      v_ref_id := p.id;
      v_name := p.name;
      v_image := p.main_image_url;
      v_unit := coalesce(p.price, 0);
      v_details := jsonb_build_object('type','product');
      -- same rule as the product page: the LAST selected option with a positive price_adjustment sets the price
      for opt in select po.id, po.name from public.product_options po
                  where po.product_id = p.id order by po.sort_order, po.id
      loop
        v_pick := ci.selected_options ->> opt.name;
        if v_pick is null or btrim(v_pick) = '' then
          raise exception 'Please select all options for %.', p.name;
        end if;
        select pv.price_adjustment into v_adj
          from public.product_option_values pv
         where pv.option_id = opt.id and pv.value = v_pick
         order by pv.sort_order, pv.id limit 1;
        if not found then
          raise exception 'An option you chose for % is no longer available.', p.name;
        end if;
        if coalesce(v_adj, 0) > 0 then v_unit := v_adj; end if;
      end loop;
      v_cat_id := coalesce(p.category_id, '00000000-0000-0000-0000-000000000000'::uuid);
    else
      raise exception 'Unknown item type in your cart.';
    end if;

    if v_unit < 0 then raise exception 'Invalid price for %.', v_name; end if;
    v_subtotal := v_subtotal + v_unit * v_qty;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', v_product_id, 'item_type', v_kind, 'item_ref', v_ref_id,
      'item_details', v_details, 'name', v_name, 'image', v_image,
      'qty', v_qty, 'unit', v_unit, 'options', coalesce(ci.selected_options, '{}'::jsonb)));
    -- Manga and CD are physical goods without a product category; use the store's global delivery fee.
    if not (v_cat_id = any (v_cat_ids)) then v_cat_ids := v_cat_ids || v_cat_id; end if;
  end loop;

  -- 2) Delivery fee: calcFee() + categoryDeliveryFee() from the app ------------------------------------
  if ds is null then
    v_global := 0;   -- app: no settings row -> base fee 0
  elsif v_has_pin and v_has_store then
    v_km        := public.yn_haversine_km((ds->>'store_lat')::double precision, (ds->>'store_lng')::double precision, p_pin_lat, p_pin_lng);
    v_base_fee  := coalesce((ds->>'base_fee')::numeric, 1);
    v_base_km   := coalesce((ds->>'base_km')::numeric, 2);
    v_extra_fee := coalesce((ds->>'extra_fee')::numeric, 0.5);
    v_extra_km  := greatest(0.1, coalesce((ds->>'extra_km')::numeric, 1));
    v_steps     := greatest(0, ceil((v_km::numeric - v_base_km) / v_extra_km));
    v_global    := greatest(0, v_base_fee + v_steps * v_extra_fee);
  else
    v_global := greatest(0, coalesce((ds->>'base_fee')::numeric, 0));   -- app fallback when no map pin
  end if;

  foreach v_cat_id in array v_cat_ids loop
    select * into cat from public.categories where id = v_cat_id;
    if found and cat.delivery_fee_enabled is false then continue; end if;      -- free delivery for this category
    v_cat_fee := case when found and cat.delivery_fee is not null then cat.delivery_fee::numeric else v_global end;
    v_fee := greatest(v_fee, greatest(0, v_cat_fee));
  end loop;
  v_fee := round(v_fee, 2);
  v_total := round(v_subtotal + v_fee, 2);

  -- 3) Insert order (retry on the rare order_number collision) -----------------------------------------
  for i in 1..5 loop
    v_num := 'YN-' || lpad(((extract(epoch from clock_timestamp()) * 1000)::bigint % 100000000)::text, 8, '0');
    begin
      insert into public.orders(
        order_number, user_id, subtotal, fees, total, payment_method,
        delivery_lat, delivery_lng, delivery_address, delivery_phone, delivery_name, delivery_notes,
        tracking_enabled, payment_receipt_url, coupon_discount, coupon_code, coupon_id, status, payment_status)
      values (
        v_num, v_uid, v_subtotal, v_fee, v_total, 'Bakong KHQR',
        case when v_has_pin then p_pin_lat end, case when v_has_pin then p_pin_lng end,
        prof->>'delivery_address', prof->>'phone', nullif(prof->>'name', ''), nullif(coalesce(prof->>'delivery_notes', ''), ''),
        v_has_pin, null, 0, null, null, 'payment pending', 'pending')
      returning id into v_order_id;
      exit;
    exception when unique_violation then
      if i = 5 then raise; end if;
      perform pg_sleep(0.003);
    end;
  end loop;

  insert into public.order_items(order_id, product_id, product_name, product_image, quantity, unit_price, selected_options, subtotal, item_type, item_ref, item_details)
  select v_order_id, nullif(l->>'product_id','')::uuid, l->>'name', l->>'image', (l->>'qty')::integer,
         (l->>'unit')::numeric, l->'options', (l->>'unit')::numeric * (l->>'qty')::integer,
         coalesce(l->>'item_type','product'), nullif(l->>'item_ref','')::uuid, coalesce(l->'item_details','{}'::jsonb)
    from jsonb_array_elements(v_lines) l;

  -- 4) Coupon (raises -> whole order rolls back, nothing half-created) ----------------------------------
  if p_coupon_code is not null and btrim(p_coupon_code) <> '' then
    v_discount := public.apply_coupon_to_order(v_order_id, btrim(p_coupon_code));
  end if;

  -- 5) Drift check against what the customer saw (report: log only; enforce: refuse) ----------------------
  select * into v_row from public.orders where id = v_order_id;
  if p_expected_total is not null and abs(coalesce(v_row.total, 0) - p_expected_total) > 0.011 then
    perform public.yn_security_log('order_integrity', 'medium', jsonb_build_object(
      'order_id', v_order_id, 'reason', 'client_total_differs', 'via', 'yn_place_order',
      'client_total', p_expected_total, 'server_total', v_row.total));
    v_int_mode := public.yn_security_setting('integrity_mode', 'report');
    if v_int_mode = 'enforce' then
      raise exception 'Prices have changed since you opened checkout. Please review your cart and try again.';
    end if;
  end if;

  -- 6) Remove the purchased cart lines (same transaction) ------------------------------------------------
  delete from public.cart_items where id = any (p_cart_item_ids);

  return jsonb_build_object('id', v_order_id, 'order_number', v_num, 'subtotal', v_subtotal,
                            'fees', v_fee, 'discount', v_discount, 'total', v_row.total);
end; $$;


revoke all on function public.yn_place_order(uuid[], double precision, double precision, text, numeric) from public, anon;
grant execute on function public.yn_place_order(uuid[], double precision, double precision, text, numeric) to authenticated;

commit;
