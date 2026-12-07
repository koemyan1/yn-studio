// CD service: ready-made CDs the admin adds + "make my own album" CDs. Setup: docs/setup/CD-SERVICE-SETUP.md
//
//   POST /api/cd/quote   -> server-calculated price for a form (nothing is saved)
//   POST /api/cd/order   -> validates against the admin's CD tables, creates an ordinary service order (awaiting_payment) and its Bakong KHQR
//                           (send pay: "wallet" to get the order only, no QR: the customer then pays it from their dollar wallet with the
//                           database function pay_service_order_with_wallet, see supabase-service-wallet-payment.sql)
//
// There is no CD payment code of its own on purpose. A CD order is a row of service_orders (service_key "cd"), so everything after
// this point is the shared, already tested path: /api/service/order { order_id } gives a fresh QR, /api/service/status asks Bakong,
// the 48 hour sweep cancels unpaid orders, Admin -> Service orders moves it to Ready / Done.
//
// The browser is never trusted for money: it sends choices (ids, numbers, text); every price is read here with the service-role key.
import { computeCdQuote, cleanAlbumText, CD_KINDS, CD_KEY, COVER_MODES, isUuid } from '../shared/cdMath.js';
import { cleanPhone, cleanText, validCoord } from '../shared/serviceMath.js';
import { cleanFilePaths, MAX_FILES, OPEN_UNPAID_MAX, STALE_MS, svcNo } from './serviceShop.js';

const plain = v => v && typeof v === 'object' && !Array.isArray(v);

/** Turns the request body into a clean selection, or an error message. Anything price-like in the body is never read. */
export function parseCdBody(b, userId, { forOrder }) {
  if (!plain(b)) return { error: 'The request is incomplete.' };
  const kind = CD_KINDS.includes(b.kind) ? b.kind : '';
  if (!kind) return { error: 'Please choose a CD or make your own album.' };
  if (kind === 'ready' && !isUuid(b.product_id)) return { error: 'Please choose a CD.' };
  if (kind === 'custom' && !isUuid(b.tier_id)) return { error: 'Please choose how many songs.' };
  if (b.copies !== undefined && !Number.isInteger(b.copies)) return { error: 'Copies must be a whole number.' };
  if (b.fulfilment !== undefined && typeof b.fulfilment !== 'string') return { error: 'Please choose pick up or delivery.' };
  let cover, frame = null;
  if (kind === 'custom') {
    const c = plain(b.cover) ? b.cover : {};
    if (!COVER_MODES.includes(c.mode)) return { error: 'Please choose a plain disc or a picture.' };
    if (c.mode === 'gallery' && !isUuid(c.cover_id)) return { error: 'Please choose a cover picture.' };
    cover = c.mode === 'gallery' ? { mode: 'gallery', cover_id: c.cover_id } : { mode: c.mode };
    // where the customer dragged / zoomed the picture (shown to the admin; it never changes the price)
    if (c.mode !== 'plain' && c.frame !== undefined && c.frame !== null) {
      const f = plain(c.frame) ? c.frame : {};
      const ok = [f.x, f.y, f.z].every(n => typeof n === 'number' && Number.isFinite(n)) && f.z >= 1 && f.z <= 4 && Math.abs(f.x) <= 4 && Math.abs(f.y) <= 4;
      if (!ok) return { error: 'The picture position is not valid.' };
      frame = { x: Math.round(f.x * 1000) / 1000, y: Math.round(f.y * 1000) / 1000, z: Math.round(f.z * 1000) / 1000 };
    }
  }
  const d = plain(b.delivery) ? b.delivery : null;
  const point = d && validCoord(d.lat, d.lng) ? { lat: d.lat, lng: d.lng } : null;
  const out = {
    kind, fulfilment: b.fulfilment, point,
    selection: { kind, product_id: kind === 'ready' ? b.product_id : undefined, tier_id: kind === 'custom' ? b.tier_id : undefined, cover, copies: b.copies },
    phone: '', address: '', note: '', album: { title: '', songs: '' }, files: [], coverFile: '', coupon: '', frame: frame && (frame.x !== 0 || frame.y !== 0 || frame.z !== 1) ? frame : null,
  };
  if (!forOrder) return out;

  out.note = cleanText(b.note, 500);
  if (b.coupon !== undefined && b.coupon !== null && b.coupon !== '') {
    const code = typeof b.coupon === 'string' ? b.coupon.trim().toUpperCase() : '';
    if (!/^[A-Z0-9_-]{1,40}$/.test(code)) return { error: 'That coupon code is not valid.' };
    out.coupon = code;
  }
  if (kind === 'custom') out.album = cleanAlbumText(b);
  if (b.fulfilment === 'delivery') {
    out.phone = cleanPhone(d?.phone);
    if (!out.phone) return { error: 'Please enter a valid phone number so we can reach you.' };
    out.address = cleanText(d?.address, 300);
    if (out.address.length < 3) return { error: 'Please add an address or a note for the driver.' };
  }
  // The customer's own cover picture + any extra files (for example a PDF of the song list). All of them must sit in the customer's own folder.
  if (kind === 'custom' && cover.mode === 'upload') {
    const r = cleanFilePaths(typeof b.cover_file === 'string' ? [b.cover_file] : [], userId, 1);
    if (r.error || r.files.length !== 1) return { error: 'Please upload the picture you want on the disc.' };
    out.coverFile = r.files[0];
  }
  if (b.files !== undefined) {
    const r = cleanFilePaths(b.files, userId, MAX_FILES - 1);
    if (r.error) return r;
    out.files = r.files.filter(f => f !== out.coverFile);
  }
  if (kind === 'custom' && out.album.songs.length < 3 && out.files.length === 0) return { error: 'Please write the songs you want, or attach a list of them.' };
  return out;
}

