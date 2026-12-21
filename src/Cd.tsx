import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CreditCard, Disc, ImagePlus, Minus, Music, PackageCheck, Plus, Search, Store, TicketPercent, Trash2, Truck, X } from 'lucide-react';
import { supabase } from './supabase';
import { tr, useLang } from './lang';
import { MAX_FILES, MAX_MB, FILE_ACCEPT, fileProblem, uploadPrivate } from './serviceFiles';
import { cleanPhone } from '../shared/serviceMath.js';
import { calcFee } from './deliveryFee';
import { computeCdQuote } from '../shared/cdMath.js';
import type { CdCover, CdProduct, CdSelection, CdSettings, CdTier } from '../shared/cdMath.js';
import { loc, svcNo, useOrderLive, waiting } from './ServiceOrder';
import type { Api, MyOrder, PayProps } from './ServiceOrder';
import { CdPaidScreen, CdPayOrder, PayMethodPicker, payServiceWithWallet, resolveMethod, useWalletUsd, walletCovers } from './CdPay';
import type { PayMethod, WalletPaid } from './CdPay';
import { AlbumArt, FRAME0, FrameEditor, clampFrame, isMoved, round3, toFrame, useImageAspect } from './albumArt';
import { addUnifiedCatalogItem } from './unifiedCart';
import type { Frame } from './albumArt';
import './serviceShop.css';
import './cd.css';
import './cdOptions.css';
import { CdWriter, cdShow } from './CdWriter';
import type { WriterDisc } from './CdWriter';

/* ---------------------------------------------------------------------------------------------
   CD service (customer): /services/cd. Setup: docs/setup/CD-SERVICE-SETUP.md, SQL: supabase-cd-service.sql
   - "Ready-made CDs": the CDs the admin added (Admin -> CDs).
   - "Make my own album": pick how many songs, plain disc or a picture (gallery or your own), write the songs, copies.
   Every price comes from the admin's tables. The total you see is a PREVIEW computed with the same shared maths the
   server uses (shared/cdMath.js); the server recomputes everything and ignores any price sent from here.
   A CD order is an ordinary service order: it is paid with Bakong KHQR or from the customer's wallet (src/CdPay.tsx) and
   followed in "Your CD orders". After either payment the customer sees the same celebration (PaymentScene "cd").
   --------------------------------------------------------------------------------------------- */


const money = (n: number) => '$' + Number(n || 0).toFixed(2);
/** Preview of what a coupon takes off (the server recomputes it from the frozen order). Delivery coupons only touch the delivery fee. */
function couponOffAmount(c: any, subtotal: number, fee: number) {
  const delivery = c.type === 'delivery_percent' || c.type === 'delivery_fixed';
  const base = delivery ? fee : subtotal;
  let d = c.type === 'percent' || c.type === 'delivery_percent' ? base * Number(c.value) / 100 : Number(c.value);
  if (c.max_discount != null) d = Math.min(d, Number(c.max_discount));
  return Math.round(Math.max(0, Math.min(d, base)) * 100) / 100;
}
const couponText = (c: any) => c.type === 'delivery_percent' ? (Number(c.value) >= 100 ? tr('Free delivery', 'ដឹកជញ្ជូនឥតគិតថ្លៃ') : `${Number(c.value)}% ${tr('off delivery', 'បញ្ចុះថ្លៃដឹក')}`)
  : c.type === 'delivery_fixed' ? `${money(Number(c.value))} ${tr('off delivery', 'បញ្ចុះថ្លៃដឹក')}`
  : c.type === 'percent' ? `${Number(c.value)}% ${tr('off', 'បញ្ចុះ')}` : `${money(Number(c.value))} ${tr('off', 'បញ្ចុះ')}`;
const num = (v: any) => Number(v);
const MAX_EXTRA_FILES = MAX_FILES - 1;                       // one file slot is kept for the cover picture
const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const INK = '#0b7f72';

/** The lowest price of one custom CD (cheapest song choice + cheapest cover choice), for the "From $x" line. */
function fromPrice(d: CdData) {
  const s = d.settings;
  const covers = [s.plain_cover_price, s.upload_cover_price, ...(d.covers.length ? [s.picture_cover_price + Math.min(...d.covers.map(c => c.extra_price))] : [])];
  return s.base_price + Math.min(...d.tiers.map(t => t.price)) + Math.min(...covers);
}

/** Ready-made CD options: the admin sets the three prices in Admin -> CDs -> Prices (defaults 1.50 / 4.00 / 5.00). */
export type CdOptPrices = { case_price: number; disc_price: number; both_price: number };
export type CdOption = 'case' | 'disc' | 'both';
export type CdData = { settings: CdSettings & CdOptPrices; tiers: CdTier[]; covers: CdCover[]; products: CdProduct[] };

/** undefined = loading, null = the CD tables are not set up (or unreachable). */
export function useCdData(): CdData | null | undefined {
  const [data, setData] = useState<CdData | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [s, t, c, p] = await Promise.all([
          supabase.from('cd_settings').select('*').eq('id', 1).maybeSingle(),
          supabase.from('cd_song_tiers').select('*').eq('enabled', true).order('sort_order'),
          supabase.from('cd_covers').select('*').eq('enabled', true).order('sort_order'),
          supabase.from('cd_products').select('*').eq('enabled', true).order('sort_order').order('created_at', { ascending: false }),
        ]);
        if (s.error || t.error || c.error || p.error || !s.data) throw s.error || t.error || c.error || p.error || new Error('no settings');
        const st: any = s.data;
        const out: CdData = {
          settings: {
            enabled: st.enabled === true, shop_enabled: st.shop_enabled !== false, custom_enabled: st.custom_enabled !== false,
            base_price: num(st.base_price), plain_cover_price: num(st.plain_cover_price), picture_cover_price: num(st.picture_cover_price), upload_cover_price: num(st.upload_cover_price),
            max_copies: num(st.max_copies) || 20, note_en: st.note_en || '', note_km: st.note_km || '',
            case_price: st.case_price != null ? num(st.case_price) : 1.5, disc_price: st.disc_price != null ? num(st.disc_price) : 4, both_price: st.both_price != null ? num(st.both_price) : 5,
          },
          tiers: ((t.data as any[]) || []).map(r => ({ ...r, price: num(r.price) })),
          covers: ((c.data as any[]) || []).map(r => ({ ...r, extra_price: num(r.extra_price) })),
          products: ((p.data as any[]) || []).map(r => ({ ...r, price: num(r.price) })),
        };
        if (live) setData(out);
      } catch {
        if (live) setData(null);
      }
    })();
    return () => { live = false; };
  }, []);
  return data;
}

/* ============================================ pick up / delivery ============================================ */

type Pin = { lat: number; lng: number; label: string };

function useFulfilment() {
  const [ful, setFul] = useState<'pickup' | 'delivery'>('delivery');
  const [cfg, setCfg] = useState<any>(null);
  const [pin, setPin] = useState<Pin | null>(null);
  const [deliv, setDeliv] = useState<{ phone: string; address: string } | null>(null);
  const [initialPt, setInitialPt] = useState<{ lat: number; lng: number } | null>(null);
  const [dForm, setDForm] = useState({ name: '', phone: '', city: '', notes: '' });
  const [makeDefault, setMakeDefault] = useState(false);

  // store + delivery prices (admin Settings) and the customer's saved details
  useEffect(() => {
    supabase.from('delivery_settings').select('*').eq('id', 1).maybeSingle().then(({ data }: any) => setCfg(data || {}));
    (async () => {
      const { data } = await supabase.auth.getUser();
      const u = data.user?.id;
      if (!u) return;
      const r = await supabase.from('profiles').select('name,phone,delivery_address,delivery_lat,delivery_lng').eq('user_id', u).maybeSingle();
      const p: any = r.data;
      if (!p) return;
      setDForm(f => ({ ...f, name: p.name || '', phone: p.phone || '' }));
      if (p.delivery_lat != null && p.delivery_lng != null) {
        const pt = { lat: Number(p.delivery_lat), lng: Number(p.delivery_lng) };
        setInitialPt(pt);
        // saved delivery details from an earlier order: use them straight away (the customer can still change them)
        const ph = cleanPhone(p.phone || '');
        const ad = String(p.delivery_address || '').trim();
        if (Number.isFinite(pt.lat) && Number.isFinite(pt.lng) && ph && ad) {
          setPin({ lat: pt.lat, lng: pt.lng, label: ad.slice(0, 120) });
          setDeliv({ phone: ph, address: ad.slice(0, 300) });
        }
      }
    })();
  }, []);

  const store = cfg && Number.isFinite(num(cfg.store_lat)) && Number.isFinite(num(cfg.store_lng)) ? { lat: num(cfg.store_lat), lng: num(cfg.store_lng) } : null;
  return { ful, setFul, cfg, pin, setPin, deliv, setDeliv, initialPt, dForm, setDForm, makeDefault, setMakeDefault, store };
}
type Fulfil = ReturnType<typeof useFulfilment>;

