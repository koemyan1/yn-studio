# Ready-made CDs: description first + Case only / CD only / Both
- Tapping a CD card no longer adds it to the cart. It opens the CD (picture, artist, description, song list).
- Three options: Case only (the card shows just the case), CD only (just the turning disc), Both (case with the disc). Default: Both.
- Prices (admin can change any time in Admin > CDs > Prices): Case 1.50, CD 4.00, Both 5.00.
- The same CD with different options is a separate cart line. The server prices the line from these settings at checkout.
- SQL to run once: supabase/sql/supabase-cd-options.sql (adds the 3 prices, updates yn_place_order).
- Note: a CD already in someone's cart before this update keeps the CD's own price. The per-CD "price" field in Admin > Ready-made CDs is only used for those old lines.
Edited: src/Cd.tsx, src/AdminCd.tsx, src/albumArt.tsx, src/unifiedCart.ts; new src/cdOptions.css.
- CD page: search box above the CDs (matches title, artist and song list, English or Khmer). Shows "No CDs match" when nothing is found.
