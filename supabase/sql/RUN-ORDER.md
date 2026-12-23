# SQL run order (best effort)

These are the scripts you paste into **Supabase -> SQL Editor**. They live here, not in `supabase/migrations/`, on purpose: the Supabase CLI runs everything in `migrations/` in file-name order, and these files have no timestamps.

> **Read this first.** The order below is derived from (a) ordering the files state themselves in their header comments, (b) a dependency scan (a file that touches a table another file creates), and (c) topic grouping where neither applies. It has **not** been run end to end on an empty database, and the base tables are missing from the repo, so a clean rebuild is not possible yet. For an existing live project you normally only run the *newest* files. Run `supabase-security-audit.sql` to see what your project already has.

Several functions are defined in more than one file; **the file run last wins**. The chains that matter:

| Function | Defined in (in run order) |
|---|---|
| `pay_order_with_wallet` | wallet-order-payment -> **security-hardening** |
| `admin_adjust_wallet` | order-payment -> **wallet-transaction-fix** |
| `claim_chat_reward` | rewards-coupons -> **wallet-transaction-fix** |
| `admin_upsert_debt` | debt-admin -> debt-dates -> debt-interest-fix -> **debt-multi-currency** |
| `admin_add_debt` | debt-enhanced -> debt-interest-fix -> **debt-delete-and-fresh-start** |
| `bakong_apply_payment` | bakong -> debt-multi-currency -> wallet-riel -> debt-riel-pay -> **wallet-separate-riel** |
| `customer_pay_debt_khr` | debt-riel-pay -> **wallet-separate-riel** |

Legend for the *Why here* column: **stated** = the file's own header says so; **detected** = dependency scan; **inferred** = grouped by topic only.

## 0. Baseline (NOT in this repo yet)

| # | File | Why here |
|---|---|---|
| - | (your exported schema) | profiles, wallets, orders, products, carts... see docs/SCHEMA-COVERAGE.md and supabase/README.md |

## 1. Foundation

| # | File | Why here |
|---|---|---|
| 1 | `supabase-marketplace-upgrade.sql` | several later files depend on it (detected: needs a table the earlier file creates) |
| 2 | `supabase-fix-connections.sql` | inferred (no dependency found; grouped by topic) |
| 3 | `supabase-realtime-orders-cart.sql` | inferred (no dependency found; grouped by topic) |
| 4 | `supabase-order-payment.sql` | header: run before deploying the checkout update (stated in the file) |
| 5 | `supabase-default-look.sql` | inferred (no dependency found; grouped by topic) |

## 2. Orders, wallet & coupons

| # | File | Why here |
|---|---|---|
| 6 | `supabase-wallet-order-payment.sql` | detected: needs a table the earlier file creates |
| 7 | `supabase-rewards-coupons.sql` | header: after marketplace/order-payment SQL (stated in the file) |
| 8 | `supabase-v18-coupon-fixes.sql` | detected: needs a table the earlier file creates |
| 9 | `supabase-wallet-transaction-fix.sql` | header: AFTER the wallet/order SQL and rewards SQL (stated in the file); redefines admin_adjust_wallet and claim_chat_reward |
| 10 | `supabase-order-statuses-barcode.sql` | inferred (no dependency found; grouped by topic) |
| 11 | `supabase-order-tracking-statuses.sql` | detected: needs a table the earlier file creates |
| 12 | `supabase-snack-order-statuses.sql` | detected: needs a table the earlier file creates |
| 13 | `supabase-product-choice-images.sql` | inferred (no dependency found; grouped by topic) |
| 14 | `supabase-checkout-default-address.sql` | inferred (no dependency found; grouped by topic) |
| 15 | `supabase-city-province-location-fix.sql` | inferred (no dependency found; grouped by topic) |
| 16 | `supabase-category-delivery-fee.sql` | inferred (no dependency found; grouped by topic) |

## 3. Delivery map

