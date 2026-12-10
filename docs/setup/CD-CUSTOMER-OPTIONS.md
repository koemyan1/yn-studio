# Ready-made CD customer options

Run `supabase/sql/supabase-cd-customer-options.sql` in the Supabase SQL Editor **after** `supabase/sql/supabase-unified-manga-cd-cart.sql`.

The Admin → CDs workflow remains the same: admins add the album cover, disc artwork, title, artist, song count and optional tracklist. The admin does not set the customer-facing price.

On the customer CD detail view, customers choose one option:

- Album case only: $1.50
- Disc only: $4.00
- Album case + disc: $5.00

The preview hides the unselected physical part. The selected option is stored with the unified cart line. Different options for the same CD remain separate cart lines. `yn_place_order` recalculates the fixed price from the saved option on the server, so a browser-submitted price cannot override it.

Existing ready-made CD cart lines without an option are migrated to “Album case + disc” at $5.00.
