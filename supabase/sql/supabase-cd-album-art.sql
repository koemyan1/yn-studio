-- YN Studio: album art for ready-made CDs (Admin -> CDs -> Ready-made CDs).
-- Run ONCE in the Supabase SQL editor, after supabase-cd-service.sql. Safe to run again.
--
-- A ready-made CD now has TWO pictures the admin sets up separately and drags to fit:
--   image_url       (already there)  the ALBUM COVER, the square sleeve in front
--   disc_image_url  (new)            the picture printed on the DISC; empty = a silver disc with the cover as a small label
--   cover_frame     (new)            where the cover picture was dragged to:  {"x":0.12,"y":-0.05,"z":1.4}   (null = not moved)
--   disc_frame      (new)            where the disc picture was dragged to, same shape
-- x / y = how far the picture was dragged (a fraction of its square, -3..3), z = zoom (1..3).

alter table public.cd_products add column if not exists disc_image_url text  not null default '';
alter table public.cd_products add column if not exists cover_frame    jsonb;
alter table public.cd_products add column if not exists disc_frame     jsonb;

alter table public.cd_products drop constraint if exists cd_products_frames_ok;
alter table public.cd_products add constraint cd_products_frames_ok check (
  (cover_frame is null or (jsonb_typeof(cover_frame) = 'object'
     and (cover_frame->>'x')::numeric between -3 and 3 and (cover_frame->>'y')::numeric between -3 and 3 and (cover_frame->>'z')::numeric between 1 and 3))
  and
  (disc_frame is null or (jsonb_typeof(disc_frame) = 'object'
     and (disc_frame->>'x')::numeric between -3 and 3 and (disc_frame->>'y')::numeric between -3 and 3 and (disc_frame->>'z')::numeric between 1 and 3))
);
alter table public.cd_products drop constraint if exists cd_products_disc_url_ok;
alter table public.cd_products add constraint cd_products_disc_url_ok check (disc_image_url = '' or disc_image_url ~ '^https://');

-- nothing else changes: the existing RLS policies (everyone reads what is on, only admins write) already cover the new columns.