| # | File | Why here |
|---|---|---|
| 17 | `supabase-grab-map-delivery.sql` | detected: needs a table the earlier file creates (3 later files need delivery_settings from it) |
| 18 | `supabase-map-checkout.sql` | detected: needs a table the earlier file creates |
| 19 | `supabase-loading-screen.sql` | detected: needs a table the earlier file creates |
| 20 | `supabase-nav-visibility.sql` | detected: needs a table the earlier file creates |

## 4. Payments (Bakong / ABA)

| # | File | Why here |
|---|---|---|
| 21 | `supabase-bakong.sql` | creates bakong_payments; later wallet/debt files depend on it |
| 22 | `supabase-aba-payway.sql` | inferred (no dependency found; grouped by topic) |

## 5. Debt & Riel wallet (order is spelled out in the file headers)

| # | File | Why here |
|---|---|---|
| 23 | `supabase-debt-admin.sql` | header: after the existing debt schema (stated in the file) - the debt tables themselves come from the baseline |
| 24 | `supabase-debt-customer-payment.sql` | header: after the existing debt schema (stated in the file) |
| 25 | `supabase-debt-dates.sql` | header: after the previous debt functions (stated in the file) |
| 26 | `supabase-debt-enhanced.sql` | detected: needs a table the earlier file creates |
| 27 | `supabase-debt-interest-fix.sql` | detected: needs a table the earlier file creates |
| 28 | `supabase-debt-multi-currency.sql` | header: AFTER supabase-debt-interest-fix.sql (stated in the file) |
| 29 | `supabase-debt-delete-and-fresh-start.sql` | header: AFTER supabase-debt-multi-currency.sql (stated in the file) |
| 30 | `supabase-debt-khqr-fix.sql` | inferred (no dependency found; grouped by topic) |
| 31 | `supabase-wallet-riel.sql` | header: after supabase-bakong.sql and supabase-debt-multi-currency.sql (stated in the file) |
| 32 | `supabase-debt-riel-pay.sql` | header: AFTER supabase-wallet-riel.sql and supabase-debt-khqr-fix.sql (stated in the file) |
| 33 | `supabase-wallet-separate-riel.sql` | header: AFTER supabase-debt-riel-pay.sql (stated in the file); final writer of bakong_apply_payment |
| 33b | `supabase-wallet-transfer.sql` | NEW: wallet-to-wallet transfers by QR code; needs `supabase-wallet-separate-riel.sql` (balance_khr + currency column) and uses the existing wallet notification trigger |
| 33c | `supabase-wallet-realtime.sql` | NEW: live Wallet page (auto-updating balance/history + "money received" animation); needs the wallet tables, run any time after 33b |
| 34 | `supabase-debt-customer-access-fix.sql` | header: after the debt tables/functions exist (stated in the file) |

## 6. Themes

| # | File | Why here |
|---|---|---|
| 35 | `supabase-secret-themes-and-store-location.sql` | detected: needs a table the earlier file creates |
| 36 | `supabase-theme-studio-v3.sql` | inferred (no dependency found; grouped by topic) |
| 37 | `supabase-chiikawa-secret-theme.sql` | detected: needs a table the earlier file creates |
| 38 | `supabase-chiikawa-complete.sql` | detected: needs a table the earlier file creates |
| 39 | `supabase-coraline-secret-theme.sql` | header: after supabase-secret-themes-and-store-location.sql (stated in the file) |
| 40 | `supabase-spidey-secret-theme.sql` | detected: needs a table the earlier file creates |
| 41 | `supabase-snacks-page.sql` | inferred (no dependency found; grouped by topic) |

## 7. Other features

