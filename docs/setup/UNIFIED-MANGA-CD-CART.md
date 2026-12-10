# Unified Manga + ready-made CD shopping cart

Manga volumes and ready-made CDs are now catalogue items in the normal YN Studio customer cart. Customers can combine them with regular products, adjust quantities, remove individual lines, and complete one checkout using the existing marketplace Wallet or Bakong KHQR payment method.

## Manga price

Every Manga volume is **$3.00 USD**. The old fixed 12,000 KHR catalogue price is replaced. The database checkout function independently validates the enabled Manga volume and charges $3.00; it does not trust the browser's cart price.

## Database update

Run `supabase/sql/supabase-unified-manga-cd-cart.sql` in Supabase SQL Editor after the existing marketplace schema, Manga catalogue, CD service/catalogue (including the CD album-art columns), wallet payment, and `supabase-server-side-order.sql` have been installed.

The migration adds polymorphic item metadata to `cart_items` and `order_items`, permits external catalogue items to have a null `product_id`, sets the Manga price to $3.00, and updates `yn_place_order()` to validate regular products, Manga volumes, and ready-made CDs in one transaction. Existing `manga_orders` and `service_orders` tables are not deleted or rewritten, so historical records remain available.

## Payment behavior

The regular `/checkout` page remains the only checkout for regular products, Manga, and ready-made CDs. The customer chooses Wallet or KHQR once. Wallet payment uses `pay_order_with_wallet()` once for the combined order; KHQR uses the existing normal order KHQR flow once for the combined total.

## CD scope

Admin-managed ready-made CDs are added to the unified marketplace cart. The existing “Make my own album” workflow remains a custom production service because it captures customer-uploaded artwork, song lists, cover choices, and fulfilment instructions; its service-order workflow and historical orders are retained.


## Ready-made CD contents and pricing

After the unified cart migration, run `supabase/sql/supabase-cd-customer-options.sql`. Customers choose album case only ($1.50), disc only ($4.00), or both ($5.00) from the CD detail view. The selected part is reflected in the preview, stored separately in the unified cart, and repriced by the server during order creation. See `docs/setup/CD-CUSTOMER-OPTIONS.md`.