const shortLabel = (name: string) => name.split(',').slice(0, 3).join(',').trim();
async function findPlaces(q: string): Promise<{ name: string; lat: number; lng: number }[]> {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=0&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
    const j = await r.json();
    return (Array.isArray(j) ? j : []).map((x: any) => ({ name: shortLabel(x.display_name || ''), lat: Number(x.lat), lng: Number(x.lon) }))
      .filter(x => Number.isFinite(x.lat) && Number.isFinite(x.lng));
  } catch { return []; }
}

/** Delivery only. No map: the customer types the address and phone, then finds the spot by searching or with the phone's location. */
function FulfilmentSection({ f, setErr }: { f: Fulfil; setErr: (s: string) => void }) {
  const { pin, setPin, setDeliv, cfg, store } = f;
  const [phone, setPhone] = useState(f.dForm.phone || '');
  const [addr, setAddr] = useState('');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ name: string; lat: number; lng: number }[]>([]);
  const [spot, setSpot] = useState<{ lat: number; lng: number; name: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  useEffect(() => { if (f.dForm.phone && !phone) setPhone(f.dForm.phone); }, [f.dForm.phone]);   // eslint-disable-line react-hooks/exhaustive-deps

  async function search() {
    if (!q.trim()) return;
    setSearching(true); setErr('');
    const r = await findPlaces(q.trim());
    setResults(r); setSearching(false);
    if (!r.length) setErr(tr('Nothing found. Try another street or place name, or use your location.', 'រកមិនឃើញទេ។ សូមសាកឈ្មោះផ្លូវ ឬទីកន្លែងផ្សេង ឬប្រើទីតាំងរបស់អ្នក។'));
  }
  function useMyLocation() {
    if (!('geolocation' in navigator)) { setErr(tr('This device cannot share its location.', 'ឧបករណ៍នេះមិនអាចចែករំលែកទីតាំងបានទេ។')); return; }
    setLocBusy(true); setErr('');
    navigator.geolocation.getCurrentPosition(
      pos => { setLocBusy(false); setSpot({ lat: pos.coords.latitude, lng: pos.coords.longitude, name: tr('My current location', 'ទីតាំងបច្ចុប្បន្នរបស់ខ្ញុំ') }); setResults([]); },
      () => { setLocBusy(false); setErr(tr('Location not allowed. Search your street or place instead.', 'មិនបានអនុញ្ញាតទីតាំង។ សូមស្វែងរកផ្លូវ ឬទីកន្លែងរបស់អ្នកជំនួស។')); },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }
  function confirm() {
    const ph = cleanPhone(phone);
    if (!ph) { setErr(tr('Enter a valid phone number.', 'សូមបញ្ចូលលេខទូរស័ព្ទត្រឹមត្រូវ។')); return; }
    if (!spot) { setErr(tr('Search your street or place, or use your location, so we can work out the delivery fee.', 'សូមស្វែងរកផ្លូវ ឬទីកន្លែងរបស់អ្នក ឬប្រើទីតាំងរបស់អ្នក ដើម្បីគណនាថ្លៃដឹកជញ្ជូន។')); return; }
    if (addr.trim().length < 3) { setErr(tr('Write your address (house number, street, landmark).', 'សូមសរសេរអាសយដ្ឋានរបស់អ្នក (លេខផ្ទះ ផ្លូវ ទីតាំងសម្គាល់)។')); return; }
    setErr('');
    f.setDForm({ ...f.dForm, phone });
    const full = [addr.trim(), spot.name].filter(Boolean).join(' · ').slice(0, 300);
    setPin({ lat: spot.lat, lng: spot.lng, label: spot.name });
    setDeliv({ phone: ph, address: full });
    // remember it for next time (same profile fields the other orders use)
    supabase.auth.getUser().then(({ data }: any) => {
      const u = data?.user?.id;
      if (u) supabase.from('profiles').update({ phone: ph, delivery_address: full, delivery_lat: spot.lat, delivery_lng: spot.lng, delivery_is_default: true }).eq('user_id', u).then(() => {}, () => {});
    }).catch(() => {});
  }
  const km = store && spot ? calcFee(cfg, store, spot) : null;

  return (
    <div className="ssGroup">
      <span className="ssLabel"><Truck style={{ width: 16, height: 16, verticalAlign: '-3px', marginRight: 6 }} />{tr('Delivery', 'ដឹកជញ្ជូន')}</span>
      {pin ? (
        <div className="ssStore">
          <b>{f.deliv?.address || pin.label}</b>
          <p>{f.deliv?.phone}</p>
          <button type="button" className="ssLinkBtn" onClick={() => { setPin(null); setDeliv(null); }}>{tr('Change delivery details', 'ផ្លាស់ប្តូរព័ត៌មានដឹកជញ្ជូន')}</button>
        </div>
      ) : (
        <div className="ssStore">
          <label className="ssLabel">{tr('Phone number', 'លេខទូរស័ព្ទ')}
            <input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+855 …" />
          </label>
          <label className="ssLabel">{tr('Your address', 'អាសយដ្ឋានរបស់អ្នក')}
            <textarea rows={2} maxLength={200} value={addr} onChange={e => setAddr(e.target.value)} placeholder={tr('House number, street, landmark', 'លេខផ្ទះ ផ្លូវ ទីតាំងសម្គាល់')} />
          </label>
          <span className="ssLabel">{tr('Where should we deliver? (for the delivery fee)', 'តើយើងដឹកទៅទីណា? (សម្រាប់គណនាថ្លៃដឹកជញ្ជូន)')}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <input style={{ flex: 1, minWidth: 0 }} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} placeholder={tr('Search street or place', 'ស្វែងរកផ្លូវ ឬទីកន្លែង')} />
            <button type="button" className="ssLinkBtn" onClick={search} disabled={searching}>{searching ? '…' : tr('Search', 'ស្វែងរក')}</button>
          </div>
          <button type="button" className="ssLinkBtn" onClick={useMyLocation} disabled={locBusy}>{locBusy ? tr('Finding you…', 'កំពុងរកអ្នក…') : tr('Use my current location', 'ប្រើទីតាំងបច្ចុប្បន្នរបស់ខ្ញុំ')}</button>
          {results.map((r, i) => (
            <button type="button" key={i} className="ssLinkBtn" style={{ textAlign: 'left' }} onClick={() => { setSpot(r); setResults([]); setQ(r.name); setErr(''); }}>{r.name}</button>
          ))}
          {spot && <p className="ssHint">📍 {spot.name}{km ? ` · ${km.km.toFixed(1)} km` : ''}</p>}
          <button type="button" className="svcPrimary" onClick={confirm}>{tr('Confirm delivery details', 'បញ្ជាក់ព័ត៌មានដឹកជញ្ជូន')}</button>
        </div>
      )}
    </div>
  );
}

/* ============================================ the disc ============================================ */

/** A round picture of the disc: the chosen cover, or a plain silver disc. */
function DiscArt({ image, label, spin }: { image?: string; label?: string; spin?: boolean }) {
  return (
    <div className={'cdDisc' + (image ? ' pic' : '') + (spin ? ' spin' : '')} style={image ? { backgroundImage: `url("${image}")` } : undefined} role="img" aria-label={label || tr('CD', 'ស៊ីឌី')}>
      <i aria-hidden="true" />
    </div>
  );
}


/* ============================================ the album (see src/albumArt.tsx) ============================================ */

