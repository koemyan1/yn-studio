# CD service setup

Customers open **Services -> CD service** (`/services/cd`). They can buy a **ready-made CD** you added, or **make their own album**:
pick how many songs, write the songs (or attach a list), choose a **plain disc** or a **picture** (from your gallery, or their own upload),
set the number of copies, choose pick-up or delivery, and pay with Bakong KHQR.

## 1. Install (once)
1. Make sure `supabase-service-shop.sql` (and `supabase-bakong.sql`) were already run.
2. Run `supabase/sql/supabase-cd-service.sql` in Supabase -> SQL Editor. Safe to run again.
3. Deploy the new code (the server reads the CD tables with the service key; nothing new to add to your environment variables).

## 2. Set it up (Admin -> CDs)
- **Prices and switches**: blank CD and burning, plain disc, a gallery picture, the customer's own picture, most CDs per order, and the on/off switches.
  The service is ON by default with example prices (16 songs, 30 songs): change them to your real prices. You can still switch it off here. A table shows what one custom CD costs for every song choice.
- **Song choices**: add as many as you like (16 songs, 30 songs, 50 ...) with a price each. This price is added to the base price per CD.
- **Cover gallery**: upload pictures customers can put on the disc; each can have an extra price.
- **Ready-made CDs**: title, artist, picture, number of songs, song list, price.

Price of one custom CD = blank CD and burning + song choice + cover. Then x number of copies, plus delivery (Settings -> delivery).

## 3. Orders
Paid CD orders appear in **Admin -> Service orders** (filter "CD"), with the song list, album name, chosen cover (picture shown) and the
customer's own picture / list under "Customer files". Move them to Preparing -> Ready to pick up / Out for delivery -> Done like any other physical service.

## Notes
- Prices are always recalculated on the server from your tables; the price the browser shows is only a preview.
- Customers upload their own cover to the private bucket (`service-private`); gallery and ready-made pictures live in the public bucket `cd-media`.
- Songs are written as text or attached as a picture/PDF list. Audio files are not uploaded through the site.
- The Khmer wording on the customer page was written by an AI: have a Khmer speaker read it.