| # | File | Why here |
|---|---|---|
| 42 | `supabase-admin-assistant.sql` | inferred (no dependency found; grouped by topic) |
| 43 | `supabase-cv-maker.sql` | detected: needs a table the earlier file creates |
| 44 | `supabase-cv-private.sql` | detected: needs a table the earlier file creates |
| 45 | `supabase-push.sql` | inferred (no dependency found; grouped by topic) |
| 46 | `supabase-services.sql` | detected: needs a table the earlier file creates |
| 47 | `yn-studio-feature-fix.sql` | inferred (no dependency found; grouped by topic) |
| 47b | `supabase-product-reviews.sql` | NEW: product reviews + star ratings (only customers who bought can review); needs the baseline `products`, `orders`, `order_items`, `profiles` tables; creates the `review-photos` bucket |
| 47c | `supabase-service-shop.sql` | NEW: pay-first services (Printing, Copy, Social post, Poster, Logo): admin-set prices, options, orders, private file buckets. Needs `profiles`, `notifications`, `delivery_settings` (+ `store_map_url`), `supabase-bakong.sql` and `supabase-services.sql` first. Safe to re-run; services start switched OFF |
| 47d | `supabase-software-downloads.sql` | NEW: paid software downloads ($1 per file by default): file catalog, private file locations, purchases, a private `software-files` bucket and a public `software-guides` bucket for how-to videos. Needs `profiles`, `notifications` and `supabase-bakong.sql` first (`supabase-service-shop.sql` is not required: the admin check is created here too). Safe to re-run; files start switched ON only when you tick it |
| 47e | `supabase-book-covers.sql` | NEW: book cover service (250 riel per page by default): admin-made designs (cover picture + the questions to ask + where each text goes), orders with the customer's phone and location, a public `book-covers` bucket for the cover pictures. One order can hold several designs (new `items` column): **if you ran this file before, run it again** (safe, it only adds the column). Needs `profiles`, `notifications` and `supabase-bakong.sql` first. |
| 47f | `supabase-book-cover-wallet.sql` | NEW: lets a customer pay a book cover order from the **riel** wallet (`pay_book_cover_with_wallet`). Needs `supabase-book-covers.sql` and `supabase-wallet-separate-riel.sql` first. |
| 47g | `supabase-book-cover-uploads.sql` | NEW: lets a customer upload their own cover picture (public bucket `book-cover-uploads`, each customer can only write to their own folder). Needs `supabase-book-covers.sql` first. |
| 47h | `supabase-cd-service.sql` | NEW: CD service (`/services/cd`): ready-made CDs the admin adds, "make my own album" CDs (admin-set price for the blank CD, for each number-of-songs choice such as 16 or 30, and for a plain / gallery / own-picture cover), a cover gallery, and a public `cd-media` bucket for the pictures. Orders reuse `service_orders`, so it needs `supabase-service-shop.sql` (and therefore `supabase-bakong.sql`) first. Safe to re-run; the service starts switched OFF |
| 47i | `supabase-service-wallet-payment.sql` | NEW: lets a customer pay a service order (the CD service) from the **dollar** wallet (`pay_service_order_with_wallet`), as an alternative to KHQR. Needs `supabase-service-shop.sql` and `supabase-wallet-order-payment.sql` first. Safe to re-run; KHQR payments are not touched |
| 47j | `supabase-coupon-delivery.sql` | NEW: coupons for delivery (free delivery, or % / $ off the delivery fee). Run after 47i and `supabase-server-side-order.sql`; it replaces `validate_coupon`, `yn_coupon_discount` and `apply_coupon_to_order`. |
| 47k | `supabase-cd-coupon.sql` | NEW: coupons on CD orders (service orders get `coupon_code` / `coupon_discount`; server-only `cd_apply_coupon`). Run after 47j. |
| 47l | `supabase-cd-album-art.sql` | NEW: album art for ready-made CDs: a separate **disc picture** and where the admin dragged the cover and the disc pictures to (`disc_image_url`, `cover_frame`, `disc_frame` on `cd_products`). Run after 47h. Optional: without it ready-made CDs work as before (one picture); with it Admin, CDs shows the album designer. |
| 47d | `supabase-review-photos-gallery.sql` | NEW: up to 3 photos per review + "Customer photos" strip; needs `supabase-product-reviews.sql` first; adds `extra_photo_urls` and `set_review_extra_photos()`, limits the public `review-photos` bucket to images (8 MB) |
| 47e | `supabase-wedding.sql` | NEW: wedding invitation (`/wedding`) tables `rsvps` + `wishes` and the Admin -> Wedding page: guests can only add; only admins read RSVPs or delete; needs the baseline `profiles` table |

