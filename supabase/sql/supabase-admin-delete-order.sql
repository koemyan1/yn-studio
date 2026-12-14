-- YN Studio: let an admin COMPLETELY delete an order.
-- Run once in Supabase -> SQL Editor (after the orders / coupons SQL). Safe to re-run.
--
-- What it does, in one transaction:
--   * admin-only (profiles.role = 'admin')
--   * gives back the coupon use if the order used one
--   * clears anything that still points at the order (order_items, deposit links, etc.) -
--     rows that must have an order are deleted, optional links are set to NULL, so the
--     wallet ledger / money history is never deleted
--   * removes the order's notifications, then the order itself
-- Because the row is gone from `orders`, the customer's Orders page no longer lists it
-- (that page refreshes every few seconds), and their order count drops too.
--
-- NOTE: this does NOT refund anything. If the order was already paid, refund the customer
-- first (Admin -> Customers -> Adjust wallet) if you want them to get their money back.

create or replace function public.admin_delete_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order  public.orders%rowtype;
  v_json   jsonb;
  fk       record;
begin
  if not exists (select 1 from public.profiles where user_id = auth.uid() and role = 'admin') then
    raise exception 'Only administrators can delete orders';
  end if;
  if p_order_id is null then raise exception 'Order id is required'; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found (it may already be deleted)'; end if;
  v_json := to_jsonb(v_order);

  -- 1) give the coupon use back
  if to_regclass('public.coupon_redemptions') is not null then
    update public.coupons c
       set used_count = greatest(coalesce(c.used_count, 0) - 1, 0)
     where c.id in (select r.coupon_id from public.coupon_redemptions r where r.order_id = p_order_id);
  end if;

  -- 2) clear every table that points at this order and would block the delete
  --    (cascade / set-null links are handled by the database itself)
  for fk in
    select c.conrelid::regclass as tbl, a.attname as col, a.attnotnull as notnull
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid = 'public.orders'::regclass
       and array_length(c.conkey, 1) = 1
       and c.confdeltype in ('a', 'r')          -- NO ACTION / RESTRICT
  loop
    if fk.notnull then
      execute format('delete from %s where %I = $1', fk.tbl, fk.col) using p_order_id;
    else
      execute format('update %s set %I = null where %I = $1', fk.tbl, fk.col, fk.col) using p_order_id;
    end if;
  end loop;

  -- 3) the notifications about this order (they only mention it by number)
  if coalesce(v_order.order_number, '') <> '' then
    delete from public.notifications
     where type = 'order'
       and position('#' || v_order.order_number || ' ' in coalesce(message, '')) > 0;
  end if;

  -- 4) the order itself (order_items etc. go with it)
  delete from public.orders where id = p_order_id;

  return jsonb_build_object(
    'deleted', true,
    'order_number', v_order.order_number,
    'receipt_path', v_json->>'payment_receipt_url'
  );
end;
$$;

revoke all on function public.admin_delete_order(uuid) from public, anon;
grant execute on function public.admin_delete_order(uuid) to authenticated;
