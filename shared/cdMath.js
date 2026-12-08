/* YN Studio - CD service price maths. ONE source of truth, used by the server (real total) and the browser (live preview).
   Plain JS with no framework imports so Node and Vite can both load it. Types: cdMath.d.ts.

   Two kinds of order (both become an ordinary service order, so payment, pick-up / delivery and the admin workflow are the shared ones):

     ready   a CD the admin added                 price = that CD's price
     custom  "make my own album"                  price = base price (blank disc + burning)
                                                          + the chosen "number of songs" price
                                                          + the cover price: plain | a gallery picture (+ that picture's extra) | the customer's own picture

   unit price  = the price of ONE CD
   subtotal    = unit price x copies
   delivery    = the admin's delivery settings (same rule as the other services), only for fulfilment "delivery"
   total       = subtotal + delivery

   All money is handled in whole cents, so there is no floating-point drift. The browser total is only a preview:
   the server runs this same function on rows it loads itself and never reads a price from the request. */
import { toCents, fromCents, calcDeliveryFee, validCoord, isUuid, cleanText, PHYSICAL_FULFILMENTS, MAX_DELIVERY_KM, MAX_TOTAL_CENTS } from './serviceMath.js';

export const CD_KEY = 'cd';
export const MAX_COPIES = 100;
export const MAX_TITLE = 80;
export const MAX_SONGS_TEXT = 3000;
export const COVER_MODES = ['plain', 'gallery', 'upload'];
export const CD_KINDS = ['ready', 'custom'];

const fail = (code, error) => ({ ok: false, code, error });
const money = v => { const c = toCents(v); return Number.isFinite(c) && c >= 0 && c <= 1000000 ? c : NaN; };

/** "16 songs" unless the admin typed their own label. */
export const tierLabel = (t, km = false) => {
  const own = km ? t.label_km : t.label_en;
  if (own && String(own).trim()) return String(own).trim();
  return km ? `${t.songs} បទចម្រៀង` : `${t.songs} song${Number(t.songs) === 1 ? '' : 's'}`;
};

/** The settings row with safe defaults, as plain numbers. */
export function cleanSettings(s) {
  const o = s || {};
  const n = (v, d) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
  return {
    enabled: o.enabled === true,
    shop_enabled: o.shop_enabled !== false,
    custom_enabled: o.custom_enabled !== false,
    base_price: n(o.base_price, 1), plain_cover_price: n(o.plain_cover_price, 0),
    picture_cover_price: n(o.picture_cover_price, 0.5), upload_cover_price: n(o.upload_cover_price, 1),
    max_copies: Math.min(MAX_COPIES, Math.max(1, Math.trunc(n(o.max_copies, 20)))),
    note_en: String(o.note_en || ''), note_km: String(o.note_km || ''),
  };
}

/**
 * @param input {
 *   settings: row of cd_settings,
 *   tiers:    [{ id, songs, label_en, label_km, price, enabled }],
 *   covers:   [{ id, name_en, name_km, image_url, extra_price, enabled }],
 *   products: [{ id, title_en, title_km, image_url, price, enabled }],
 *   selection: { kind: 'ready' | 'custom', product_id?, tier_id?, cover?: { mode: 'plain' | 'gallery' | 'upload', cover_id? }, copies? },
 *   fulfilment?: 'pickup' | 'delivery',  deliveryCfg?, deliveryPoint?: { lat, lng }
 * }
 * @returns { ok: true, quote } | { ok: false, code, error }
 */