/** Cuts the square the customer framed out of their picture (the file the admin prints from). */
async function cropSquare(src: string, f: Frame): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('image')); i.src = src; });
  const OUT = 1600, a = img.naturalWidth / img.naturalHeight;
  const cw = a >= 1 ? a : 1, ch = a >= 1 ? 1 : 1 / a;
  const dw = cw * f.z * OUT, dh = ch * f.z * OUT;
  const cv = document.createElement('canvas'); cv.width = OUT; cv.height = OUT;
  const g = cv.getContext('2d');
  if (!g) throw new Error('canvas');
  g.fillStyle = '#fff'; g.fillRect(0, 0, OUT, OUT);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (0.5 + f.x) * OUT - dw / 2, (0.5 + f.y) * OUT - dh / 2, dw, dh);
  return new Promise((ok, no) => cv.toBlob(b => (b ? ok(b) : no(new Error('blob'))), 'image/jpeg', 0.92));
}

/* ============================================ the order sheet ============================================ */

type Mode = { kind: 'custom' } | { kind: 'ready'; product: CdProduct };
type Picked = { path: string; name: string };

export function CdSheet({ data, mode, api, PayModal, bakongOn, onClose, onChanged }: {
  data: CdData; mode: Mode; api: Api; PayModal: React.ComponentType<PayProps>; bakongOn?: boolean | null; onClose: () => void; onChanged: () => void;
}) {
  useLang();
  const { settings, tiers, covers } = data;
  const custom = mode.kind === 'custom';
  const product = mode.kind === 'ready' ? mode.product : null;
  const [tierId, setTierId] = useState(tiers[0]?.id || '');
  const [coverMode, setCoverMode] = useState<'plain' | 'gallery' | 'upload'>('plain');
  const [coverId, setCoverId] = useState(covers[0]?.id || '');
  const [own, setOwn] = useState<(Picked & { preview: string }) | null>(null);
  const [frame, setFrame] = useState<Frame>(FRAME0);
  const cropped = useRef<{ key: string; path: string } | null>(null);
  const [albumTitle, setAlbumTitle] = useState('');
  const [songs, setSongs] = useState('');
  const [files, setFiles] = useState<Picked[]>([]);
  const [copies, setCopies] = useState<number | ''>(1);
  const [note, setNote] = useState('');
  const [upBusy, setUpBusy] = useState(false);
  const f = useFulfilment();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<any>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [order, setOrder] = useState<{ id: string; sig: string } | null>(null);
  const [paying, setPaying] = useState<{ orderId: string; first?: any; scene?: 'cd'; image?: string } | null>(null);
  const [wantMethod, setWantMethod] = useState<PayMethod>('khqr');
  const [bal, refreshBal] = useWalletUsd();
  const [walletPaid, setWalletPaid] = useState<(WalletPaid & { total: number; image?: string }) | null>(null);
  const locked = !!paying || !!walletPaid;                     // a payment popup is open: the sheet behind it must not close

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !locked) onClose(); };
    window.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = prev; };
  }, [onClose, locked]);
  useEffect(() => () => { if (own?.preview) URL.revokeObjectURL(own.preview); }, [own?.preview]);

  const copiesN = copies === '' ? 1 : copies;
  const selection: CdSelection = product
    ? { kind: 'ready', product_id: product.id, copies: copiesN }
    : { kind: 'custom', tier_id: tierId, copies: copiesN, cover: coverMode === 'gallery' ? { mode: 'gallery', cover_id: coverId } : { mode: coverMode } };

  const run = (fulfilment: string, point?: { lat: number; lng: number } | null) => computeCdQuote({
    settings: data.settings, tiers: data.tiers, covers: data.covers, products: data.products, selection,
    fulfilment, deliveryCfg: f.cfg, deliveryPoint: point || null,
  });
  const sub = run('pickup');
  const full = f.ful === 'delivery' && f.pin ? run('delivery', f.pin) : sub;
  const needSongs = custom && songs.trim().length < 3 && files.length === 0;
  const needPicture = custom && coverMode === 'upload' && !own;
  const ready = sub.ok && !needSongs && !needPicture && (!!f.pin && !!f.deliv && full.ok);
  const baseTotal = full.ok ? full.quote.total : sub.ok ? sub.quote.total : 0;
  const couponOff = coupon && sub.ok ? couponOffAmount(coupon, full.ok ? full.quote.subtotal : sub.quote.subtotal, full.ok ? full.quote.delivery_fee : 0) : 0;
  const totalNow = Math.round(Math.max(0, baseTotal - couponOff) * 100) / 100;
  const pay = resolveMethod(wantMethod, { khqrOff: bakongOn === false, walletOk: walletCovers(bal, totalNow) });

  /* ---------- files ---------- */
  async function pickOwn(list: FileList | null) {
    const file = list?.[0];
    if (!file) return;
    setErr('');
    if (!COVER_TYPES.includes(file.type)) { setErr(tr('Please choose a JPG, PNG or WebP picture.', 'សូមជ្រើសរើសរូបភាព JPG, PNG ឬ WebP។')); return; }
    if (file.size > MAX_MB * 1024 * 1024) { setErr(tr(`"${file.name}" is bigger than ${MAX_MB} MB.`, `"${file.name}" ធំជាង ${MAX_MB} MB។`)); return; }
    setUpBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) throw new Error('auth');
      const path = await uploadPrivate(uid, file);
      if (own) supabase.storage.from('service-private').remove([own.path]).catch(() => {});
      setOwn({ path, name: file.name, preview: URL.createObjectURL(file) });
      setFrame(FRAME0);
    } catch {
      setErr(tr('Could not upload the picture. Please try again.', 'មិនអាចផ្ទុកឡើងរូបភាពបានទេ។ សូមព្យាយាមម្ដងទៀត។'));
    } finally { setUpBusy(false); }
  }
  function dropOwn() {
    if (own) supabase.storage.from('service-private').remove([own.path, ...(cropped.current ? [cropped.current.path] : [])]).catch(() => {});
    cropped.current = null;
    setOwn(null); setFrame(FRAME0);
  }
  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    setErr('');
    const room = MAX_EXTRA_FILES - files.length;
    if (room <= 0) { setErr(tr(`You can attach up to ${MAX_EXTRA_FILES} files.`, `អ្នកអាចភ្ជាប់ឯកសារបានរហូតដល់ ${MAX_EXTRA_FILES}។`)); return; }
    setUpBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) throw new Error('auth');
      const added: Picked[] = [];
      for (const file of Array.from(list).slice(0, room)) {
        const bad = fileProblem(file);
        if (bad === 'size') { setErr(tr(`"${file.name}" is bigger than ${MAX_MB} MB.`, `"${file.name}" ធំជាង ${MAX_MB} MB។`)); continue; }
        if (bad === 'type') { setErr(tr('Only pictures and PDF files are allowed.', 'អនុញ្ញាតតែរូបភាព និងឯកសារ PDF ប៉ុណ្ណោះ។')); continue; }
        added.push({ path: await uploadPrivate(uid, file), name: file.name });
      }
      if (added.length) setFiles(x => [...x, ...added]);
    } catch {
      setErr(tr('Could not upload the file. Please try again.', 'មិនអាចផ្ទុកឡើងឯកសារបានទេ។ សូមព្យាយាមម្ដងទៀត។'));
    } finally { setUpBusy(false); }
  }
  function dropFile(path: string) {
    setFiles(x => x.filter(y => y.path !== path));
    supabase.storage.from('service-private').remove([path]).catch(() => {});
  }

  /* ---------- coupon ---------- */
  async function applyCoupon() {
    const code = couponInput.trim().toUpperCase();
    if (!code || !sub.ok || couponBusy) return;
    setCouponBusy(true); setErr('');
    try {
      // no delivery fee yet (location not confirmed): ask with a placeholder fee, only to check the coupon is usable; the amount is recomputed live
      const fee = full.ok && full.quote.delivery_fee > 0 ? full.quote.delivery_fee : 1;
      const r = await supabase.rpc('validate_coupon', { p_code: code, p_subtotal: full.ok ? full.quote.subtotal : sub.quote.subtotal, p_fee: fee });
      if (r.error) { setCoupon(null); setErr(/validate_coupon|schema cache/i.test(r.error.message) ? tr('Coupons are not available right now.', 'គូប៉ុងមិនទាន់អាចប្រើបានទេ។') : r.error.message); }
      else setCoupon(r.data);
    } catch (e: any) { setCoupon(null); setErr(e?.message || tr('Could not check the coupon.', 'មិនអាចពិនិត្យគូប៉ុងបានទេ។')); }
    finally { setCouponBusy(false); }
  }

  /* ---------- pay ---------- */
  async function submit() {
    if (busy) return;
    setErr('');
    if (!sub.ok) { setErr(sub.error); return; }
    if (needSongs) { setErr(tr('Write the songs you want, or attach a list of them.', 'សូមសរសេរបទចម្រៀងដែលអ្នកចង់បាន ឬភ្ជាប់បញ្ជីបទចម្រៀង។')); return; }
    if (needPicture) { setErr(tr('Upload the picture you want on the disc.', 'សូមផ្ទុកឡើងរូបភាពដែលអ្នកចង់បានលើឌីស។')); return; }
    if (f.ful === 'delivery' && (!f.pin || !f.deliv)) { setErr(tr('Confirm your delivery details first.', 'សូមបញ្ជាក់ព័ត៌មានដឹកជញ្ជូនរបស់អ្នកជាមុនសិន។')); return; }
    if (!full.ok) { setErr(full.error); return; }
    let coverFile = own?.path;
    if (custom && coverMode === 'upload' && own) {
      // the admin prints from exactly what the customer framed: cut the square out of their picture and upload that
      setBusy(true);
      try {
        const key = `${own.path}|${frame.x}|${frame.y}|${frame.z}`;
        let cp = cropped.current;
        if (!cp || cp.key !== key) {
          const { data: u } = await supabase.auth.getUser();
          const uid = u.user?.id;
          if (!uid) throw new Error('auth');
          const blob = await cropSquare(own.preview, frame);
          const path = await uploadPrivate(uid, new File([blob], 'cover-framed.jpg', { type: 'image/jpeg' }));
          if (cp) supabase.storage.from('service-private').remove([cp.path]).catch(() => {});
          cp = { key, path };
          cropped.current = cp;
        }
        coverFile = cp.path;
      } catch {
        setBusy(false);
        setErr(tr('Could not prepare your picture. Please try again.', 'មិនអាចរៀបចំរូបភាពរបស់អ្នកបានទេ។ សូមព្យាយាមម្ដងទៀត។'));
        return;
      }
      setBusy(false);
    }
    const fr = isMoved(frame) ? { x: round3(frame.x), y: round3(frame.y), z: round3(frame.z) } : undefined;
    const body = {
      kind: mode.kind, copies: copiesN, note: note.trim(),
      ...(product ? { product_id: product.id } : {
        tier_id: tierId, cover: coverMode === 'gallery' ? { mode: 'gallery', cover_id: coverId, frame: fr } : coverMode === 'upload' ? { mode: 'upload', frame: fr } : { mode: coverMode },
        album_title: albumTitle.trim(), songs: songs.trim(), cover_file: coverMode === 'upload' ? coverFile : undefined, files: files.map(x => x.path),
      }),
      fulfilment: f.ful,
      coupon: coupon?.code || undefined,
      delivery: f.ful === 'delivery' && f.pin && f.deliv ? { lat: f.pin.lat, lng: f.pin.lng, phone: f.deliv.phone, address: f.deliv.address } : undefined,
    };
    if (!pay.can) { setErr(pay.method === 'wallet' ? tr('Your wallet balance is not enough. Top up your wallet or pay with KHQR.', 'សមតុល្យកាបូបរបស់អ្នកមិនគ្រប់គ្រាន់ទេ។ សូមបញ្ចូលទឹកប្រាក់ ឬបង់តាម KHQR។') : tr('KHQR is not available right now.', 'KHQR មិនទាន់អាចប្រើបានទេ។')); return; }
    // The form (not the payment method) is what identifies an order: change your mind between KHQR and wallet and the same order is paid.
    const sig = JSON.stringify(body);
    const image = coverPreview || undefined;
    setBusy(true);
    try {
      let orderId = order && order.sig === sig ? order.id : '';
      let first: any;
      if (!orderId) {
        const j = await api('/api/cd/order', pay.method === 'wallet' ? { ...body, pay: 'wallet' } : body);
        if (j?.paid) { onChanged(); onClose(); return; }
        orderId = j.order_id; first = j;
        setOrder({ id: orderId, sig });
      }
      if (pay.method === 'wallet') {
        const r = await payServiceWithWallet(orderId);
        setWalletPaid({ ...r, total: totalNow, image });
        onChanged();
      } else {
        setPaying({ orderId, first: first?.image ? first : undefined, scene: 'cd', image });   // an order made earlier gets a fresh QR in the popup
      }
    } catch (e: any) {
      setErr(e?.message || tr('Could not start the payment. Please try again.', 'មិនអាចចាប់ផ្តើមការទូទាត់បានទេ។ សូមព្យាយាមម្ដងទៀត។'));
    } finally { setBusy(false); refreshBal(); }
  }

  /* ---------- pieces ---------- */
  const q = sub.ok ? sub.quote : null;
  const fq = full.ok ? full.quote : null;
  const coverPreview = product ? product.image_url
    : coverMode === 'gallery' ? covers.find(c => c.id === coverId)?.image_url
    : coverMode === 'upload' ? own?.preview : undefined;
  const aspect = useImageAspect(custom && coverMode !== 'plain' ? coverPreview : undefined);
  useEffect(() => { setFrame(f => { const n = clampFrame(f, aspect); return n.x === f.x && n.y === f.y ? f : n; }); }, [aspect]);
  const picturePrice = settings.picture_cover_price;
  const coverHint = (m: 'plain' | 'gallery' | 'upload') => {
    const p = m === 'plain' ? settings.plain_cover_price : m === 'upload' ? settings.upload_cover_price : picturePrice;
    return p > 0 ? `+${money(p)}` : tr('Free', 'ឥតគិតថ្លៃ');
  };
  const stepper = (
    <div className="ssGroup">
      <span className="ssLabel">{tr('How many CDs?', 'តើចង់បានស៊ីឌីប៉ុន្មាន?')}</span>
      <div className="ssStep">
        <button type="button" aria-label={tr('Less', 'តិចជាង')} onClick={() => setCopies(Math.max(1, copiesN - 1))} disabled={copiesN <= 1}><Minus /></button>
        <input inputMode="numeric" aria-label={tr('How many CDs?', 'តើចង់បានស៊ីឌីប៉ុន្មាន?')} value={copies} placeholder="1"
          onChange={e => { const t = e.target.value.replace(/\D/g, ''); setCopies(t === '' ? '' : Math.min(settings.max_copies, Number(t))); setErr(''); }}
          onBlur={() => { if (copies === '' || copies < 1) setCopies(1); }} />
        <button type="button" aria-label={tr('More', 'ច្រើនជាង')} onClick={() => setCopies(Math.min(settings.max_copies, copiesN + 1))} disabled={copiesN >= settings.max_copies}><Plus /></button>
        <small>1–{settings.max_copies}</small>
      </div>
    </div>
  );

  return (
    <div className="svcScrim" role="presentation" onClick={() => { if (!locked) onClose(); }}>
      <div className="svcSheet ssSheet cdSheet" role="dialog" aria-modal="true" aria-label={custom ? tr('Make my own album', 'បង្កើតអាល់ប៊ុមរបស់ខ្ញុំ') : loc(product!.title_en, product!.title_km)}
        style={{ ['--svc' as any]: INK, ['--svc-fg' as any]: '#fff' }} onClick={e => e.stopPropagation()}>
        <button type="button" className="svcClose" onClick={onClose} aria-label={tr('Close', 'បិទ')}><X /></button>
        <header className="svcSheetHead">
          <span className="svcInk sm"><Disc /></span>
          <h3>{custom ? tr('Make my own album', 'បង្កើតអាល់ប៊ុមរបស់ខ្ញុំ') : loc(product!.title_en, product!.title_km)}</h3>
        </header>

        {/* preview of the disc (custom) or the CD (ready-made) */}
        <div className="cdHero">
          <AlbumArt key={(coverPreview || 'plain') + (custom ? coverMode : '') + (product?.disc_image_url || '')} spin size="lg" image={coverPreview} discPrint={custom && coverMode !== 'plain'} frame={custom ? frame : toFrame(product?.cover_frame)} discImage={product?.disc_image_url || undefined} discFrame={toFrame(product?.disc_frame)} label={custom ? tr('Your album', 'អាល់ប៊ុមរបស់អ្នក') : loc(product!.title_en, product!.title_km)} />
          <div className="cdHeroText">
            {custom ? <b>{albumTitle.trim() || tr('Your album', 'អាល់ប៊ុមរបស់អ្នក')}</b> : <b>{loc(product!.title_en, product!.title_km)}</b>}
            {product?.artist && <span>{product.artist}</span>}
            {product && product.songs > 0 && <span>{tr(`${product.songs} songs`, `${product.songs} បទចម្រៀង`)}</span>}
            {custom && <span>{coverMode === 'plain' ? tr('Plain disc', 'ឌីសធម្មតា') : tr('Picture disc', 'ឌីសមានរូបភាព')}</span>}
          </div>
        </div>

        {product && product.tracklist.trim() && (
          <details className="cdTracks">
            <summary><Music />{tr('Songs on this CD', 'បទចម្រៀងក្នុងស៊ីឌីនេះ')}</summary>
            <ol>{product.tracklist.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 200).map((s, i) => <li key={i}>{s}</li>)}</ol>
          </details>
        )}

        {custom && (
          <>
            {/* 1. how many songs */}
            <div className="ssGroup" role="radiogroup" aria-label={tr('Number of songs', 'ចំនួនបទចម្រៀង')}>
              <span className="ssLabel">{tr('How many songs?', 'តើមានបទចម្រៀងប៉ុន្មាន?')}</span>
              <div className="ssChips">
                {tiers.map(t => (
                  <button type="button" key={t.id} role="radio" aria-checked={tierId === t.id} className={'ssChip' + (tierId === t.id ? ' on' : '')} onClick={() => { setTierId(t.id); setErr(''); }}>
                    <span>{t.label_en.trim() ? loc(t.label_en, t.label_km) : tr(`${t.songs} song${t.songs === 1 ? '' : 's'}`, `${t.songs} បទចម្រៀង`)}</span>
                    <small>{t.price > 0 ? `+${money(t.price)}` : tr('Included', 'រួមបញ្ចូល')}</small>
                  </button>
                ))}
              </div>
            </div>

            {/* 2. the songs */}
            <label className="ssGroup">
              <span className="ssLabel">{tr('Album name', 'ឈ្មោះអាល់ប៊ុម')}<em>{tr('optional', 'ស្រេចចិត្ត')}</em></span>
              <input className="cdInput" maxLength={80} value={albumTitle} onChange={e => setAlbumTitle(e.target.value)} placeholder={tr('For example: Road trip mix', 'ឧទាហរណ៍៖ បទសម្រាប់ធ្វើដំណើរ')} />
            </label>
            <label className="ssGroup">
              <span className="ssLabel">{tr('Which songs do you want?', 'តើអ្នកចង់បានបទចម្រៀងអ្វីខ្លះ?')}</span>
              <textarea rows={5} maxLength={3000} value={songs} onChange={e => { setSongs(e.target.value); setErr(''); }}
                placeholder={tr('One song per line (song and singer), or paste a playlist / Google Drive / Telegram link.', 'មួយបទក្នុងមួយបន្ទាត់ (ឈ្មោះបទ និងអ្នកចម្រៀង) ឬបិទភ្ជាប់តំណបញ្ជីចាក់ / Google Drive / Telegram។')} />
              <span className="ssHint">{tr('You can also attach a picture or PDF of your list below.', 'អ្នកក៏អាចភ្ជាប់រូបភាព ឬ PDF នៃបញ្ជីរបស់អ្នកខាងក្រោម។')}</span>
            </label>
            <div className="ssGroup">
              {files.length > 0 && (
                <ul className="ssFiles">
                  {files.map(x => <li key={x.path}><span>{x.name}</span><button type="button" onClick={() => dropFile(x.path)} aria-label={tr('Remove file', 'លុបឯកសារ')}><Trash2 /></button></li>)}
                </ul>
              )}
              {files.length < MAX_EXTRA_FILES && (
                <label className="svcFile">
                  <ImagePlus />
                  <span><b>{upBusy ? tr('Uploading…', 'កំពុងផ្ទុកឡើង…') : tr('Attach a song list', 'ភ្ជាប់បញ្ជីបទចម្រៀង')}</b><small>{tr(`Picture or PDF, up to ${MAX_MB} MB`, `រូបភាព ឬ PDF រហូតដល់ ${MAX_MB} MB`)}</small></span>
                  <input hidden type="file" multiple accept={FILE_ACCEPT} disabled={upBusy} onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
                </label>
              )}
            </div>

            {/* 3. the cover */}
            <div className="ssGroup" role="radiogroup" aria-label={tr('Disc cover', 'គម្រប់ឌីស')}>
              <span className="ssLabel">{tr('What goes on the disc?', 'តើចង់បានអ្វីលើឌីស?')}</span>
              <div className="ssChips">
                <button type="button" role="radio" aria-checked={coverMode === 'plain'} className={'ssChip' + (coverMode === 'plain' ? ' on' : '')} onClick={() => { setCoverMode('plain'); setFrame(FRAME0); setErr(''); }}>
                  <span>{tr('Plain disc', 'ឌីសធម្មតា')}</span><small>{tr('No picture', 'គ្មានរូបភាព')} · {coverHint('plain')}</small>
                </button>
                {covers.length > 0 && (
                  <button type="button" role="radio" aria-checked={coverMode === 'gallery'} className={'ssChip' + (coverMode === 'gallery' ? ' on' : '')} onClick={() => { setCoverMode('gallery'); setErr(''); }}>
                    <span>{tr('Pick a picture', 'ជ្រើសរូបភាព')}</span><small>{tr('From our gallery', 'ពីវិចិត្រសាលរបស់យើង')} · {coverHint('gallery')}</small>
                  </button>
                )}
                <button type="button" role="radio" aria-checked={coverMode === 'upload'} className={'ssChip' + (coverMode === 'upload' ? ' on' : '')} onClick={() => { setCoverMode('upload'); setErr(''); }}>
                  <span>{tr('My own picture', 'រូបភាពរបស់ខ្ញុំ')}</span><small>{tr('Upload yours', 'ផ្ទុកឡើងរូបរបស់អ្នក')} · {coverHint('upload')}</small>
                </button>
              </div>

              {coverMode === 'gallery' && (
                <div className="cdCovers" role="radiogroup" aria-label={tr('Cover pictures', 'រូបភាពគម្រប')}>
                  {covers.map(c => (
                    <button type="button" key={c.id} role="radio" aria-checked={coverId === c.id} className={'cdCover' + (coverId === c.id ? ' on' : '')} onClick={() => { setCoverId(c.id); setFrame(FRAME0); setErr(''); }}>
                      <img src={c.image_url} alt="" loading="lazy" />
                      <span>{loc(c.name_en, c.name_km)}</span>
                      {c.extra_price > 0 && <small>+{money(c.extra_price)}</small>}
                      {coverId === c.id && <em aria-hidden="true"><Check /></em>}
                    </button>
                  ))}
                </div>
              )}

              {coverMode === 'upload' && (
                own ? (
                  <ul className="ssFiles">
                    <li><span>{own.name}</span><button type="button" onClick={dropOwn} aria-label={tr('Remove picture', 'លុបរូបភាព')}><Trash2 /></button></li>
                  </ul>
                ) : (
                  <label className="svcFile">
                    <ImagePlus />
                    <span><b>{upBusy ? tr('Uploading…', 'កំពុងផ្ទុកឡើង…') : tr('Choose the picture for your disc', 'ជ្រើសរូបភាពសម្រាប់ឌីសរបស់អ្នក')}</b><small>{tr(`JPG, PNG or WebP, up to ${MAX_MB} MB. A square picture works best.`, `JPG, PNG ឬ WebP រហូតដល់ ${MAX_MB} MB។ រូបការ៉េល្អបំផុត។`)}</small></span>
                    <input hidden type="file" accept={COVER_TYPES.join(',')} disabled={upBusy} onChange={e => { pickOwn(e.target.files); e.target.value = ''; }} />
                  </label>
                )
              )}

              {coverMode !== 'plain' && coverPreview && <FrameEditor src={coverPreview} aspect={aspect} frame={frame} onChange={setFrame} />}
            </div>
          </>
        )}

        {stepper}

        <label className="ssGroup">
          <span className="ssLabel">{tr('Anything else we should know?', 'មានអ្វីផ្សេងទៀតដែលយើងគួរដឹង?')}<em>{tr('optional', 'ស្រេចចិត្ត')}</em></span>
          <textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
        </label>

        <FulfilmentSection f={f} setErr={setErr} />

        {/* coupon */}
        <div className="ssGroup">
          <span className="ssLabel">{tr('Coupon', 'គូប៉ុង')}</span>
          {coupon ? (
            <div className="couponApplied" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <TicketPercent style={{ width: 18, height: 18 }} />
              <span style={{ flex: 1 }}><b>{coupon.code}</b> <small>{couponText(coupon)}</small></span>
              <button type="button" className="ssLinkBtn" onClick={() => { setCoupon(null); setCouponInput(''); }} aria-label={tr('Remove coupon', 'ដកគូប៉ុងចេញ')}><X /></button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <input style={{ flex: 1, minWidth: 0 }} value={couponInput} onChange={e => setCouponInput(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }} placeholder={tr('Enter coupon code', 'បញ្ចូលលេខកូដគូប៉ុង')} maxLength={40} />
              <button type="button" className="ssLinkBtn" onClick={applyCoupon} disabled={couponBusy || !couponInput.trim()}>{couponBusy ? tr('Checking…', 'កំពុងពិនិត្យ…') : tr('Apply', 'អនុវត្ត')}</button>
            </div>
          )}
        </div>

        {/* live price summary */}
        <section className="ssSummary" aria-live="polite" aria-label={tr('Price summary', 'សង្ខេបតម្លៃ')}>
          {q ? (
            <dl>
              {q.lines.map((l, i) => (
                <div key={i}><dt>{loc(l.label_en, l.label_km)}</dt><dd>{money(l.amount)}</dd></div>
              ))}
              {q.quantity > 1 && <div><dt>{tr('Price of one CD', 'តម្លៃស៊ីឌីមួយ')}<small> × {q.quantity}</small></dt><dd>{money(q.subtotal)}</dd></div>}
              {f.ful === 'delivery' && (
                <div><dt>{tr('Delivery', 'ដឹកជញ្ជូន')}{fq && fq.distance_km != null && <small> {fq.distance_km.toFixed(1)} km</small>}</dt><dd>{fq ? money(fq.delivery_fee) : tr('choose location', 'ជ្រើសទីតាំង')}</dd></div>
              )}
              {coupon && couponOff > 0 && <div><dt>{tr('Coupon', 'គូប៉ុង')} <small>{coupon.code}</small></dt><dd>-{money(couponOff)}</dd></div>}
              <div className="ssTotal"><dt>{tr('Total', 'សរុប')}</dt><dd>{money(totalNow)}</dd></div>
            </dl>
          ) : <p className="ssHint">{sub.ok ? '' : sub.error}</p>}
        </section>

        {/* how to pay: KHQR or the wallet */}
        <PayMethodPicker method={pay.method} onChange={setWantMethod} total={totalNow} balance={bal} bakongOn={bakongOn} />

        {err && <p className="svcErr" role="alert">{err}</p>}
        <button type="button" className="svcPrimary" disabled={busy || upBusy || !ready || !pay.can} onClick={submit}>
          {busy ? tr('Preparing…', 'កំពុងរៀបចំ…')
            : !ready ? tr('Pay now', 'បង់ឥឡូវនេះ')
            : `${pay.method === 'wallet' ? tr('Pay with wallet', 'បង់ពីកាបូប') : tr('Pay with KHQR', 'បង់តាម KHQR')} · ${money(totalNow)}`}
        </button>
      </div>
      {paying && <PayModal svc={paying} onClose={() => { setPaying(null); onChanged(); }} onPaid={() => { setPaying(null); onChanged(); onClose(); }} />}
      {walletPaid && <CdPaidScreen total={walletPaid.total} orderNumber={walletPaid.orderNumber} balance={walletPaid.balance} image={walletPaid.image} onDone={() => { setWalletPaid(null); onChanged(); onClose(); }} />}
    </div>
  );
}