### Additional feature scripts present in this folder

These scripts are included in the repository but are not part of the numbered sequence above. Follow each file's own prerequisite comments before running it; do not run them blindly as a batch.

| File | Prerequisite / note |
|---|---|
| `supabase-manga.sql` | Manga catalogue and cover storage; requires the existing `profiles` table and admin-role convention described in the script. |
| `supabase-manga-fixed-price-renumber.sql` | Run after `supabase-manga.sql` and `supabase-services.sql`; fixes all manga prices at 12,000៛, adds safe UUID-based volume renumbering, and links new manga requests to their current volume. |
| `supabase-wedding-invitations.sql` | Public-link wedding invitation builder; review its own comments and existing invitation schema before running alongside `supabase-wedding.sql`. |
| `supabase-wedding-invites.sql` | Explicitly says to run after `supabase-wedding.sql`. |
| `supabase-yn-core.sql` | Explicitly says to run after `supabase-security-hardening.sql`; test on a copy first. |
| `supabase-yn-core-owner.sql` | Explicitly says to run after `supabase-security-hardening.sql` and `supabase-yn-core.sql`. |

## 8. Security (last; redefines pay_order_with_wallet)

| # | File | Why here |
|---|---|---|
| 48 | `supabase-security-audit.sql` | read-only check: run it BEFORE and AFTER the next two |
| 49 | `supabase-security-hardening.sql` | must come after supabase-wallet-order-payment.sql: both define pay_order_with_wallet and the later one wins |
| 50 | `supabase-server-side-order.sql` | NEW: server-side pricing; needs supabase-security-hardening.sql (uses its settings/log helpers) |
| 51 | `supabase-security-audit.sql` | (run again) |
| 52 | `supabase-guest-browse.sql` | NEW: lets visitors who are not signed in browse the marketplace (read-only on published products, categories, photos, options). Needs the baseline tables. |
| 53 | `supabase-wallet-goals.sql` | NEW: wallet **Goals** (`wallet_goals`): a customer picks a category or uploads their own picture + price and watches it fill as the wallet balance grows. Own rows only (RLS). Without it Goals still work, saved on the device only. |
| 47m | `supabase-manga-cart-wallet.sql` | NEW: independent manga basket + secure Riel-wallet checkout and admin order list. Run after `supabase-manga.sql`, `supabase-manga-fixed-price-renumber.sql`, and `supabase-wallet-separate-riel.sql`. |

| Unified Manga + CD cart | `supabase-unified-manga-cd-cart.sql` | Run after the existing marketplace, Manga, CD, wallet, and `supabase-server-side-order.sql` setup. Adds Manga volumes and ready-made CDs to the normal cart/order_items flow; all are paid together by the normal Wallet or KHQR checkout. Sets Manga to $3.00 USD per volume. Keeps legacy `manga_orders` and `service_orders` rows intact. |

## Admin: delete an order completely

| # | File | Why here |
|---|---|---|
| - | `supabase-admin-delete-order.sql` | stated: run once, any time after the orders / coupons SQL. Adds `admin_delete_order(uuid)` used by the trash button on Admin > Orders |

| - | `supabase-cd-options.sql` | stated: run after `supabase-cd-service.sql` and `supabase-unified-manga-cd-cart.sql`. Adds the Case only / CD only / Both prices and redefines `yn_place_order` (the file run last wins) |
| - | `supabase-vinyl.sql` | run once, after `yn_svc_is_admin()` exists. Admin-only table and private bucket for the Record room |
| - | `supabase-xmas.sql` | run once. Season theme switch |
