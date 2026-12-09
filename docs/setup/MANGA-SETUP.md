# Manga copy service

Price per volume: **50 riel per page, rounded to the nearest 1000 riel, plus 3000 riel for the cover**. Example: 186 pages = 9300 → 9000 + 3000 = **12,000 riel**. (Rules live in `shared/mangaMath.js`.)

Customers see **only the cover, the page count and the price**. Admins see and download every PDF (kept in a private bucket).

## Setup
1. Supabase → SQL Editor: run `supabase/sql/supabase-manga.sql`. If your admins are not `profiles.role = 'admin'`, change the `manga_is_admin()` function at the top first.
2. Install the PDF reader: `npm i pdfjs-dist`.
3. Add the pages to your app: admin `AdminManga` (menu item "Manga"), customer `MangaShop` (under Services). `MangaShop` takes `onPick(volume)` where your order/payment step goes.

## Use
- **Admin → Manga → Add popular manga** adds 16 finished series with every volume (hidden from customers until a PDF is uploaded). **Add manga** makes your own; **Add volume** adds the next one (for ongoing series).
- Open a manga → **Upload PDF** on a volume, or **Upload many PDFs** (volume number is read from the file name: `vol 12.pdf`, `v03.pdf`, `12.pdf`). Pages, cover (first page) and price are filled in automatically; you can still edit a price.
- Max **50 MB per PDF** (Supabase free plan).
- Only upload manga you have the right to copy and sell.

Tests: `node --test tests/manga.test.mjs`.