/** The "make my own album" sheet opened straight from the Services page (like the other services). Loads the CD tables itself. */

/** If anything in the CD screens ever throws, show a small message instead of a white screen. */
class CdBoundary extends React.Component<{ onClose?: () => void; children: React.ReactNode }, { err: string }> {
  state = { err: '' };
  static getDerivedStateFromError(e: any) { return { err: String(e?.message || e || 'error') }; }
  componentDidCatch(e: any) { try { console.error('CD screen error', e); } catch { /* ignore */ } }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="ssOverlay" role="alertdialog" style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.45)' }}>
        <div style={{ background: '#fff', color: '#111', borderRadius: 16, padding: 20, maxWidth: 360, margin: 16 }}>
          <b>{tr('Something went wrong with the CD order.', 'មានបញ្ហាជាមួយការបញ្ជាទិញស៊ីឌី។')}</b>
          <p style={{ fontSize: 13, opacity: .7, wordBreak: 'break-word' }}>{this.state.err}</p>
          <button type="button" className="svcPrimary" onClick={() => { this.setState({ err: '' }); this.props.onClose?.(); }}>{tr('Close', 'បិទ')}</button>
        </div>
      </div>
    );
  }
}

export function CdOrderSheet({ api, PayModal, bakongOn, onClose, onChanged }: { api: Api; PayModal: React.ComponentType<PayProps>; bakongOn?: boolean | null; onClose: () => void; onChanged: () => void }) {
  const data = useCdData();
  const unavailable = data !== undefined && (!data || !data.settings.enabled || !data.settings.custom_enabled || data.tiers.length === 0);
  useEffect(() => { if (unavailable) onClose(); }, [unavailable, onClose]);
  if (!data || unavailable) return null;
  return <CdBoundary onClose={onClose}><CdSheet data={data} mode={{ kind: 'custom' }} api={api} PayModal={PayModal} bakongOn={bakongOn} onClose={onClose} onChanged={onChanged} /></CdBoundary>;
}