/** A picture position the admin dragged to: {x, y, z} with sane limits, or null when it is missing / not moved. Never trusts the stored value blindly. */
export function cleanFrame(f) {
  if (!f || typeof f !== 'object') return null;
  const x = Number(f.x), y = Number(f.y), z = Number(f.z);
  if (![x, y, z].every(Number.isFinite)) return null;
  const r = n => Math.round(n * 1000) / 1000;
  const out = { x: r(Math.min(3, Math.max(-3, x))), y: r(Math.min(3, Math.max(-3, y))), z: r(Math.min(3, Math.max(1, z))) };
  return out.x === 0 && out.y === 0 && out.z === 1 ? null : out;
}
/** A picture link kept on an order: https only, no spaces or quotes. */
export function cleanArtUrl(u) {
  const s = String(u || '').trim();
  return /^https:\/\/[^\s"'<>]{1,1000}$/.test(s) ? s : '';
}

export function computeCdQuote(input) {
  const { tiers = [], covers = [], products = [], selection, fulfilment, deliveryCfg, deliveryPoint } = input || {};
  if (!selection || typeof selection !== 'object') return fail('bad_request', 'The request is incomplete.');
  const settings = cleanSettings(input.settings);
  if (!settings.enabled) return fail('off', 'The CD service is not available right now.');

  const copies = selection.copies === undefined || selection.copies === null ? 1 : selection.copies;
  if (!Number.isInteger(copies) || copies < 1 || copies > settings.max_copies) return fail('bad_copies', `Please choose 1 to ${settings.max_copies} copies.`);

  let unitCents = 0, labelEn = '', labelKm = '', priceId = null, image = '';
  const choices = [];     // snapshot kept on the order: what the customer chose and what each part cost (per CD)
  const lines = [];       // the same, flattened for the price summary in the browser

  const line = (group_id, group_en, group_km, label_en, label_km, cents, extra = {}) => {
    choices.push({ group_id, group_en, group_km, type: 'single', options: [{ option_id: extra.option_id || group_id, label_en, label_km, price_type: 'fixed', price: fromCents(cents), amount: fromCents(cents) }], amount: fromCents(cents), ...(extra.image_url ? { image_url: extra.image_url } : {}), ...(extra.art ? { art: extra.art } : {}) });
    lines.push({ label_en, label_km, amount: fromCents(cents) });
  };

  if (selection.kind === 'ready') {
    if (!settings.shop_enabled) return fail('off', 'Ready-made CDs are not available right now.');
    const p = products.find(x => x.enabled !== false && String(x.id) === String(selection.product_id));
    if (!p) return fail('bad_product', 'This CD is not available right now.');
    unitCents = money(p.price);
    if (!Number.isFinite(unitCents)) return fail('bad_product', 'This CD has an invalid price.');
    priceId = String(p.id); labelEn = String(p.title_en || ''); labelKm = String(p.title_km || ''); image = String(p.image_url || '');
    // the album art the admin set up (disc picture + how each picture was dragged to fit) is frozen on the order, so the customer's order card keeps showing the same album
    const art = {};
    const discUrl = cleanArtUrl(p.disc_image_url), cf = cleanFrame(p.cover_frame), df = cleanFrame(p.disc_frame);
    if (discUrl) art.disc_image_url = discUrl;
    if (cf) art.cover_frame = cf;
    if (df) art.disc_frame = df;
    line('cd', 'CD', 'ស៊ីឌី', labelEn, labelKm || labelEn, unitCents, { option_id: priceId, image_url: image, art: Object.keys(art).length ? art : null });
  } else if (selection.kind === 'custom') {
    if (!settings.custom_enabled) return fail('off', 'Making your own album is not available right now.');
    const tier = tiers.find(x => x.enabled !== false && String(x.id) === String(selection.tier_id));
    if (!tier) return fail('bad_tier', 'Please choose how many songs.');
    const tierCents = money(tier.price), baseCents = money(settings.base_price);
    if (!Number.isFinite(tierCents) || !Number.isFinite(baseCents)) return fail('bad_tier', 'This choice has an invalid price.');
    const cover = selection.cover && typeof selection.cover === 'object' ? selection.cover : {};
    if (!COVER_MODES.includes(cover.mode)) return fail('bad_cover', 'Please choose a plain disc or a picture.');
    let coverCents = 0, coverEn = '', coverKm = '', coverImg = '', coverId = 'cover';
    if (cover.mode === 'plain') {
      coverCents = money(settings.plain_cover_price); coverEn = 'Plain disc (no picture)'; coverKm = 'ឌីសធម្មតា (គ្មានរូបភាព)';
    } else if (cover.mode === 'upload') {
      coverCents = money(settings.upload_cover_price); coverEn = 'Your own picture on the disc'; coverKm = 'រូបភាពផ្ទាល់ខ្លួនរបស់អ្នកលើឌីស';
    } else {
      const c = covers.find(x => x.enabled !== false && String(x.id) === String(cover.cover_id));
      if (!c) return fail('bad_cover', 'This cover picture is not available. Please choose another one.');
      const extra = money(c.extra_price), pic = money(settings.picture_cover_price);
      coverCents = Number.isFinite(extra) && Number.isFinite(pic) ? extra + pic : NaN;
      coverEn = String(c.name_en || 'Picture from the gallery'); coverKm = String(c.name_km || '') || coverEn; coverImg = String(c.image_url || ''); coverId = String(c.id);
    }
    if (!Number.isFinite(coverCents)) return fail('bad_cover', 'The cover price is invalid.');
    unitCents = baseCents + tierCents + coverCents;
    priceId = String(tier.id);
    labelEn = `Custom CD · ${tierLabel(tier)} · ${cover.mode === 'plain' ? 'plain disc' : 'picture disc'}`;
    labelKm = `ស៊ីឌីផ្ទាល់ខ្លួន · ${tierLabel(tier, true)} · ${cover.mode === 'plain' ? 'ឌីសធម្មតា' : 'ឌីសមានរូបភាព'}`;
    line('disc', 'Blank CD and burning', 'ស៊ីឌីទទេ និងការដុត', 'Blank CD and burning', 'ស៊ីឌីទទេ និងការដុត', baseCents);
    line('songs', 'Number of songs', 'ចំនួនបទចម្រៀង', tierLabel(tier), tierLabel(tier, true), tierCents, { option_id: String(tier.id) });
    line('cover', 'Cover', 'គម្រប', coverEn, coverKm, coverCents, { option_id: coverId, image_url: coverImg });
    image = coverImg;
  } else {
    return fail('bad_request', 'Please choose a CD or make your own album.');
  }

  const subtotalCents = unitCents * copies;

  // ---- pick up / delivery (a CD is a physical thing)
  if (!PHYSICAL_FULFILMENTS.includes(fulfilment)) return fail('bad_fulfilment', 'Please choose pick up or delivery.');
  let feeCents = 0, km = null;
  if (fulfilment === 'delivery') {
    const lat = deliveryPoint?.lat, lng = deliveryPoint?.lng;
    if (!validCoord(lat, lng)) return fail('bad_location', 'Please choose your delivery location on the map.');
    const store = { lat: Number(deliveryCfg?.store_lat), lng: Number(deliveryCfg?.store_lng) };
    if (!validCoord(store.lat, store.lng)) return fail('no_store', 'Delivery is not available right now.');
    const r = calcDeliveryFee(deliveryCfg, store, { lat, lng });
    if (r.km > MAX_DELIVERY_KM) return fail('too_far', 'That location is too far for delivery. Please choose pick up.');
    km = Math.round(r.km * 100) / 100;
    feeCents = toCents(r.fee);
  }

  const totalCents = subtotalCents + feeCents;
  if (!(totalCents > 0)) return fail('zero_total', 'This order has no amount to pay.');
  if (totalCents > MAX_TOTAL_CENTS) return fail('too_big', 'The total is too large. Please contact us.');

  return {
    ok: true,
    quote: {
      service_key: CD_KEY, kind: selection.kind, price_id: priceId,
      price_label_en: labelEn, price_label_km: labelKm,
      unit_price: fromCents(unitCents), quantity: copies,
      subtotal: fromCents(subtotalCents),
      fulfilment, distance_km: km, delivery_fee: fromCents(feeCents),
      total: fromCents(totalCents), currency: 'USD',
      image, lines, choices,
      cover_mode: selection.kind === 'custom' ? selection.cover.mode : null,
    },
  };
}

/** Free-text part of a custom album: album title, the songs, and a note. Trimmed, control characters removed, length capped. */
export function cleanAlbumText(b) {
  const o = b && typeof b === 'object' ? b : {};
  return { title: cleanText(o.album_title, MAX_TITLE), songs: cleanText(o.songs, MAX_SONGS_TEXT) };
}

export { isUuid };
