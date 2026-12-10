// CD service: price maths (ready-made + custom album), "the browser can never set a price", file ownership, and that a CD order
// is an ordinary service order that the shared payment path can pay. Runs with no network and no database:
//   node --test tests/cd-shop.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeCdQuote, cleanSettings, tierLabel, MAX_COPIES } from '../shared/cdMath.js';
import { createServiceShop } from '../server/serviceShop.js';
import { createCdShop, parseCdBody } from '../server/cdShop.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const quiet = { warn() {}, error() {}, log() {} };
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/* ------------------------------------------------------------ fixture */
const SETTINGS = { id: 1, enabled: true, shop_enabled: true, custom_enabled: true, base_price: 1, plain_cover_price: 0, picture_cover_price: 0.5, upload_cover_price: 1, max_copies: 20 };
const T16 = id(1), T30 = id(2), T_OFF = id(3);
const TIERS = [
  { id: T16, songs: 16, label_en: '', label_km: '', price: 2, enabled: true },
  { id: T30, songs: 30, label_en: 'Big album (30 songs)', label_km: '', price: 3.5, enabled: true },
  { id: T_OFF, songs: 50, label_en: '', label_km: '', price: 5, enabled: false },
];
const C1 = id(10), C_OFF = id(11);
const COVERS = [
  { id: C1, name_en: 'Sunset', name_km: '', image_url: 'https://x/sunset.jpg', extra_price: 0.25, enabled: true },
  { id: C_OFF, name_en: 'Hidden', name_km: '', image_url: 'https://x/h.jpg', extra_price: 0, enabled: false },
];
const P1 = id(20), P_OFF = id(21);
const PRODUCTS = [
  { id: P1, title_en: 'Hits 2026', title_km: '', image_url: 'https://x/hits.jpg', price: 4.5, enabled: true },
  { id: P_OFF, title_en: 'Hidden CD', title_km: '', image_url: '', price: 1, enabled: false },
];
const CFG = { base_fee: 1, base_km: 2, extra_fee: 0.5, extra_km: 1, store_lat: 11.5564, store_lng: 104.9282 };
const NEAR = { lat: 11.5764, lng: 104.9282 };
const base = over => ({ settings: SETTINGS, tiers: TIERS, covers: COVERS, products: PRODUCTS, fulfilment: 'pickup', deliveryCfg: CFG, ...over });
const custom = (over = {}) => ({ kind: 'custom', tier_id: T16, cover: { mode: 'plain' }, copies: 1, ...over });

/* ------------------------------------------------------------ price maths */
test('custom CD: base + songs + cover, per CD, times copies', () => {
  const plain = computeCdQuote(base({ selection: custom() }));
  assert.equal(plain.ok, true, JSON.stringify(plain));
  assert.equal(plain.quote.unit_price, 3);                                  // 1 base + 2 for 16 songs + 0 plain
  assert.equal(plain.quote.total, 3);
  assert.equal(computeCdQuote(base({ selection: custom({ tier_id: T30 }) })).quote.unit_price, 4.5);
  const pic = computeCdQuote(base({ selection: custom({ cover: { mode: 'gallery', cover_id: C1 }, copies: 4 }) }));
  assert.equal(pic.quote.unit_price, 3.75);                                 // 1 + 2 + 0.50 picture + 0.25 this picture's extra
  assert.equal(pic.quote.subtotal, 15); assert.equal(pic.quote.quantity, 4);
  assert.equal(pic.quote.image, 'https://x/sunset.jpg');
  const own = computeCdQuote(base({ selection: custom({ cover: { mode: 'upload' } }) }));
  assert.equal(own.quote.unit_price, 4);                                    // 1 + 2 + 1 for the customer's own picture
});
test('every admin price is honoured: change a setting and the total changes', () => {
  const s = { ...SETTINGS, base_price: 0, plain_cover_price: 0.4, picture_cover_price: 0, upload_cover_price: 0 };
  assert.equal(computeCdQuote(base({ settings: s, selection: custom() })).quote.unit_price, 2.4);
  assert.equal(computeCdQuote(base({ settings: s, selection: custom({ cover: { mode: 'upload' } }) })).quote.unit_price, 2);
  assert.equal(computeCdQuote(base({ tiers: [{ ...TIERS[0], price: 7.25 }], selection: custom() })).quote.unit_price, 8.25);
});
test('ready-made CD: the CD price, times copies', () => {
  const r = computeCdQuote(base({ selection: { kind: 'ready', product_id: P1, copies: 3 } }));
  assert.equal(r.quote.unit_price, 4.5); assert.equal(r.quote.subtotal, 13.5); assert.equal(r.quote.price_label_en, 'Hits 2026');
});
test('money is exact (no floating point drift)', () => {
  const r = computeCdQuote(base({ settings: { ...SETTINGS, base_price: 0.1 }, tiers: [{ ...TIERS[0], price: 0.2 }], selection: custom({ copies: 3 }) }));
  assert.equal(r.quote.unit_price, 0.3); assert.equal(r.quote.total, 0.9);
});
test('labels: "16 songs" unless the admin wrote one', () => {
  assert.equal(tierLabel(TIERS[0]), '16 songs'); assert.equal(tierLabel({ songs: 1 }), '1 song');
  assert.equal(tierLabel(TIERS[1]), 'Big album (30 songs)');
  assert.match(tierLabel(TIERS[0], true), /16/);
});
test('validation: switched-off things do not exist, ranges, unknown ids, wrong types', () => {
  const bad = (over, code, extra = {}) => assert.equal(computeCdQuote(base({ ...extra, selection: over })).code, code, JSON.stringify(over));
  bad(custom({ tier_id: T_OFF }), 'bad_tier');
  bad(custom({ tier_id: id(99) }), 'bad_tier');
  bad(custom({ cover: { mode: 'gallery', cover_id: C_OFF } }), 'bad_cover');
  bad(custom({ cover: { mode: 'gallery', cover_id: id(98) } }), 'bad_cover');
  bad(custom({ cover: { mode: 'gold' } }), 'bad_cover');
  bad(custom({ cover: undefined }), 'bad_cover');
  bad(custom({ copies: 0 }), 'bad_copies'); bad(custom({ copies: 21 }), 'bad_copies'); bad(custom({ copies: 1.5 }), 'bad_copies'); bad(custom({ copies: '2' }), 'bad_copies');
  bad({ kind: 'ready', product_id: P_OFF }, 'bad_product'); bad({ kind: 'ready', product_id: id(97) }, 'bad_product');
  bad({ kind: 'nope' }, 'bad_request');
  bad(custom(), 'off', { settings: { ...SETTINGS, enabled: false } });
  bad(custom(), 'off', { settings: { ...SETTINGS, custom_enabled: false } });
  bad({ kind: 'ready', product_id: P1 }, 'off', { settings: { ...SETTINGS, shop_enabled: false } });
  bad(custom(), 'zero_total', { settings: { ...SETTINGS, base_price: 0 }, tiers: [{ ...TIERS[0], price: 0 }] });
  assert.equal(computeCdQuote(base({ selection: null })).code, 'bad_request');
  assert.equal(cleanSettings({ max_copies: 9999 }).max_copies, MAX_COPIES);
});
test('fulfilment: pick up or delivery only, delivery needs a pin and the admin fee', () => {
  assert.equal(computeCdQuote(base({ fulfilment: undefined, selection: custom() })).code, 'bad_fulfilment');
  assert.equal(computeCdQuote(base({ fulfilment: 'digital', selection: custom() })).code, 'bad_fulfilment');
  assert.equal(computeCdQuote(base({ fulfilment: 'delivery', selection: custom() })).code, 'bad_location');
  assert.equal(computeCdQuote(base({ fulfilment: 'delivery', deliveryPoint: { lat: 1.35, lng: 103.82 }, selection: custom() })).code, 'too_far');
  const d = computeCdQuote(base({ fulfilment: 'delivery', deliveryPoint: NEAR, selection: custom({ copies: 2 }) }));
  assert.equal(d.ok, true); assert.ok(d.quote.delivery_fee > 0); assert.equal(d.quote.total, +(6 + d.quote.delivery_fee).toFixed(2));
});

