-- YN Studio: coupons on CD orders. Run ONCE in Supabase -> SQL Editor. Safe to re-run.
--
-- Run AFTER: supabase-coupon-delivery.sql (47j) and supabase-cd-service.sql (47h).
--
-- A CD order lives in service_orders, so the old coupon redemption (which points at the shop's orders table) cannot hold it.
-- This script adds a coupon discount to service orders and a function ONLY THE SERVER can call: it recomputes the discount from
-- the prices frozen on the order, uses the same coupon rules as the shop checkout (items coupons and delivery coupons, minimum order,
-- expiry, usage limit) and lowers the order total before the Bakong QR / wallet payment is made. The browser never sends an amount.

-- 1) the order remembers the coupon and what it took off
alter table public.service_orders add column if not exists coupon_id       uuid references public.coupons(id) on delete set null;
alter table public.service_orders add column if not exists coupon_code     text;
alter table public.service_orders add column if not exists coupon_discount numeric(10,2) not null default 0 check (coupon_discount >= 0);

-- 2) total = subtotal + delivery - coupon (replaces the old "total = subtotal + delivery_fee" check)
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.service_orders'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%total%' and pg_get_constraintdef(oid) ilike '%delivery_fee%' and pg_get_constraintdef(oid) ilike '%subtotal%'
  loop
    execute format('alter table public.service_orders drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.service_orders drop constraint if exists service_orders_total_check_coupon;
alter table public.service_orders add constraint service_orders_total_check_coupon check (total = subtotal + delivery_fee - coupon_discount);

-- 3) a redemption can now belong to a service order instead of a shop order
alter table public.coupon_redemptions alter column order_id drop not null;
alter table public.coupon_redemptions add column if not exists service_order_id uuid references public.service_orders(id) on delete cascade;
create unique index if not exists coupon_redemptions_service_order_uidx on public.coupon_redemptions(service_order_id) where service_order_id is not null;
alter table public.coupon_redemptions drop constraint if exists coupon_redemptions_one_order;
alter table public.coupon_redemptions add constraint coupon_redemptions_one_order check (order_id is not null or service_order_id is not null);

-- 4) apply a coupon to a CD order (server only)
create or replace function public.cd_apply_coupon(p_order_id uuid, p_code text)
returns numeric language plpgsql security definer set search_path = public as $$
declare o public.service_orders%rowtype; c public.coupons%rowtype; d numeric; v_total numeric;
begin
  select * into o from public.service_orders where id = p_order_id and service_key = 'cd' for update;
  if not found then raise exception 'Order not found'; end if;
  if o.payment_status <> 'unpaid' or o.status <> 'awaiting_payment' then raise exception 'This order can no longer take a coupon.'; end if;
  if exists (select 1 from public.coupon_redemptions where service_order_id = o.id) then raise exception 'Coupon already applied'; end if;
  select * into c from public.coupons where upper(code) = upper(trim(p_code)) for update;
  if not found then raise exception 'Coupon code not found'; end if;

  d := round(public.yn_coupon_discount(c.id, o.subtotal, coalesce(o.delivery_fee, 0)), 2);
  v_total := o.subtotal + o.delivery_fee - d;
  if v_total <= 0 then raise exception 'This coupon would make the order free. Please use a smaller coupon.'; end if;

  insert into public.coupon_redemptions(coupon_id, user_id, service_order_id, code, discount_amount) values (c.id, o.user_id, o.id, c.code, d);
  update public.coupons set used_count = used_count + 1 where id = c.id;
  update public.service_orders set coupon_id = c.id, coupon_code = c.code, coupon_discount = d, total = v_total, updated_at = now() where id = o.id;
  update public.coupon_assignments set status = 'used', used_at = now() where coupon_id = c.id and user_id = o.user_id and status in ('available', 'claimed');
  return d;
end $$;
revoke all on function public.cd_apply_coupon(uuid, text) from public, anon, authenticated;
grant execute on function public.cd_apply_coupon(uuid, text) to service_role;
