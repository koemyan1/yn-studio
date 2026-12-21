-- Order steps for manga and CD cart orders. Run once in Supabase -> SQL Editor. Safe to run again.
insert into public.order_statuses(name,label,color,sort_order,active,marks_paid) values
('processing','Processing','#7c3aed',40,true,true),
('printed','Printing complete','#0ea5e9',48,true,true),
('out for delivery','Out for delivery','#f59e0b',52,true,true)
on conflict (name) do update set active=true, marks_paid=true;