/* ------------------------------------------------------------ routes with a fake database */
const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
const fid = (user, n = 1) => `${user}/aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}-pic.jpg`;

function makeShop(over = {}) {
  const db = { orders: [], notified: [], bakongOn: true, paid: new Set(), files: {}, settings: { ...SETTINGS }, tiers: TIERS.map(t => ({ ...t })) };
  const handlers = {};
  const app = { post: (p, _mw, h) => { handlers[p] = h; } };
  const parseQ = q => Object.fromEntries(q.split('&').map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; }));
  const match = (o, f) => Object.entries(f).every(([k, v]) => {
    if (['select', 'order', 'limit'].includes(k)) return true;
    if (v.startsWith('eq.')) return String(o[k]) === v.slice(3);
    if (v.startsWith('gte.')) return o[k] >= v.slice(4);
    if (v.startsWith('lt.')) return o[k] < v.slice(3);
    return true;
  });
  const sb = async (pq, init = {}) => {
    const [table, query = ''] = pq.split('?'); const f = parseQ(query); const method = init.method || 'GET';
    if (table === 'cd_settings') return [db.settings];
    if (table === 'cd_song_tiers') return db.tiers.filter(t => t.enabled);
    if (table === 'cd_covers') return COVERS.filter(c => c.enabled);
    if (table === 'cd_products') return PRODUCTS.filter(c => c.enabled);
    if (table === 'delivery_settings') return [CFG];
    if (table === 'rpc/cd_apply_coupon') {   // stands in for the SQL function (same rules, see supabase-cd-coupon.sql)
      const { p_order_id, p_code } = JSON.parse(init.body);
      const fail = m => { throw new Error('Supabase 400: ' + JSON.stringify({ code: 'P0001', message: m })); };
      const o = db.orders.find(x => x.id === p_order_id), c = (db.coupons || []).find(x => x.code === p_code);
      if (!c) fail('Coupon code not found');
      if (o.subtotal < (c.min_order || 0)) fail('Minimum order is ' + c.min_order);
      const del = c.type.startsWith('delivery_');
      if (del && !(o.delivery_fee > 0)) fail('This order has no delivery fee to discount.');
      const baseAmt = del ? o.delivery_fee : o.subtotal;
      let d = c.type.endsWith('percent') ? baseAmt * c.value / 100 : c.value;
      d = Math.round(Math.min(d, baseAmt) * 100) / 100;
      Object.assign(o, { coupon_code: c.code, coupon_discount: d, total: +(o.subtotal + o.delivery_fee - d).toFixed(2) });
      return d;
    }
    if (table === 'service_orders') {
      if (method === 'DELETE') { const rows = db.orders.filter(o => match(o, f)); db.orders = db.orders.filter(o => !rows.includes(o)); return null; }
      if (method === 'POST') { const row = { id: `99999999-9999-4999-8999-${String(db.orders.length + 1).padStart(12, '0')}`, created_at: new Date(Date.now()).toISOString(), status: 'awaiting_payment', payment_status: 'unpaid', bakong_md5s: [], ...JSON.parse(init.body) }; db.posted = JSON.parse(init.body); db.orders.push(row); return [row]; }
      const rows = db.orders.filter(o => match(o, f));
      if (method === 'PATCH') { const patch = JSON.parse(init.body); rows.forEach(r => Object.assign(r, patch)); return init.headers?.Prefer?.includes('representation') ? rows : null; }
      return rows;
    }
    return [];
  };
  const tokens = { u1: { id: U1 }, u2: { id: U2 } };
  const deps = {
    app, sb, SB: { url: 'https://sb.test', service: 'svc', anon: 'anon' }, BK: { currency: 'USD', name: 'YN Studio' },
    userFromToken: async req => tokens[(req.get('authorization') || '').replace('Bearer ', '')] || null,
    shield: { userLimited: () => false }, limited: () => false, bakongEnabled: () => db.bakongOn,
    makeBakongQr: async o => ({ md5: 'md5-' + o.id + '-' + Math.random(), image: 'data:image/png;base64,AA', amount: Number(o.total), expiresAt: Date.now() + 600000 }),
    findBakongPayment: async md5s => ((md5s || []).some(m => db.paid.has(m.split('-').slice(1, 6).join('-'))) ? { hash: 'hash-' + md5s.at(-1) } : null),
    bakongDelayed: () => false, notifyAdmin: async (...a) => { db.notified.push(a); }, jsonBody: (_q, _r, n) => n(), log: quiet,
    fileInfo: async p => db.files[p] || { size: 1000, type: 'image/jpeg' }, now: over.now,
  };
  const serviceShop = createServiceShop(deps);
  createCdShop({ ...deps, serviceShop });
  const call = async (route, body, token = 'u1') => {
    const out = {}; const req = { body, get: h => (h.toLowerCase() === 'authorization' && token ? 'Bearer ' + token : '') };
    const res = { status(c) { out.status = c; return this; }, json(b) { out.body = b; out.status ||= 200; return this; } };
    await handlers[route](req, res); return out;
  };
  return { db, call };
}
const form = (over = {}) => ({ kind: 'custom', tier_id: T16, cover: { mode: 'plain' }, copies: 1, fulfilment: 'pickup', songs: 'Song one\nSong two\nSong three', album_title: 'My mix', ...over });

