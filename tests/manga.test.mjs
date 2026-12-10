// node --test tests/manga.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { volumePrice, volFromName, cleanPages, sortVolumes, MANGA_SEED, MAX_PAGES, DEFAULT_PAGES, DEFAULT_VOLUME_PRICE } from '../shared/mangaMath.js';

test('manga volume price is fixed at 12,000 riel regardless of legacy page count', () => {
  for (const pages of [undefined, null, 0, 1, 180, 186, 200, 2000, -1, 'invalid']) assert.equal(volumePrice(pages), 12000);
  assert.equal(DEFAULT_VOLUME_PRICE, 12000);
});
test('legacy internal page default remains 180 and page sanitizer remains compatible', () => {
  assert.equal(DEFAULT_PAGES, 180);
  assert.equal(cleanPages('186'), 186);
  assert.equal(cleanPages(' 192.7 '), 192);
  assert.equal(cleanPages(99999), MAX_PAGES);
  for (const p of ['', '0', -3, 'abc', null, undefined]) assert.equal(cleanPages(p), 0);
});
test('volume number from file name', () => {
  assert.equal(volFromName('One Piece vol 12.pdf'), 12);
  assert.equal(volFromName('Naruto_Vol.07.pdf'), 7);
  assert.equal(volFromName('Bleach v003.PDF'), 3);
  assert.equal(volFromName('Death Note - 5.pdf'), 5);
  assert.equal(volFromName('12.pdf'), 12);
  assert.equal(volFromName('cover.pdf'), null);
  assert.equal(volFromName('One Piece vol 12.jpg'), 12);
  assert.equal(volFromName('Naruto_Vol.07.PNG'), 7);
  assert.equal(volFromName('v3.webp'), 3);
  assert.equal(volFromName('cover.jpeg'), null);
});
test('volumes sort by number', () => assert.deepEqual(sortVolumes([{ vol_no: 3 }, { vol_no: 1 }]).map(v => v.vol_no), [1, 3]));
test('seed is sane', () => {
  assert.equal(new Set(MANGA_SEED.map(s => s.title)).size, MANGA_SEED.length);
  assert.ok(MANGA_SEED.every(s => s.volumes >= 1 && s.title));
});

test('fixed-price migration enforces database-side pricing and safe UUID renumbering', async () => {
  const { readFile } = await import('node:fs/promises');
  const sql = await readFile(new URL('../supabase/sql/supabase-manga-fixed-price-renumber.sql', import.meta.url), 'utf8');
  assert.match(sql, /before insert or update on public\.manga_volumes/i);
  assert.match(sql, /new\.price := 12000/i);
  assert.match(sql, /manga_renumber_volume\(p_volume_id uuid, p_new_vol_no integer\)/i);
  assert.match(sql, /where id = p_volume_id/i);
  assert.match(sql, /unique_violation/i);
  assert.match(sql, /manga_create_request\(p_volume_id uuid/i);
  assert.match(sql, /12,000 ៛/);
});

test('admin manga no longer exposes page-count or manual price inputs and preserves bulk upload', async () => {
  const { readFile } = await import('node:fs/promises');
  const admin = await readFile(new URL('../src/AdminManga.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(admin, /<label[^>]*>Pages/i);
  assert.doesNotMatch(admin, /<label[^>]*>Price/i);
  assert.match(admin, /manga_renumber_volume/);
  assert.match(admin, /localeCompare\(b\.name, undefined, \{ numeric: true/);
  assert.match(admin, /Uploading manga covers/);
  assert.match(admin, /putCover\(s, v, f, true\)/);
});

test('manga cart checkout: server prices enabled volumes, charges the Riel wallet atomically, and keeps orders owner-readable', async () => {
  const { readFile } = await import('node:fs/promises');
  const sql = await readFile(new URL('../supabase/sql/supabase-manga-cart-wallet.sql', import.meta.url), 'utf8');
  const page = await readFile(new URL('../src/MangaPage.tsx', import.meta.url), 'utf8');
  assert.match(sql, /create table if not exists public\.manga_orders/i);
  assert.match(sql, /manga_is_admin\(\)/i);
  assert.match(sql, /cardinality\(p_volume_ids\)/i);
  assert.match(sql, /12000/i);
  assert.match(sql, /balance_khr/i);
  assert.match(sql, /for update/i);
  assert.match(sql, /wallet_transactions/i);
  assert.match(sql, /revoke all on function public\.manga_checkout_with_wallet/i);
  assert.match(page, /manga_checkout_with_wallet/);
  assert.match(page, /mgCartPanel/);
  assert.match(page, /manga_orders/);
});