/* ============================================ the page ============================================ */

type Chrome = {
  Top: React.ComponentType<{ title?: string; back?: boolean; cart?: boolean }>; Nav: React.ComponentType;
  api?: Api; bakongOn?: boolean | null; PayModal?: React.ComponentType<PayProps>;
};


/* ============================================ "Your CD orders" ============================================ */

type CdOrder = MyOrder & { quantity: number; choices: any[] };
async function fetchCdOrders(): Promise<CdOrder[]> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return [];
  const r = await supabase.from('service_orders')
    .select('id,service_key,status,payment_status,fulfilment,total,created_at,result_paths,price_label,cancel_reason,refund_status,quantity,choices')
    .eq('user_id', u.user.id).eq('service_key', 'cd').order('created_at', { ascending: false }).limit(20);
  if (r.error) return [];
  return ((r.data as any[]) || []).map(o => ({ ...o, total: Number(o.total), result_paths: o.result_paths || [], quantity: Number(o.quantity) || 1, choices: Array.isArray(o.choices) ? o.choices : [] }));
}
type CdStep = 'paid' | 'in_progress' | 'ready' | 'delivering' | 'done';
/** Delivery orders travel; pick-up orders skip the "Delivering" step. */
const cdSteps = (f: MyOrder['fulfilment']): CdStep[] => f === 'delivery' ? ['paid', 'in_progress', 'ready', 'delivering', 'done'] : ['paid', 'in_progress', 'ready', 'done'];
function cdStepLabel(s: CdStep) {
  if (s === 'paid') return tr('Paid', 'បានបង់');
  if (s === 'in_progress') return tr('We\u2019re making it', 'យើងកំពុងធ្វើ');
  if (s === 'ready') return tr('CD complete', 'ស៊ីឌីធ្វើរួច');
  if (s === 'delivering') return tr('Delivering', 'កំពុងដឹក');
  return tr('Complete', 'រួចរាល់');
}
/** The one sentence above the tracker: what is happening to the CD right now. */
function cdStepHint(s: CdStep, f: MyOrder['fulfilment']) {
  if (s === 'paid') return tr('Payment received. We will start soon.', 'បានទទួលការបង់ប្រាក់។ យើងនឹងចាប់ផ្ដើមឆាប់ៗ។');
  if (s === 'in_progress') return tr('Your CD is being made.', 'កំពុងធ្វើស៊ីឌីរបស់អ្នក។');
  if (s === 'ready') return f === 'pickup' ? tr('Ready. Come and pick it up!', 'រួចរាល់ហើយ។ សូមមកយក!') : tr('Made. Waiting to be sent out.', 'ធ្វើរួចហើយ។ រង់ចាំការដឹកជញ្ជូន។');
  if (s === 'delivering') return tr('On its way to you.', 'កំពុងដឹកទៅជូនអ្នក។');
  return tr('All done. Enjoy the music!', 'រួចរាល់ហើយ។ រីករាយជាមួយតន្ត្រី!');
}
function cdStepIcon(s: CdStep) {
  if (s === 'paid') return <CreditCard />;
  if (s === 'in_progress') return <Disc />;
  if (s === 'ready') return <PackageCheck />;
  if (s === 'delivering') return <Truck />;
  return <Check />;
}
/** Every disc still being made, oldest order first, one entry per copy. */
function writerDiscs(orders: CdOrder[]): WriterDisc[] {
  const https = (u: unknown) => typeof u === 'string' && u.startsWith('https://') ? u : undefined;
  return orders.filter(o => ['paid', 'in_progress', 'ready'].includes(o.status))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .flatMap(o => {
      const art = o.choices.find(x => x?.group_id === 'cd')?.art;
      const d = {
        label: o.price_label || tr('CD', 'ស៊ីឌី'),
        show: cdShow(o.choices.find(x => x?.group_id === 'cd')?.art?.cd_option, o.price_label || ''),
        image: o.choices.map(x => https(x?.image_url)).find(Boolean),
        discPrint: /picture/i.test(o.price_label || ''),
        frame: toFrame(art?.cover_frame), discImage: https(art?.disc_image_url), discFrame: toFrame(art?.disc_frame),
      };
      return Array.from({ length: o.quantity }, (_, k) => ({ ...d, key: o.id + k }));
    });
}
function CdOrderCard({ o, onPay }: { o: CdOrder; onPay: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const image: string | undefined = o.choices.map(x => x?.image_url).find(u => typeof u === 'string' && u.startsWith('https://'));
  const printed = /picture/i.test(o.price_label || '');
  const art = o.choices.find(x => x?.group_id === 'cd')?.art;
  const artDisc: string | undefined = typeof art?.disc_image_url === 'string' && art.disc_image_url.startsWith('https://') ? art.disc_image_url : undefined;
  const steps = cdSteps(o.fulfilment);
  const at = Math.max(0, steps.indexOf(o.status as CdStep));
  const cancelled = o.status === 'cancelled';
  const unpaid = o.status === 'awaiting_payment';
  const done = o.status === 'done';
  const wait = waiting(o);
  const making = !cancelled && !unpaid && !done;
  const tone = cancelled ? 'off' : unpaid ? (wait ? 'wait' : 'off') : done ? 'done' : 'making';
  const chip = cancelled ? tr('Cancelled', 'បានលុបចោល')
    : unpaid ? (wait ? tr('Waiting for payment', 'រង់ចាំការទូទាត់') : tr('Expired', 'ផុតកំណត់'))
    : cdStepLabel(steps[at]);
  return (
    <li className={'cdTicket cdTicketCompact tone-' + tone}>
      <button type="button" className="cdOrderSummary" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
        <span className="cdOrderSummaryArt"><AlbumArt size="sm" image={image} discPrint={printed} frame={toFrame(art?.cover_frame)} discImage={artDisc} discFrame={toFrame(art?.disc_frame)} label={o.price_label} /></span>
        <span className="cdOrderSummaryMain">
          <b className="cdTicketTitle">{o.price_label || tr('CD', 'ស៊ីឌី')}</b>
          <small>{svcNo(o.id)} · {new Date(o.created_at).toLocaleDateString()}</small>
          <span className={'cdOrderStatus tone-' + tone}>{chip}</span>
        </span>
        <span className="cdOrderSummaryEnd"><b>{money(o.total)}</b><span>{expanded ? tr('Hide', 'បិទ') : tr('View', 'មើល')} <span aria-hidden="true">{expanded ? '⌃' : '⌄'}</span></span></span>
      </button>
      {expanded && <div className="cdTicketExpanded">
        <div className={'cdTicketHero' + (writerDiscs([o]).length ? ' writing' : '')}>
          <span className="cdTicketChip"><i aria-hidden="true" />{chip}</span>
          <span className="cdTicketNo">{svcNo(o.id)}</span>
          {writerDiscs([o]).length ? <CdWriter discs={writerDiscs([o])} /> : <div className="cdTicketArt"><AlbumArt size="md" spin={making} image={image} discPrint={printed} frame={toFrame(art?.cover_frame)} discImage={artDisc} discFrame={toFrame(art?.disc_frame)} label={o.price_label} /></div>}
        </div>
        <div className="cdTicketBody">
          <b className="cdTicketTitle">{o.price_label || tr('CD', 'ស៊ីឌី')}</b>
          <small className="cdTicketDate">{new Date(o.created_at).toLocaleDateString()}</small>
          {making || done ? <ol className="cdLine" aria-label={tr('Order progress', 'វឌ្ឍនភាពការបញ្ជាទិញ')}>
            {steps.map((step, i) => (
              <li key={step} className={i < at ? 'past' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>
                <i aria-hidden="true">{i < at ? <Check /> : cdStepIcon(step)}</i>
                <div><b>{cdStepLabel(step)}</b>{i === at && <small>{cdStepHint(step, o.fulfilment)}</small>}</div>
              </li>
            ))}
          </ol> : null}
          {cancelled && o.cancel_reason && <p className="ssHint cdOrderNote">{o.cancel_reason}{o.refund_status === 'refunded' ? ' · ' + tr('Refunded', 'បានសងប្រាក់វិញ') : ''}</p>}
        </div>
        <div className="cdTicketFoot">
          <span className="cdOrderQty">{o.quantity} × CD</span>
          <span className="cdOrderTotal">{money(o.total)}</span>
          {wait && <button type="button" className="cdOrderPay" onClick={() => onPay(o.id)}>{tr('Pay now', 'បង់ឥឡូវនេះ')} · {money(o.total)}</button>}
        </div>
      </div>}
    </li>
  );
}


/* ---------- a ready-made CD opens like a page first: description, then the 3 options, then "Add to cart" ---------- */
function CdProductSheet({ p, settings, onClose }: { p: CdProduct; settings: CdData['settings']; onClose: () => void }) {
  useLang();
  const [opt, setOpt] = useState<CdOption>('both');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const hero = useRef<HTMLDivElement>(null);
  const options: { id: CdOption; label: string; price: number }[] = [
    { id: 'case', label: tr('Case only', 'ប្រអប់តែប៉ុណ្ណោះ'), price: settings.case_price },
    { id: 'disc', label: tr('CD only', 'ឌីសតែប៉ុណ្ណោះ'), price: settings.disc_price },
    { id: 'both', label: tr('Both', 'ទាំងពីរ'), price: settings.both_price },
  ];
  const cur = options.find(o => o.id === opt)!;
  const title = loc(p.title_en, p.title_km);
  const desc = loc(p.desc_en, p.desc_km).trim();
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  async function add() {
    if (busy || done) return;
    setBusy(true); setErr('');
    try {
      await addUnifiedCatalogItem({
        kind: 'cd', refId: p.id, price: cur.price, options: { cd_option: opt }, source: hero.current,
        snapshot: { name: `${title} (${cur.label})`, cd_option: opt, title_en: p.title_en, title_km: p.title_km, artist: p.artist, description_en: p.desc_en, description_km: p.desc_km, image: p.image_url || p.disc_image_url || '', image_url: p.image_url, disc_image_url: p.disc_image_url, songs: p.songs, tracklist: p.tracklist, cover_frame: p.cover_frame, disc_frame: p.disc_frame, currency: 'USD' },
      });
      setDone(true);
      window.setTimeout(onClose, 650);
    } catch (x: any) {
      setErr(x?.message || tr('Could not add this CD. Please try again.', 'មិនអាចបន្ថែម CD នេះបានទេ។ សូមព្យាយាមម្តងទៀត។'));
    } finally { setBusy(false); }
  }

  return (
    <div className="svcScrim" role="presentation" onClick={onClose}>
      <div className="svcSheet ssSheet cdSheet cdProductSheet" role="dialog" aria-modal="true" aria-label={title}
        style={{ ['--svc' as any]: INK, ['--svc-fg' as any]: '#fff' }} onClick={e => e.stopPropagation()}>
        <button type="button" className="svcClose" onClick={onClose} aria-label={tr('Close', 'បិទ')}><X /></button>
        <header className="svcSheetHead">
          <span className="svcInk sm"><Disc /></span>
          <h3>{title}</h3>
        </header>

        <div className="cdHero" ref={hero}>
          <AlbumArt key={opt} spin size="lg" show={opt === 'case' ? 'case' : opt === 'disc' ? 'disc' : 'both'} image={p.image_url || undefined} frame={toFrame(p.cover_frame)} discImage={p.disc_image_url || undefined} discFrame={toFrame(p.disc_frame)} label={title} />
          <div className="cdHeroText">
            <b>{title}</b>
            {p.artist && <span>{p.artist}</span>}
            {p.songs > 0 && <span>{tr(`${p.songs} songs`, `${p.songs} បទ`)}</span>}
          </div>
        </div>

        {desc && <p className="cdDesc">{desc}</p>}

        {p.tracklist.trim() && (
          <details className="cdTracks">
            <summary><Music />{tr('Songs on this CD', 'បទចម្រៀងក្នុង CD នេះ')}</summary>
            <ol>{p.tracklist.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 200).map((s, i) => <li key={i}>{s}</li>)}</ol>
          </details>
        )}

        <div className="cdOpts" role="radiogroup" aria-label={tr('What do you want?', 'តើអ្នកចង់បានអ្វី?')}>
          {options.map(o => (
            <button type="button" key={o.id} role="radio" aria-checked={opt === o.id} className={'cdOpt' + (opt === o.id ? ' on' : '')} onClick={() => { setOpt(o.id); setErr(''); }}>
              <b>{o.label}</b><span>{money(o.price)}</span>
            </button>
          ))}
        </div>

        {err && <p className="notice" role="alert">{err}</p>}
        <div className="cdBuyRow">
          <span className="cdBuyTotal">{money(cur.price)}</span>
          <button type="button" className="svcPrimary" disabled={busy || done} onClick={add}>
            {done ? <><Check /> {tr('Added', 'បានបន្ថែម')}</> : busy ? tr('Adding…', 'កំពុងបន្ថែម…') : tr('Add to cart', 'ដាក់ក្នុងកន្ត្រក')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CdPage({ Top, Nav, api, bakongOn, PayModal }: Chrome) {
  useLang();
  const data = useCdData();
  const [sheet, setSheet] = useState<Mode | null>(null);
  const [orders, setOrders] = useState<CdOrder[]>([]);
  const [payOrder, setPayOrder] = useState<{ id: string; total: number } | null>(null);
  const [detail, setDetail] = useState<CdProduct | null>(null);
  const [q, setQ] = useState('');
  const [cartError, setCartError] = useState('');
  const loadOrders = useCallback(() => { fetchCdOrders().then(setOrders).catch(() => {}); }, []);
  useEffect(() => { loadOrders(); }, [loadOrders]);
  useOrderLive(loadOrders);

  const showReady = !!data && data.settings.shop_enabled && data.products.length > 0;
  const term = q.trim().toLowerCase();
  const shownProducts = data ? data.products.filter(p => !term || [p.title_en, p.title_km, p.artist, p.tracklist].some(v => String(v || '').toLowerCase().includes(term))) : [];
  const showCustom = !!data && data.settings.custom_enabled && data.tiers.length > 0;
  // KHQR or the wallet: ordering is possible while at least the page knows whether KHQR is on (the sheet then offers what works)
  const canPay = !!(api && PayModal && bakongOn !== null && bakongOn !== undefined);
  const on = !!data && data.settings.enabled && (showReady || showCustom);
  const note = data ? loc(data.settings.note_en, data.settings.note_km) : '';

  return (
    <>
      <main className="shop svcPage cdPage">
        <Top title={tr('CD service', 'សេវាស៊ីឌី')} back cart />

        <section className="cdIntro" aria-labelledby="cdTitle">
          <div className="cdStage" aria-hidden="true">
            <DiscArt spin />
            <span>♪</span><span>♫</span><span>♪</span>
          </div>
          <div>
            <h1 id="cdTitle">{tr('Your music, on a CD.', 'តន្ត្រីរបស់អ្នក នៅលើស៊ីឌី។')}</h1>
            <p>{tr('Pick a ready-made CD, or make your own album with the songs and the cover you choose.', 'ជ្រើសស៊ីឌីដែលមានស្រាប់ ឬបង្កើតអាល់ប៊ុមផ្ទាល់ខ្លួន ជាមួយបទចម្រៀង និងគម្របដែលអ្នកជ្រើសរើស។')}</p>
          </div>
        </section>

        {data === undefined && <p className="wgNote">{tr('Loading…', 'កំពុងផ្ទុក…')}</p>}
        {data !== undefined && !on && <p className="svcOk cdOff" role="status">{tr('The CD service is not available right now. Please check again soon.', 'សេវាស៊ីឌីមិនទាន់អាចប្រើបានទេ។ សូមត្រឡប់មកមើលម្ដងទៀតឆាប់ៗ។')}</p>}
        
        {on && note && <p className="saNote cdNote">{note}</p>}
        {cartError && <p className="notice">{cartError}</p>}

        {on && data && showReady && (
          <div className="cdSearch" role="search">
            <Search aria-hidden="true" />
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('Search CDs or artists', 'ស្វែងរក CD ឬអ្នកចម្រៀង')} aria-label={tr('Search CDs or artists', 'ស្វែងរក CD ឬអ្នកចម្រៀង')} enterKeyHint="search" autoComplete="off" />
            {q && <button type="button" onClick={() => setQ('')} aria-label={tr('Clear search', 'សម្អាតការស្វែងរក')}><X /></button>}
          </div>
        )}

        {on && data && (
          <ul className="cdGrid">
            {showCustom && !term && (
              <li>
                <button type="button" className="cdProduct cdMake" disabled={!canPay} onClick={() => setSheet({ kind: 'custom' })} aria-label={tr('Make my own album', 'បង្កើតអាល់ប៊ុមរបស់ខ្ញុំ')}>
                  <span className="cdMakeArt">
                    <AlbumArt size="sm" spin label={tr('Make my own album', 'បង្កើតអាល់ប៊ុមរបស់ខ្ញុំ')} />
                    <span className="cdPlus" aria-hidden="true"><Plus /></span>
                  </span>
                  <small>{tr('From', 'ចាប់ពី')} {money(fromPrice(data))}</small>
                </button>
              </li>
            )}
            {showReady && shownProducts.map(p => (
              <li key={p.id}>
                <button type="button" className="cdProduct" onClick={() => setDetail(p)} aria-haspopup="dialog">
                  <AlbumArt size="sm" spin image={p.image_url || undefined} frame={toFrame(p.cover_frame)} discImage={p.disc_image_url || undefined} discFrame={toFrame(p.disc_frame)} label={loc(p.title_en, p.title_km)} />
                  <b>{loc(p.title_en, p.title_km)}</b>
                  {p.artist && <small>{p.artist}</small>}
                  <span className="cdPrice">{tr('From', 'ចាប់ពី')} {money(Math.min(data.settings.case_price, data.settings.disc_price, data.settings.both_price))}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {on && showReady && term && !shownProducts.length && <p className="wgNote" role="status">{tr('No CDs match your search.', 'រកមិនឃើញ CD ដែលត្រូវនឹងការស្វែងរករបស់អ្នកទេ។')}</p>}

        {orders.length > 0 && (
          <section className="cdMine" aria-label={tr('Your CD orders', 'ការបញ្ជាទិញស៊ីឌីរបស់អ្នក')}>
            <h2 className="cdOrdersTitle"><Disc />{tr('Your CD orders', 'ការបញ្ជាទិញស៊ីឌីរបស់អ្នក')}</h2>
            <ul className="cdOrders">
              {orders.map(o => <CdOrderCard key={o.id} o={o} onPay={() => setPayOrder({ id: o.id, total: o.total })} />)}
            </ul>
          </section>
        )}
      </main>
      {detail && data && <CdProductSheet key={detail.id} p={detail} settings={data.settings} onClose={() => setDetail(null)} />}
      {sheet && data && api && PayModal && <CdBoundary onClose={() => setSheet(null)}><CdSheet data={data} mode={sheet} api={api} PayModal={PayModal} bakongOn={bakongOn} onClose={() => setSheet(null)} onChanged={loadOrders} /></CdBoundary>}
      {payOrder && PayModal && <CdPayOrder orderId={payOrder.id} total={payOrder.total} PayModal={PayModal} bakongOn={bakongOn} onClose={() => { setPayOrder(null); loadOrders(); }} onPaid={() => { setPayOrder(null); loadOrders(); }} />}
      <Nav />
    </>
  );
}
