-- YN Studio Manga cart + Riel wallet checkout.
-- Run after supabase-manga.sql, supabase-manga-fixed-price-renumber.sql,
-- and supabase-wallet-separate-riel.sql in Supabase SQL Editor.
-- Prices are read from the live manga catalog and fixed at 12,000 KHR per volume.

create table if not exists public.manga_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_number text not null unique,
  items jsonb not null default '[]'::jsonb,
  quantity integer not null check (quantity > 0),
  total_khr integer not null check (total_khr > 0),
  payment_status text not null default 'paid' check (payment_status in ('paid','refunded')),
  status text not null default 'processing',
  created_at timestamptz not null default now()
);

alter table public.manga_orders enable row level security;
drop policy if exists manga_orders_read_own on public.manga_orders;
create policy manga_orders_read_own on public.manga_orders for select
  to authenticated using (user_id = auth.uid() or public.manga_is_admin());
revoke insert, update, delete on public.manga_orders from anon, authenticated;
grant select on public.manga_orders to authenticated;

create or replace function public.manga_checkout_with_wallet(p_volume_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
  v_total integer;
  v_wallet uuid;
  v_before numeric;
  v_after numeric;
  v_order_id uuid;
  v_order_no text;
  v_items jsonb;
begin
  if v_uid is null then raise exception 'Please sign in again.' using errcode = '42501'; end if;
  if p_volume_ids is null or cardinality(p_volume_ids) < 1 or cardinality(p_volume_ids) > 50 then
    raise exception 'Your manga cart is empty or too large.' using errcode = '22023';
  end if;

  select count(*), coalesce(sum(12000), 0),
         jsonb_agg(jsonb_build_object('volume_id', v.id, 'series_id', s.id, 'title', s.title,
           'vol_no', v.vol_no, 'cover_url', v.cover_url, 'unit_price_khr', 12000))
    into v_count, v_total, v_items
  from unnest(p_volume_ids) requested(id)
  join public.manga_volumes v on v.id = requested.id and v.enabled
  join public.manga_series s on s.id = v.series_id and s.enabled;

  if v_count <> cardinality(p_volume_ids) then
    raise exception 'One or more manga volumes are no longer available. Refresh your cart.' using errcode = 'P0002';
  end if;

  insert into public.wallets(user_id, balance, balance_khr)
  values (v_uid, 0, 0) on conflict (user_id) do nothing;
  select id, coalesce(balance_khr, 0) into v_wallet, v_before
  from public.wallets where user_id = v_uid
  order by coalesce(balance_khr, 0) desc limit 1 for update;
  if v_wallet is null then raise exception 'Your Riel wallet could not be found.'; end if;
  if v_before < v_total then raise exception 'Your Riel wallet balance is not enough. Please top up your Riel wallet.'; end if;

  v_after := v_before - v_total;
  update public.wallets set balance_khr = v_after where id = v_wallet;
  v_order_id := gen_random_uuid();
  v_order_no := 'MG-' || upper(left(replace(v_order_id::text, '-', ''), 8));
  insert into public.manga_orders(id, user_id, order_number, items, quantity, total_khr, payment_status, status)
  values (v_order_id, v_uid, v_order_no, v_items, v_count, v_total, 'paid', 'processing');

  begin
    insert into public.wallet_transactions(wallet_id, user_id, amount, balance_before, balance_after, type, description, currency)
    values (v_wallet, v_uid, -v_total, v_before, v_after, 'order_payment', v_order_no || ' (manga order)', 'KHR');
  exception when check_violation or invalid_text_representation then
    insert into public.wallet_transactions(wallet_id, user_id, amount, balance_before, balance_after, type, description, currency)
    values (v_wallet, v_uid, -v_total, v_before, v_after, 'debt_payment', v_order_no || ' (manga order)', 'KHR');
  end;

  begin
    insert into public.notifications(user_id, target_role, title, message, type, link)
    values (null, 'admin', 'Manga order paid', v_order_no || ' · ' || v_count || ' volume(s) · ' || v_total || ' KHR', 'service', '/admin/manga');
  exception when others then null;
  end;

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_order_no,
    'quantity', v_count, 'total_khr', v_total, 'balance_khr', v_after, 'payment_status', 'paid');
end;
$$;
revoke all on function public.manga_checkout_with_wallet(uuid[]) from public, anon;
grant execute on function public.manga_checkout_with_wallet(uuid[]) to authenticated;
