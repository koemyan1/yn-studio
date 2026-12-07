-- YN Studio: pay a service order (the CD service) from the customer's DOLLAR wallet. Run ONCE in Supabase -> SQL Editor. Safe to re-run.
--
-- Run AFTER: supabase-service-shop.sql (it creates service_orders and its workflow guard) and supabase-wallet-order-payment.sql
-- (it creates the wallets / wallet_transactions pieces this uses). Nothing else changes: KHQR payments keep working exactly as before.
--
-- Service orders are priced in dollars (service_orders.currency = 'USD'), so they are paid from the dollar balance (wallets.balance),
-- the same balance the shop checkout uses. The function takes exactly service_orders.total: the price the SERVER froze on the order
-- when it was created - the browser never sends an amount. It locks the order and the wallet, checks the balance, writes the wallet
-- history line, marks the order paid and tells the admin. A second call for the same order does nothing ("already paid").
--
-- Why the order is updated in two steps: the guard trigger on service_orders (yn_service_order_guard) refuses to move an order on
-- unless payment_status is ALREADY 'paid' (so an admin can never mark an order paid by hand). Payment is recorded first, then the
-- status moves to 'paid', which also sends the customer their "Payment received" notification through the existing trigger.

create or replace function public.pay_service_order_with_wallet(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.service_orders;
  v_wallet uuid; old_b numeric; new_b numeric;
  v_no text; v_desc text;
begin
  if auth.uid() is null then raise exception 'Please log in first.'; end if;

  select * into o from public.service_orders where id = p_order_id and user_id = auth.uid() for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.payment_status = 'paid' then return jsonb_build_object('paid', true, 'already', true); end if;
  if o.status <> 'awaiting_payment' or o.created_at < now() - interval '48 hours' then
    raise exception 'This order can no longer be paid. Please make a new one.';
  end if;
  if upper(coalesce(o.currency, 'USD')) <> 'USD' then raise exception 'This order cannot be paid from the dollar wallet.'; end if;
  if coalesce(o.total, 0) <= 0 then raise exception 'This order has nothing to pay.'; end if;

  insert into public.wallets(user_id, balance) values (auth.uid(), 0) on conflict (user_id) do nothing;
  select id, coalesce(balance, 0) into v_wallet, old_b from public.wallets where user_id = auth.uid() order by balance desc nulls last limit 1 for update;
  if v_wallet is null then raise exception 'Your wallet could not be found.'; end if;
  if old_b < o.total then
    raise exception 'Your wallet balance is not enough for this order. Add money to your wallet first.';
  end if;

  v_no := 'SV-' || upper(left(replace(o.id::text, '-', ''), 8));
  new_b := old_b - o.total;
  v_desc := v_no || ' (wallet payment)';
  update public.wallets set balance = new_b where id = v_wallet;

  begin
    insert into public.wallet_transactions(wallet_id, user_id, amount, balance_before, balance_after, type, description)
      values (v_wallet, auth.uid(), -o.total, old_b, new_b, 'order_payment', v_desc);
  exception when check_violation or invalid_text_representation then
    insert into public.wallet_transactions(wallet_id, user_id, amount, balance_before, balance_after, type, description)
      values (v_wallet, auth.uid(), -o.total, old_b, new_b, 'debt_payment', v_desc);
  end;

  -- step 1: record the payment (status is not touched, so the guard lets it through)
  update public.service_orders
     set payment_status = 'paid', payment_method = 'Wallet', paid_at = now()
   where id = o.id and payment_status = 'unpaid' and status = 'awaiting_payment';
  -- step 2: move the order on (the guard now sees a paid order; the customer gets "Payment received")
  update public.service_orders set status = 'paid' where id = o.id and payment_status = 'paid' and status = 'awaiting_payment';

  begin
    insert into public.notifications(user_id, target_role, title, message, type, link)
      values (null, 'admin', 'Service order paid with wallet',
              v_no || ' (' || coalesce(nullif(o.price_label, ''), o.service_key) || ') was paid from the customer wallet.', 'service', '/admin/service-orders');
  exception when others then null;
  end;

  return jsonb_build_object('paid', true, 'balance', new_b, 'order_number', v_no);
end; $$;
revoke all on function public.pay_service_order_with_wallet(uuid) from public, anon;
grant execute on function public.pay_service_order_with_wallet(uuid) to authenticated;
