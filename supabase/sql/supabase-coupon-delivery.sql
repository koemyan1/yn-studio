-- YN Studio: coupons for DELIVERY (free delivery, or a discount on the delivery fee). Run ONCE in Supabase -> SQL Editor. Safe to re-run.
--
-- Run AFTER: supabase-rewards-coupons.sql, supabase-v18-coupon-fixes.sql and supabase-server-side-order.sql.
--
-- Two new coupon types (the admin creates them in Admin -> Coupons):
--   delivery_percent : value = % off the DELIVERY fee (100 = free delivery)
--   delivery_fixed   : value = $ off the DELIVERY fee (never more than the fee itself)
-- The old types (percent, fixed) still take money off the items, exactly as before.
-- The discount is always worked out here from the fee the SERVER froze on the order; the browser only shows a preview.

-- 1) allow the new types
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.coupons'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%''percent''%'
  loop
    execute format('alter table public.coupons drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.coupons drop constraint if exists coupons_type_check;
alter table public.coupons add constraint coupons_type_check
  check (type in ('percent', 'fixed', 'delivery_percent', 'delivery_fixed'));
alter table public.coupons drop constraint if exists coupons_delivery_percent_max;
alter table public.coupons add constraint coupons_delivery_percent_max check (type <> 'delivery_percent' or value <= 100);

-- 2) the discount maths now also knows the delivery fee
drop function if exists public.yn_coupon_discount(uuid, numeric);
create or replace function public.yn_coupon_discount(p_coupon_id uuid, p_subtotal numeric, p_fee numeric default 0)
returns numeric language plpgsql security definer set search_path = public as $$
declare c public.coupons%rowtype; d numeric;
begin
  select * into c from public.coupons where id = p_coupon_id for update;
  if not found or not c.active then raise exception 'Coupon is not active'; end if;
  if c.starts_at is not null and c.starts_at > now() then raise exception 'Coupon is not active yet'; end if;
  if c.expires_at is not null and c.expires_at <= now() then raise exception 'Coupon has expired'; end if;
  if c.usage_limit is not null and c.used_count >= c.usage_limit then raise exception 'Coupon usage limit reached'; end if;
  if coalesce(p_subtotal, 0) < c.min_order then raise exception 'Minimum order is %', c.min_order; end if;

  if c.type in ('delivery_percent', 'delivery_fixed') then
    if coalesce(p_fee, 0) <= 0 then raise exception 'This order has no delivery fee to discount.'; end if;
    if c.type = 'delivery_percent' then d = p_fee * c.value / 100; else d = c.value; end if;
    if c.max_discount is not null then d = least(d, c.max_discount); end if;
    return round(greatest(0, least(d, p_fee)), 2);
  end if;

  if c.type = 'percent' then d = coalesce(p_subtotal, 0) * c.value / 100; else d = c.value; end if;
  if c.max_discount is not null then d = least(d, c.max_discount); end if;
  return greatest(0, least(d, coalesce(p_subtotal, 0)));
end $$;

-- 3) checkout preview (the browser passes the fee it shows; the real order recomputes it)
drop function if exists public.validate_coupon(text, numeric);
create or replace function public.validate_coupon(p_code text, p_subtotal numeric, p_fee numeric default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.coupons%rowtype; d numeric;
begin
  select * into c from public.coupons where upper(code) = upper(trim(p_code)) limit 1;
  if not found then raise exception 'Coupon code not found'; end if;
  d = public.yn_coupon_discount(c.id, p_subtotal, p_fee);
  return jsonb_build_object('id', c.id, 'code', c.code, 'type', c.type, 'value', c.value, 'max_discount', c.max_discount,
                            'discount', d, 'min_order', c.min_order, 'expires_at', c.expires_at);
end $$;

-- 4) applying it to the order: delivery coupons use the order's frozen delivery fee
create or replace function public.apply_coupon_to_order(p_order_id uuid, p_code text)
returns numeric language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; c public.coupons%rowtype; d numeric;
begin
  select * into o from public.orders where id = p_order_id and user_id = auth.uid() for update;
  if not found then raise exception 'Order not found'; end if;
  select * into c from public.coupons where upper(code) = upper(trim(p_code)) for update;
  if not found then raise exception 'Coupon code not found'; end if;
  d = public.yn_coupon_discount(c.id, o.subtotal, coalesce(o.fees, 0));
  if exists (select 1 from public.coupon_redemptions where order_id = o.id) then raise exception 'Coupon already applied'; end if;
  insert into public.coupon_redemptions(coupon_id, user_id, order_id, code, discount_amount) values (c.id, auth.uid(), o.id, c.code, d);
  update public.coupons set used_count = used_count + 1 where id = c.id;
  update public.orders set coupon_id = c.id, coupon_code = c.code, coupon_discount = d, total = greatest(0, subtotal + coalesce(fees, 0) - d) where id = o.id;
  update public.coupon_assignments set status = 'used', used_at = now() where coupon_id = c.id and user_id = auth.uid() and status in ('available', 'claimed');
  return d;
end $$;

revoke all on function public.yn_coupon_discount(uuid, numeric, numeric) from public, anon;
revoke all on function public.validate_coupon(text, numeric, numeric) from public, anon;
revoke all on function public.apply_coupon_to_order(uuid, text) from public, anon;
grant execute on function public.yn_coupon_discount(uuid, numeric, numeric) to authenticated;
grant execute on function public.validate_coupon(text, numeric, numeric) to authenticated;
grant execute on function public.apply_coupon_to_order(uuid, text) to authenticated;
