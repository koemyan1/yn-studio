# CD service setup

Customers open **Services -> CD service** (`/services/cd`). They can buy a **ready-made CD** you added, or **make their own album**:
pick how many songs, write the songs (or attach a list), choose a **plain disc** or a **picture** (from your gallery, or their own upload),
set the number of copies, choose pick-up or delivery, and pay with **Bakong KHQR or their wallet**.

## 1. Install (once)
1. Make sure `supabase-service-shop.sql` (and `supabase-bakong.sql`) were already run.
2. Run `supabase/sql/supabase-cd-service.sql` in Supabase -> SQL Editor. Safe to run again.
3. To let customers pay from their wallet, run `supabase/sql/supabase-service-wallet-payment.sql` once in Supabase -> SQL Editor (after `supabase-service-shop.sql` and `supabase-wallet-order-payment.sql`). Safe to run again. Without it, the **Wallet** choice shows an error and KHQR keeps working.
4. Deploy the new code (the server reads the CD tables with the service key; nothing new to add to your environment variables).

## 2. Set it up (Admin -> CDs)
- **Prices and switches**: blank CD and burning, plain disc, a gallery picture, the customer's own picture, most CDs per order, and the on/off switches.
  The service is ON by default with example prices (16 songs, 30 songs): change them to your real prices. You can still switch it off here. A table shows what one custom CD costs for every song choice.
- **Song choices**: add as many as you like (16 songs, 30 songs, 50 ...) with a price each. This price is added to the base price per CD.
- **Cover gallery**: upload pictures customers can put on the disc; each can have an extra price.
- **Ready-made CDs**: title, artist, number of songs, song list, price, and the **album pictures**. The album designer shows the CD like a record in a shop (the album sleeve in front, the disc half pulled out behind it). **Click the album cover** to add its square picture, **click the disc** to print a picture on the disc, then **drag and zoom** each picture to fit (the cover is a square, the disc is a circle with a hole). The preview is exactly what the customer sees. No disc picture = a silver disc with the cover as a small label. **Run `supabase-cd-album-art.sql` once** (row 47l of `RUN-ORDER.md`) to save the disc picture and the framing; without it the CD keeps one picture as before.

Price of one custom CD = blank CD and burning + song choice + cover. Then x number of copies, plus delivery (Settings -> delivery).

## 3. Orders
Paid CD orders appear in **Admin -> Service orders** (filter "CD"), with the song list, album name, chosen cover (picture shown) and the
customer's own picture / list under "Customer files". Move them to Preparing -> Ready to pick up / Out for delivery -> Done like any other physical service.

## Paying
- Under the price the customer picks **KHQR** (scan with a banking app) or **Wallet** (their dollar balance). Wallet is greyed out, with a **Top up your wallet** button, when the balance is lower than the total.
- If Bakong is switched off, KHQR is greyed out and the wallet still works.
- Wallet payment takes exactly the price the server froze on the order (the browser never sends an amount), writes a line in the customer's wallet history, marks the order paid and tells you in the admin notifications. Paying the same order twice does nothing.
- After either payment the customer sees a short celebration (a spinning disc, a filling ring, a flash, a tick and confetti) before the "Payment received" details. It is switched off for people who use "reduce motion" on their phone.
- An unpaid CD order (still **Awaiting payment** under Services -> your orders) has a **Pay now** button that offers the same two choices.
- Pick-up shows the shop name, address and an **Open in Maps** link (no embedded map). Delivery still lets the customer drop a pin.

## Notes
- Prices are always recalculated on the server from your tables; the price the browser shows is only a preview.
- Customers upload their own cover to the private bucket (`service-private`); gallery and ready-made pictures live in the public bucket `cd-media`.
- Songs are written as text or attached as a picture/PDF list. Audio files are not uploaded through the site.
- The Khmer wording on the customer page was written by an AI: have a Khmer speaker read it.

## Coupons on CD orders

Run `supabase/sql/supabase-coupon-delivery.sql` and then `supabase/sql/supabase-cd-coupon.sql` (rows 47j and 47k in `RUN-ORDER.md`). The CD order sheet then has a **Coupon** box. Create coupons in **Admin → Coupons** (percent / fixed off the CD price, free delivery, or a discount on the delivery fee). The coupon shows next to the order's other answers in **Admin → Service orders**.