test('quote: needs a signed-in user and returns the server total', async () => {
  const { call } = makeShop();
  assert.equal((await call('/api/cd/quote', form(), null)).status, 401);
  const r = await call('/api/cd/quote', form());
  assert.equal(r.status, 200); assert.equal(r.body.quote.total, 3);
});

test('CLIENT CANNOT CHANGE THE PRICE: total, prices, status and payment fields in the body are ignored', async () => {
  const { call, db } = makeShop();
  const r = await call('/api/cd/order', form({
    total: 0.01, subtotal: 0.01, unit_price: 0.0001, delivery_fee: 0, price: 0.01, amount: 0.01, base_price: 0, tier_price: 0, currency: 'KHR',
    status: 'paid', payment_status: 'paid', paid_at: '2020-01-01', bakong_hash: 'x', bakong_md5s: ['a'], user_id: U2, service_key: 'print',
  }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.amount, 3);                                           // the QR is for the admin's price
  assert.equal(db.posted.total, 3); assert.equal(db.posted.unit_price, 3);
  assert.equal(db.posted.user_id, U1); assert.equal(db.posted.service_key, 'cd');
  for (const k of ['status', 'payment_status', 'paid_at', 'bakong_hash']) assert.equal(k in db.posted, false, k + ' must not come from the browser');
  assert.equal(db.orders[0].status, 'awaiting_payment');
  db.settings.base_price = 2;                                                // the admin raises a price: the next order follows
  assert.equal((await call('/api/cd/order', form({ total: 0.01 }))).body.amount, 4);
  db.tiers[0].enabled = false;                                               // the admin switches a choice off: it can no longer be ordered
  assert.equal((await call('/api/cd/order', form())).status, 400);
});

test('order is an ordinary service order that stores what the admin needs to make the CD', async () => {
  const { call, db } = makeShop();
  const r = await call('/api/cd/order', form({ cover: { mode: 'gallery', cover_id: C1 }, copies: 2, note: ' please be careful ', songs: '  Song A\nSong B  ', album_title: '  Road trip  ' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const p = db.posted;
  assert.equal(p.price_label, 'Custom CD · 16 songs · picture disc'); assert.equal(p.quantity, 2); assert.equal(p.subtotal, 7.5);
  assert.equal(p.fulfilment, 'pickup'); assert.equal(p.customer_note, 'please be careful'); assert.equal(p.price_id, T16);
  const text = k => p.choices.find(c => c.group_id === k)?.text;
  assert.equal(text('album'), 'Road trip'); assert.equal(text('songs-list'), 'Song A\nSong B');
  assert.equal(p.choices.find(c => c.group_id === 'cover').image_url, 'https://x/sunset.jpg');
  assert.equal(p.total, p.subtotal + p.delivery_fee);                         // the database check (total = subtotal + delivery_fee)
});

test('own cover picture: must be a file in the customer\'s own folder, and is attached to the order', async () => {
  const { call, db } = makeShop();
  const up = form({ cover: { mode: 'upload' } });
  assert.equal((await call('/api/cd/order', up)).status, 400);               // no picture
  assert.equal((await call('/api/cd/order', { ...up, cover_file: fid(U2) })).status, 400);   // somebody else's folder
  assert.equal((await call('/api/cd/order', { ...up, cover_file: '../../etc/passwd' })).status, 400);
  assert.equal(db.orders.length, 0);
  const ok = await call('/api/cd/order', { ...up, cover_file: fid(U1) });
  assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.amount, 4);
  assert.deepEqual(db.posted.file_paths, [fid(U1)]);
  // a picture sent for a plain disc is not attached
  await call('/api/cd/order', form({ cover_file: fid(U1) }));
  assert.deepEqual(db.posted.file_paths, []);
});

test('order: validation of every input', async () => {
  const { call, db } = makeShop();
  const bad = async (over, why) => { const r = await call('/api/cd/order', form(over)); assert.equal(r.status, 400, why + ' ' + JSON.stringify(r.body)); assert.equal(db.orders.length, 0, why); };
  await bad({ kind: 'x' }, 'kind');
  await bad({ tier_id: 'nope' }, 'tier id');
  await bad({ tier_id: id(77) }, 'foreign tier id');
  await bad({ cover: { mode: 'gallery', cover_id: 'zzz' } }, 'cover id');
  await bad({ cover: 'plain' }, 'cover shape');
  await bad({ copies: 0 }, 'copies'); await bad({ copies: 21 }, 'copies'); await bad({ copies: 1.5 }, 'copies');
  await bad({ songs: '', files: [] }, 'no songs at all');
  await bad({ fulfilment: 'delivery', delivery: { lat: 91, lng: 0, phone: '012 345 678', address: 'Street 1' } }, 'latitude');
  await bad({ fulfilment: 'delivery', delivery: { lat: 11.57, lng: 104.92, phone: 'abc', address: 'Street 1' } }, 'phone');
  await bad({ fulfilment: 'delivery', delivery: { lat: 11.57, lng: 104.92, phone: '012 345 678', address: '' } }, 'address');
  await bad({ files: [fid(U2)] }, 'file in somebody else\'s folder');
  await bad({ files: Array.from({ length: 5 }, (_, i) => fid(U1, i + 1)) }, 'too many files (one slot is kept for the cover)');
  db.files[fid(U1, 2)] = { size: 11 * 1024 * 1024, type: 'image/jpeg' }; await bad({ files: [fid(U1, 2)] }, 'file too big');
  db.files[fid(U1, 3)] = { size: 10, type: 'application/zip' };            await bad({ files: [fid(U1, 3)] }, 'wrong file type');
  await bad({ product_id: undefined, kind: 'ready' }, 'ready without a product');
  const r = await call('/api/cd/order', { kind: 'ready', product_id: P_OFF, fulfilment: 'pickup' });
  assert.equal(r.status, 400); assert.equal(db.orders.length, 0);
});

test('a song list can be a file instead of text', async () => {
  const { call, db } = makeShop();
  const r = await call('/api/cd/order', form({ songs: '', files: [fid(U1, 5)] }));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(db.posted.file_paths, [fid(U1, 5)]);
});

test('ready-made CD order, delivery stored correctly', async () => {
  const { call, db } = makeShop();
  const r = await call('/api/cd/order', { kind: 'ready', product_id: P1, copies: 2, fulfilment: 'delivery', delivery: { lat: NEAR.lat, lng: NEAR.lng, phone: '012 345 678', address: 'Street 1, near the school' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(db.posted.price_label, 'Hits 2026'); assert.equal(db.posted.subtotal, 9); assert.equal(db.posted.fulfilment, 'delivery');
  assert.equal(db.posted.delivery_phone, '012 345 678'); assert.equal(db.posted.total, +(9 + db.posted.delivery_fee).toFixed(2));
});

test('Bakong not configured -> 503; service switched off -> refused', async () => {
  const { call, db } = makeShop();
  db.bakongOn = false;
  const r = await call('/api/cd/order', form());
  assert.equal(r.status, 503); assert.equal(r.body.code, 'no_bakong');
  db.bakongOn = true; db.settings.enabled = false;
  assert.equal((await call('/api/cd/order', form())).status, 404);
  assert.equal(db.orders.length, 0);
});

test('payment goes through the shared service path: fresh QR, paid once, nobody else\'s order', async () => {
  const { call, db } = makeShop();
  const o = (await call('/api/cd/order', form())).body.order_id;
  const again = await call('/api/service/order', { order_id: o });
  assert.equal(again.status, 200); assert.equal(again.body.amount, 3);
  assert.equal((await call('/api/service/status', { order_id: o }, 'u2')).status, 404);
  db.paid.add(o);
  assert.equal((await call('/api/service/status', { order_id: o })).body.paid, true);
  assert.equal(db.orders[0].status, 'paid'); assert.equal(db.notified.length, 1); assert.match(db.notified[0][1], /Custom CD/);
});

test('open unpaid orders are capped per customer', async () => {
  const { call } = makeShop();
  let last;
  for (let i = 0; i < 11; i++) last = await call('/api/cd/order', form());
  assert.equal(last.status, 429);
});

test('errors never leak database text', async () => {
  const { call, db } = makeShop();
  const real = db.orders.push; db.orders.push = () => { throw new Error('duplicate key value violates unique constraint "secret_table_pkey"'); };
  const r = await call('/api/cd/order', form());
  db.orders.push = real;
  assert.equal(r.status, 500); assert.doesNotMatch(JSON.stringify(r.body), /duplicate|constraint|secret_table/);
});

test('parseCdBody never reads price-like fields', () => {
  const p = parseCdBody({ kind: 'custom', tier_id: T16, cover: { mode: 'plain', price: 0 }, total: 1, price: 1, unit_price: 1, status: 'paid', songs: 'abc' }, U1, { forOrder: true });
  assert.deepEqual(Object.keys(p).sort(), ['address', 'album', 'coupon', 'coverFile', 'files', 'frame', 'fulfilment', 'kind', 'note', 'phone', 'point', 'selection']);
  assert.deepEqual(Object.keys(p.selection).sort(), ['copies', 'cover', 'kind', 'product_id', 'tier_id']);
  assert.deepEqual(p.selection.cover, { mode: 'plain' });
});

/* ------------------------------------------------------------ the SQL keeps customers away from money */
test('SQL: customers can only read the CD tables; only admins write; the bookkeeping row is switched off', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/sql/supabase-cd-service.sql'), 'utf8');
  for (const t of ['cd_settings', 'cd_song_tiers', 'cd_covers', 'cd_products']) {
    assert.match(sql, new RegExp(`alter table public\\.${t}\\s+enable row level security`), t + ' has RLS');
    assert.match(sql, new RegExp(`create policy "[^"]+" on public\\.${t} for all to authenticated\\s+using \\(public\\.yn_svc_is_admin\\(\\)\\) with check \\(public\\.yn_svc_is_admin\\(\\)\\)`), t + ' writes are admin only');
  }
  assert.match(sql, /values \('cd', 'physical', false,/);
  assert.match(sql, /'cd-media'[\s\S]{0,80}true, 5242880/);
  assert.match(sql, /"cd media admin" on storage\.objects for all to authenticated\s+using \(bucket_id = 'cd-media' and public\.yn_svc_is_admin\(\)\)/);
});
test('wiring: server, package.json test list and RUN-ORDER know about the CD service', () => {
  assert.match(fs.readFileSync(path.join(root, 'server/index.js'), 'utf8'), /createCdShop\(\{ app, sb, shield, jsonBody, serviceShop \}\)/);
  assert.match(fs.readFileSync(path.join(root, 'package.json'), 'utf8'), /tests\/cd-shop\.test\.mjs/);
  assert.match(fs.readFileSync(path.join(root, 'supabase/sql/RUN-ORDER.md'), 'utf8'), /`supabase-cd-service\.sql`/);
});

/* ------------------------- paying a CD order from the wallet (KHQR still works) ------------------------- */

test('wallet: pay "wallet" makes the order only (no QR) and works even when Bakong is not set up', async () => {
  const { call, db } = makeShop();
  db.bakongOn = false;
  const r = await call('/api/cd/order', { ...form(), pay: 'wallet' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.method, 'wallet'); assert.equal(r.body.total, 3); assert.equal(r.body.currency, 'USD');
  assert.ok(r.body.order_id && /^SV-/.test(r.body.order_number));
  assert.equal('image' in r.body, false, 'no QR image for a wallet order');
  assert.equal(db.orders.length, 1);
  assert.equal(db.orders[0].status, 'awaiting_payment'); assert.equal(db.orders[0].payment_status, 'unpaid');   // the database function marks it paid, never the browser
  // without pay: "wallet" it is still the KHQR path, which needs Bakong
  assert.equal((await call('/api/cd/order', form())).status, 503);
  assert.equal((await call('/api/cd/order', { ...form(), pay: 'khqr' })).status, 503);
  assert.equal(db.orders.length, 1);
});

test('wallet: the price is still frozen by the server, and "pay" cannot be used to skip validation', async () => {
  const { call, db } = makeShop();
  const r = await call('/api/cd/order', { ...form({ total: 0.01, price: 0 }), pay: 'wallet' });
  assert.equal(r.body.total, 3); assert.equal(db.posted.total, 3);
  for (const k of ['pay', 'status', 'payment_status']) assert.equal(k in db.posted, false, k + ' is not stored on the order');
  const bad = await call('/api/cd/order', { ...form({ tier_id: 'not-a-tier' }), pay: 'wallet' });
  assert.equal(bad.status, 400); assert.equal(db.orders.length, 1);
  assert.equal((await call('/api/cd/order', { ...form(), pay: 'wallet' }, null)).status, 401);   // signed in only
});

test('wallet: an order made for the wallet can still be paid with KHQR afterwards (fresh QR, paid once)', async () => {
  const { call, db } = makeShop();
  const o = (await call('/api/cd/order', { ...form(), pay: 'wallet' })).body.order_id;
  const qr = await call('/api/service/order', { order_id: o });
  assert.equal(qr.status, 200); assert.equal(qr.body.amount, 3); assert.ok(qr.body.image);
  db.paid.add(o);
  assert.equal((await call('/api/service/status', { order_id: o })).body.paid, true);
  assert.equal(db.orders[0].status, 'paid');
});

test('SQL: pay_service_order_with_wallet only takes the order\'s own frozen total, for its owner, once', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/sql/supabase-service-wallet-payment.sql'), 'utf8');
  assert.match(sql, /function public\.pay_service_order_with_wallet\(p_order_id uuid\)[\s\S]*?security definer set search_path = public/);
  assert.doesNotMatch(sql, /p_amount|p_total/, 'the browser never sends an amount');
  assert.match(sql, /where id = p_order_id and user_id = auth\.uid\(\) for update/);                  // own order, locked
  assert.match(sql, /if o\.payment_status = 'paid' then return jsonb_build_object\('paid', true, 'already', true\)/);   // second call does nothing
  assert.match(sql, /o\.status <> 'awaiting_payment' or o\.created_at < now\(\) - interval '48 hours'/);
  assert.match(sql, /if old_b < o\.total then/);                                                       // balance check
  assert.match(sql, /from public\.wallets where user_id = auth\.uid\(\)[\s\S]*?for update/);          // wallet locked
  assert.match(sql, /-o\.total, old_b, new_b/);                                                        // history line takes exactly the total
  // the guard trigger refuses status -> paid unless payment_status is already paid, so payment is recorded first
  const i1 = sql.indexOf("set payment_status = 'paid'"), i2 = sql.indexOf("set status = 'paid'");
  assert.ok(i1 > 0 && i2 > i1, 'payment recorded before the status moves on');
  assert.match(sql, /revoke all on function public\.pay_service_order_with_wallet\(uuid\) from public, anon;\s*grant execute on function public\.pay_service_order_with_wallet\(uuid\) to authenticated;/);
  assert.match(fs.readFileSync(path.join(root, 'supabase/sql/RUN-ORDER.md'), 'utf8'), /`supabase-service-wallet-payment\.sql`/);
});

test('page: delivery only, no map and no pick-up, KHQR and wallet are both offered, one celebration for both', () => {
  const cd = fs.readFileSync(path.join(root, 'src/Cd.tsx'), 'utf8');
  assert.doesNotMatch(cd, /PinMapL|<PinMap\b|MapPanel|mapCheckout|leaflet/i, 'no map (and no Leaflet) in the CD sheet');
  assert.doesNotMatch(cd, /setFul\('pickup'\)|Pick up/, 'the pick-up button is gone');
  assert.match(cd, /class CdBoundary/, 'an error can never white-screen the page');
  assert.match(cd, /PayMethodPicker/); assert.match(cd, /payServiceWithWallet/); assert.match(cd, /CdPaidScreen/);
  assert.match(cd, /scene: 'cd'/, 'the KHQR popup is told to show the CD scene');
  const pay = fs.readFileSync(path.join(root, 'src/CdPay.tsx'), 'utf8');
  assert.match(pay, /rpc\('pay_service_order_with_wallet', \{ p_order_id: orderId \}\)/, 'only the order id is sent');
  assert.match(fs.readFileSync(path.join(root, 'src/PaymentScenes.tsx'), 'utf8'), /kind === 'cd'/);
  assert.match(fs.readFileSync(path.join(root, 'src/main.tsx'), 'utf8'), /svc\.scene==='cd'\?'cd':'order'/);
});

/* ------------------------------------------------------------ coupons */
const COUPONS = [
  { code: 'TEN', type: 'percent', value: 10, min_order: 0 },
  { code: 'FREESHIP', type: 'delivery_percent', value: 100, min_order: 0 },
  { code: 'DEL50', type: 'delivery_fixed', value: 0.5, min_order: 0 },
  { code: 'BIG', type: 'fixed', value: 5, min_order: 50 },
];
const dform = (over = {}) => form({ fulfilment: 'delivery', delivery: { ...NEAR, phone: '012345678', address: 'Street 1' }, ...over });

test('coupon: an items coupon lowers the total BEFORE the QR is made, the admin sees it, the browser sends no amount', async () => {
  const { call, db } = makeShop(); db.coupons = COUPONS;
  const r = await call('/api/cd/order', form({ copies: 2, coupon: ' ten ', total: 0.01, coupon_discount: 99 }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.discount, 0.6); assert.equal(r.body.amount, 5.4);      // 2 x $3 = $6, minus 10%
  assert.equal(db.orders[0].total, 5.4); assert.equal(db.orders[0].coupon_code, 'TEN');
  assert.ok(db.orders[0].choices.some(c => c.group_id === 'coupon' && /TEN/.test(c.text)));
});
test('coupon: free delivery and delivery discounts only touch the delivery fee', async () => {
  const { call, db } = makeShop(); db.coupons = COUPONS;
  const plain = await call('/api/cd/order', dform());
  const fee = db.orders[0].delivery_fee; assert.ok(fee > 0);
  const free = await call('/api/cd/order', dform({ coupon: 'FREESHIP' }));
  assert.equal(free.status, 200, JSON.stringify(free.body)); assert.equal(free.body.amount, 3); assert.equal(free.body.discount, fee);
  const part = await call('/api/cd/order', dform({ coupon: 'DEL50' }));
  assert.equal(part.body.amount, +(3 + fee - 0.5).toFixed(2));
  assert.equal(plain.body.amount, +(3 + fee).toFixed(2));
});
test('coupon: a bad coupon stops the order (nothing is left behind) and says why', async () => {
  const { call, db } = makeShop(); db.coupons = COUPONS;
  const unknown = await call('/api/cd/order', form({ coupon: 'NOPE' }));
  assert.equal(unknown.status, 400); assert.equal(unknown.body.error, 'Coupon code not found'); assert.equal(db.orders.length, 0);
  assert.equal((await call('/api/cd/order', form({ coupon: 'BIG' }))).status, 400);                   // minimum order not met
  assert.equal((await call('/api/cd/order', form({ coupon: 'FREESHIP' }))).status, 400);              // pick up has no delivery fee
  assert.equal((await call('/api/cd/order', form({ coupon: 'bad code!' }))).status, 400);            // not even a code
  assert.equal((await call('/api/cd/order', form({ coupon: { $ne: 1 } }))).status, 400);
  assert.equal(db.orders.length, 0);
});
test('coupon: SQL is server-only, adds the discount column and keeps total = subtotal + delivery - coupon', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/sql/supabase-cd-coupon.sql'), 'utf8');
  assert.match(sql, /check \(total = subtotal \+ delivery_fee - coupon_discount\)/);
  assert.match(sql, /revoke all on function public\.cd_apply_coupon\(uuid, text\) from public, anon, authenticated;\s*grant execute on function public\.cd_apply_coupon\(uuid, text\) to service_role;/);
  assert.match(sql, /yn_coupon_discount\(c\.id, o\.subtotal, coalesce\(o\.delivery_fee, 0\)\)/);
  assert.match(sql, /payment_status <> 'unpaid' or o\.status <> 'awaiting_payment'/, 'a paid order cannot be re-priced');
  assert.match(fs.readFileSync(path.join(root, 'supabase/sql/RUN-ORDER.md'), 'utf8'), /`supabase-cd-coupon\.sql`/);
  const cd = fs.readFileSync(path.join(root, 'src/Cd.tsx'), 'utf8');
  assert.match(cd, /rpc\('validate_coupon'/); assert.match(cd, /coupon: coupon\?\.code/);
  assert.doesNotMatch(cd, /coupon_discount|discount_amount/, 'the browser never sends a discount amount');
});

/* ------------------------------------------------------------ picture position (drag + zoom) */
test('picture position: validated, shown to the admin as text, and never changes the price', async () => {
  const { call, db } = makeShop();
  const fr = { x: 0.12, y: -0.05, z: 1.4 };
  const r = await call('/api/cd/order', form({ cover: { mode: 'gallery', cover_id: C1, frame: fr } }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.amount, 3.75);                                         // same price as without a position
  const t = db.posted.choices.find(c => c.group_id === 'frame');
  assert.match(t.text, /Zoom 1\.40x, moved 12% right and 5% up/); assert.equal(t.amount, 0);
  // the picture that was not moved adds no line
  await call('/api/cd/order', form({ cover: { mode: 'gallery', cover_id: C1, frame: { x: 0, y: 0, z: 1 } } }));
  assert.equal(db.posted.choices.some(c => c.group_id === 'frame'), false);
  // nonsense is refused
  for (const bad of [{ x: 0, y: 0, z: 0.5 }, { x: 0, y: 0, z: 9 }, { x: 99, y: 0, z: 1 }, { x: 'a', y: 0, z: 1 }, { x: NaN, y: 0, z: 1 }, 'big', [1, 2, 3]]) {
    assert.equal((await call('/api/cd/order', form({ cover: { mode: 'gallery', cover_id: C1, frame: bad } }))).status, 400, JSON.stringify(bad));
  }
  // a plain disc has no picture to position: the field is ignored
  const plainR = await call('/api/cd/order', form({ cover: { mode: 'plain', frame: fr } }));
  assert.equal(plainR.status, 200); assert.equal(db.posted.choices.some(c => c.group_id === 'frame'), false);
});
test('album preview: sleeve + disc sliding out, drag/zoom editor, framed picture is what gets uploaded', () => {
  const cd = fs.readFileSync(path.join(root, 'src/Cd.tsx'), 'utf8'), css = fs.readFileSync(path.join(root, 'src/cd.css'), 'utf8');
  const art = fs.readFileSync(path.join(root, 'src/albumArt.tsx'), 'utf8');   // the album + drag editor are shared with Admin -> CDs
  assert.match(art, /function AlbumArt\(/); assert.match(art, /function FrameEditor\(/); assert.match(art, /function clampFrame\(/);
  assert.match(cd, /from '\.\/albumArt'/);
  assert.match(cd, /<AlbumArt size="sm"/, 'the CD cards show the album');
  assert.match(cd, /<AlbumArt key=\{/, 'the order sheet shows the album with the disc spinning');
  assert.match(cd, /cropSquare\(own\.preview, frame\)/); assert.match(cd, /cover_file: coverMode === 'upload' \? coverFile/);
  assert.match(css, /\.cdAlbDisc\{[^}]*left:37%/); assert.match(css, /\.cdAlbum\.spin \.cdD2/);
});

/* ------------------------------------------------------------ album art (disc picture + drag-to-fit framing) */
import { cleanFrame, cleanArtUrl } from '../shared/cdMath.js';

test('album art: cleanFrame keeps sane numbers, clamps, and drops junk or an unmoved picture', () => {
  assert.deepEqual(cleanFrame({ x: 0.12345, y: -0.05, z: 1.4 }), { x: 0.123, y: -0.05, z: 1.4 });
  assert.deepEqual(cleanFrame({ x: 99, y: -99, z: 99 }), { x: 3, y: -3, z: 3 });       // clamped, never trusted
  assert.deepEqual(cleanFrame({ x: 0, y: 0, z: 0.2 }), null);                         // zoom below 1 becomes 1 = not moved
  assert.equal(cleanFrame({ x: 0, y: 0, z: 1 }), null);
  for (const bad of [null, undefined, 'x', 5, [], { x: 'a', y: 0, z: 1 }, { x: 0, y: 0 }, { x: NaN, y: 0, z: 1 }]) assert.equal(cleanFrame(bad), null, JSON.stringify(bad));
  assert.equal(cleanArtUrl('https://x/disc.jpg'), 'https://x/disc.jpg');
  for (const bad of ['', null, 'http://x/a.jpg', 'javascript:alert(1)', 'https://x/a b.jpg', 'https://x/"onerror=1', 'data:image/png;base64,AAAA']) assert.equal(cleanArtUrl(bad), '', String(bad));
});

test('album art: a ready-made CD order freezes the disc picture and both framings; a CD without art gets none', () => {
  const withArt = { id: id(30), title_en: 'Lover', title_km: '', image_url: 'https://x/cover.jpg', disc_image_url: 'https://x/disc.jpg', cover_frame: { x: 0.1, y: 0, z: 1.2 }, disc_frame: { x: 0, y: -0.2, z: 1.5 }, price: 9, enabled: true };
  const r = computeCdQuote(base({ products: [withArt], selection: { kind: 'ready', product_id: withArt.id, copies: 1 } }));
  assert.ok(r.ok);
  const cd = r.quote.choices.find(c => c.group_id === 'cd');
  assert.equal(cd.image_url, 'https://x/cover.jpg');
  assert.deepEqual(cd.art, { disc_image_url: 'https://x/disc.jpg', cover_frame: { x: 0.1, y: 0, z: 1.2 }, disc_frame: { x: 0, y: -0.2, z: 1.5 } });
  // a bad stored value never reaches the order
  const dirty = { ...withArt, disc_image_url: 'http://evil/x.jpg', cover_frame: { x: 'a' }, disc_frame: { x: 50, y: 0, z: 1 } };
  const r2 = computeCdQuote(base({ products: [dirty], selection: { kind: 'ready', product_id: withArt.id, copies: 1 } }));
  assert.deepEqual(r2.quote.choices.find(c => c.group_id === 'cd').art, { disc_frame: { x: 3, y: 0, z: 1 } });
  // an old CD (no art columns at all) and the price are unchanged
  const plain = computeCdQuote(base({ selection: { kind: 'ready', product_id: P1, copies: 2 } }));
  assert.ok(plain.ok); assert.equal('art' in plain.quote.choices.find(c => c.group_id === 'cd'), false); assert.equal(plain.quote.subtotal, 9);
  assert.equal(r.quote.unit_price, 9);   // the pictures never change the price
});

test('album art: wiring (SQL, admin designer, customer page, server read all agree)', () => {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const sql = read('supabase/sql/supabase-cd-album-art.sql');
  for (const col of ['disc_image_url', 'cover_frame', 'disc_frame']) assert.match(sql, new RegExp(`add column if not exists ${col}`));
  assert.match(sql, /https:\/\//);
  assert.match(read('supabase/sql/RUN-ORDER.md'), /supabase-cd-album-art\.sql/);
  const admin = read('src/AdminCd.tsx');
  assert.match(admin, /function AlbumDesigner/); assert.match(admin, /disc_image_url/); assert.match(admin, /frameForSave/);
  assert.match(admin, /shape=\{isCover \? 'square' : 'disc'\}/);
  const art = read('src/albumArt.tsx');
  assert.match(art, /export function AlbumArt/); assert.match(art, /export function FrameEditor/); assert.match(art, /onPick/);
  const page = read('src/Cd.tsx');
  assert.match(page, /from '\.\/albumArt'/); assert.match(page, /discImage=\{p\.disc_image_url/);
  assert.match(page, /group_id === 'cd'\)\?\.art/);
  assert.match(read('server/cdShop.js'), /cd_products\?enabled=eq\.true&select=\*/);   // select * keeps ordering working even before the SQL is run
});


test('ready-made CD customer options use fixed prices and preserve the selected preview', async () => {
  const fs = await import('node:fs');
  const cd = fs.readFileSync(new URL('../src/Cd.tsx', import.meta.url), 'utf8');
  const art = fs.readFileSync(new URL('../src/albumArt.tsx', import.meta.url), 'utf8');
  const cart = fs.readFileSync(new URL('../src/unifiedCart.ts', import.meta.url), 'utf8');
  const sql = fs.readFileSync(new URL('../supabase/sql/supabase-cd-customer-options.sql', import.meta.url), 'utf8');
  assert.match(cd, /cdOption === 'case' \? 1\.5 : cdOption === 'disc' \? 4 : 5/);
  assert.match(cd, /mode=\{cdOption\}/);
  assert.match(art, /mode\?: 'both' \| 'case' \| 'disc'/);
  assert.match(cart, /item_snapshot->>cd_option/);
  assert.match(sql, /when 'case' then 1\.50::numeric/);
  assert.match(sql, /when 'disc' then 4\.00::numeric/);
  assert.match(sql, /when 'both' then 5\.00::numeric/);
});