export function createCdShop(deps) {
  const { app, sb, shield, jsonBody, serviceShop, log = console } = deps;
  const now = deps.now || (() => Date.now());
  const { gate, qrFor, checkFiles, loadDeliveryCfg } = serviceShop;

  /** The live CD tables, read with the service key. Switched-off rows simply do not exist here. */
  async function loadCd(kind) {
    const settings = (await sb('cd_settings?id=eq.1&select=*&limit=1'))?.[0] || null;
    if (!settings) return { settings: null };
    if (kind === 'ready') {
      const products = await sb('cd_products?enabled=eq.true&select=id,title_en,title_km,image_url,price,enabled&order=sort_order.asc');
      return { settings, products: products || [], tiers: [], covers: [] };
    }
    const [tiers, covers] = await Promise.all([
      sb('cd_song_tiers?enabled=eq.true&select=id,songs,label_en,label_km,price,enabled&order=sort_order.asc'),
      sb('cd_covers?enabled=eq.true&select=id,name_en,name_km,image_url,extra_price,enabled&order=sort_order.asc'),
    ]);
    return { settings, products: [], tiers: tiers || [], covers: covers || [] };
  }

  async function priceRequest(p) {
    const cd = await loadCd(p.kind);
    if (!cd.settings) return { status: 503, error: 'The CD service is not set up yet.' };
    const deliveryCfg = p.fulfilment === 'delivery' ? await loadDeliveryCfg() : null;
    const r = computeCdQuote({ ...cd, selection: p.selection, fulfilment: p.fulfilment, deliveryCfg, deliveryPoint: p.point });
    if (!r.ok) return { status: r.code === 'off' ? 404 : 400, error: r.error, code: r.code };
    return { quote: r.quote };
  }

  app.post('/api/cd/quote', jsonBody, async (req, res) => {
    try {
      const user = await gate(req, res, 'cd-quote', 60); if (!user) return;
      const p = parseCdBody(req.body, user.id, { forOrder: false });
      if (p.error) return res.status(400).json({ error: p.error });
      const r = await priceRequest(p);
      if (r.error) return res.status(r.status).json({ error: r.error, code: r.code });
      res.json({ quote: r.quote });
    } catch (e) {
      log.error('cd quote', e);
      res.status(500).json({ error: 'Could not calculate the price. Please try again.' });
    }
  });

  app.post('/api/cd/order', jsonBody, async (req, res) => {
    try {
      // pay: "wallet" = the customer pays from their wallet, so Bakong does not have to be set up and no QR is made
      const wallet = req.body?.pay === 'wallet';
      const user = await gate(req, res, 'cd-order', 8, { needBakong: !wallet }); if (!user) return;
      if (shield.userLimited(user.id, 'cd-order-hour', 40, 3600000, req)) return res.status(429).json({ error: 'Too many orders. Please wait a while.' });
      const p = parseCdBody(req.body, user.id, { forOrder: true });
      if (p.error) return res.status(400).json({ error: p.error });
      const r = await priceRequest(p);
      if (r.error) return res.status(r.status).json({ error: r.error, code: r.code });
      const filePaths = [...(p.coverFile ? [p.coverFile] : []), ...p.files];
      const bad = await checkFiles(filePaths);
      if (bad) return res.status(400).json({ error: bad });

      const since = new Date(now() - STALE_MS).toISOString();
      const open = await sb(`service_orders?user_id=eq.${user.id}&status=eq.awaiting_payment&payment_status=eq.unpaid&created_at=gte.${since}&select=id&limit=${OPEN_UNPAID_MAX}`);
      if ((open || []).length >= OPEN_UNPAID_MAX) return res.status(429).json({ error: 'You have several unpaid orders. Please pay or wait for them to expire first.' });
      serviceShop.sweepStale().catch(() => {});

      const q = r.quote, delivery = q.fulfilment === 'delivery';
      // What the admin needs to make the CD: album name and the song list sit next to the priced choices, as text answers.
      const choices = [...q.choices];
      if (p.kind === 'custom') {
        if (p.album.title) choices.push({ group_id: 'album', group_en: 'Album name', group_km: 'ឈ្មោះអាល់ប៊ុម', type: 'text', text: p.album.title, amount: 0 });
        if (p.frame) {
          const f = p.frame, pc = v => Math.round(Math.abs(v) * 100);
          choices.push({ group_id: 'frame', group_en: 'Picture position', group_km: 'ទីតាំងរូបភាព', type: 'text', amount: 0,
            text: `Zoom ${f.z.toFixed(2)}x, moved ${pc(f.x)}% ${f.x >= 0 ? 'right' : 'left'} and ${pc(f.y)}% ${f.y >= 0 ? 'down' : 'up'}` + (p.coverFile ? ' (the attached cover file is already cropped like this)' : '') });
        }
        if (p.album.songs) choices.push({ group_id: 'songs-list', group_en: 'Songs wanted', group_km: 'បទចម្រៀងដែលចង់បាន', type: 'text', text: p.album.songs, amount: 0 });
      }
      let row = (await sb('service_orders', {
        method: 'POST', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          user_id: user.id, service_key: CD_KEY, price_id: q.price_id, price_label: q.price_label_en,
          choices, unit_price: q.unit_price, quantity: q.quantity, subtotal: q.subtotal, delivery_fee: q.delivery_fee, total: q.total,
          currency: 'USD', fulfilment: q.fulfilment,
          delivery_lat: delivery ? p.point.lat : null, delivery_lng: delivery ? p.point.lng : null, delivery_km: delivery ? q.distance_km : null,
          delivery_address: delivery ? p.address : null, delivery_phone: delivery ? p.phone : null,
          customer_note: p.note || null, file_paths: filePaths,
        }),
      }))?.[0];
      if (!row) throw new Error('insert returned nothing');
      // Coupon: the database works the discount out from the prices frozen on this order and lowers the total BEFORE any QR is made.
      let discount = 0;
      if (p.coupon) {
        try {
          discount = Number(await sb('rpc/cd_apply_coupon', { method: 'POST', body: JSON.stringify({ p_order_id: row.id, p_code: p.coupon }) })) || 0;
          const fresh = (await sb(`service_orders?id=eq.${row.id}&select=*&limit=1`))?.[0];
          if (!fresh) throw new Error('order vanished');
          row = fresh;
          // the admin sees the coupon next to the other answers of the order
          const withCoupon = [...(Array.isArray(row.choices) ? row.choices : []), { group_id: 'coupon', group_en: 'Coupon', group_km: 'គូប៉ុង', type: 'text', text: `${p.coupon} · -$${discount.toFixed(2)}`, amount: 0 }];
          await sb(`service_orders?id=eq.${row.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ choices: withCoupon }) }).catch(() => {});
        } catch (e) {
          await sb(`service_orders?id=eq.${row.id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(() => {});
          const m = String(e?.message || '').match(/"message":"((?:[^"\\]|\\.)*)"/);
          return res.status(400).json({ error: m ? m[1] : 'That coupon cannot be used.', code: 'coupon' });
        }
      }
      if (wallet) return res.json({ order_id: row.id, order_number: svcNo(row.id), total: Number(row.total), currency: 'USD', method: 'wallet', discount, quote: q });
      res.json({ ...(await qrFor(row)), discount, quote: q });
    } catch (e) {
      log.error('cd order', e);
      res.status(500).json({ error: 'Could not create your order. Please try again.' });
    }
  });

  return { parseCdBody, loadCd };
}
