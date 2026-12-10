# Manga cart and Riel-wallet checkout

The manga storefront now has its own basket. Customers can add multiple volumes, change quantities, and pay the combined total from the **Riel wallet**. The database reads the enabled volumes and their fixed 12,000៛ price itself, checks and locks the customer's Riel balance, records the order and wallet transaction, and returns an order number. Customers see their paid manga orders on the Manga page; admins see them at Admin → Manga.

## Required one-time SQL update

In Supabase → SQL Editor, run:

1. `supabase-manga.sql` (if not already installed)
2. `supabase-manga-fixed-price-renumber.sql` (if not already installed)
3. `supabase-wallet-separate-riel.sql` (if not already installed)
4. **`supabase-manga-cart-wallet.sql`**

The new checkout uses the existing separate Riel balance (`wallets.balance_khr`). It does not convert from the dollar balance. Customers with insufficient Riel will be directed to the Wallet page to top up.

## Wallet payment troubleshooting

The service/CD wallet checkout reads the customer's dollar balance and uses `pay_service_order_with_wallet`. The normal store checkout uses `pay_order_with_wallet`. Both SQL functions must be installed; see `supabase/sql/supabase-service-wallet-payment.sql` and `supabase/sql/supabase-wallet-order-payment.sql` (the latter is followed by the security-hardening version in the run order). The storefront now selects the highest matching wallet balance when reading legacy duplicate wallet rows, so a duplicate-row `maybeSingle()` error no longer disables the wallet option.
