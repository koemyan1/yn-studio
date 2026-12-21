-- Adds the "delivering" step to CD orders. Run once in Supabase -> SQL Editor. Safe to run again.
alter table public.service_orders drop constraint if exists service_orders_status_check;
alter table public.service_orders add constraint service_orders_status_check
  check (status in ('awaiting_payment', 'paid', 'in_progress', 'ready', 'delivering', 'done', 'cancelled'));

-- push / in-app message when the CD leaves for delivery (a separate trigger, so the existing one is untouched)
create or replace function public.yn_cd_delivering_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications(user_id, target_role, title, message, type, link)
    values (new.user_id, 'customer', 'Your CD is on the way',
      'ស៊ីឌីរបស់អ្នកកំពុងដឹកទៅ · SV-' || upper(substr(replace(new.id::text, '-', ''), 1, 8)), 'service', '/services');
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists yn_cd_delivering_notify on public.service_orders;
create trigger yn_cd_delivering_notify after update of status on public.service_orders
  for each row when (new.status = 'delivering' and old.status is distinct from 'delivering')
  execute function public.yn_cd_delivering_notify();
