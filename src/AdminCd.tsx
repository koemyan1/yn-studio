import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { AlbumArt, FRAME0, FrameEditor, clampFrame, frameForSave, isMoved, toFrame, useImageAspect } from './albumArt';
import type { AlbumPart, Frame } from './albumArt';
import { supabase } from './supabase';
import { computeCdQuote, tierLabel } from '../shared/cdMath.js';
import './serviceShop.css';
import './cd.css';

/* ---------------------------------------------------------------------------------------------
   Admin -> CDs. SQL: supabase-cd-service.sql. Setup: docs/setup/CD-SERVICE-SETUP.md
   Four tabs: Prices and switches, Song choices (16, 30 ... you decide), Cover gallery, Ready-made CDs.
   Orders arrive in Admin -> Service orders (filter "CD"). The admin area is English only; the customer text fields have English + Khmer boxes.
   Every write here goes through RLS (profiles.role = 'admin'); customers can only read, and prices are re-read by the server on every order.
   --------------------------------------------------------------------------------------------- */

type Shell = React.ComponentType<{ title: string; children: React.ReactNode }>;
const money = (n: any) => '$' + Number(n || 0).toFixed(2);
const errText = (e: any) => String(e?.message || e || 'Something went wrong.');
const numberOr = (v: string, d: number) => (v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const okMoney = (v: string) => v !== '' && Number(v) >= 0 && Number(v) <= 10000;
const BUCKET = 'cd-media';

function useFlash() {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  useEffect(() => { if (!msg?.ok) return; const t = window.setTimeout(() => setMsg(null), 3500); return () => window.clearTimeout(t); }, [msg]);
  const node = msg ? <p className={msg.ok ? 'saOk' : 'saErr'} role={msg.ok ? 'status' : 'alert'}>{msg.t}</p> : null;
  return { flash: (ok: boolean, t: string) => setMsg({ ok, t }), node };
}

/** Moves one row up or down and rewrites sort_order for the whole list (10, 20, 30...). */
async function reorder(table: string, list: any[], i: number, dir: -1 | 1) {
  const j = i + dir;
  if (j < 0 || j >= list.length) return null;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  const jobs = next.map((r, k) => ((k + 1) * 10 !== r.sort_order ? supabase.from(table).update({ sort_order: (k + 1) * 10 }).eq('id', r.id) : null)).filter(Boolean) as any[];
  const res = await Promise.all(jobs);
  return res.find(r => r.error)?.error || null;
}

/** Shrinks a picture to at most 1000 px and saves it as JPEG, then uploads it to the public cd-media bucket. Returns the public link. */
async function uploadPicture(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture file (JPG, PNG or WebP).');
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
  const g = c.getContext('2d');
  if (!g) throw new Error('That picture could not be read.');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.88));
  if (!blob) throw new Error('That picture could not be read.');
  const path = `${crypto.randomUUID()}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: false, cacheControl: '31536000', contentType: 'image/jpeg' });
  if (up.error) throw up.error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label>{label}{children}</label>; }
function MoveBtns({ i, n, onMove }: { i: number; n: number; onMove: (d: -1 | 1) => void }) {
  return <><button type="button" onClick={() => onMove(-1)} disabled={i === 0} aria-label="Move up"><ChevronUp size={16} /></button><button type="button" onClick={() => onMove(1)} disabled={i >= n - 1} aria-label="Move down"><ChevronDown size={16} /></button></>;
}

type Tab = 'prices' | 'songs' | 'covers' | 'cds';

export default function AdminCd({ Shell }: { Shell: Shell }) {
  const [tab, setTab] = useState<Tab>('prices');
  const [settings, setSettings] = useState<any>(null);
  const [tiers, setTiers] = useState<any[]>([]);
  const [covers, setCovers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState('');
  const { flash, node } = useFlash();

  const load = useCallback(async () => {
    const [a, b, c, d] = await Promise.all([
      supabase.from('cd_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('cd_song_tiers').select('*').order('sort_order'),
      supabase.from('cd_covers').select('*').order('sort_order'),
      supabase.from('cd_products').select('*').order('sort_order').order('created_at', { ascending: false }),
    ]);
    const bad = a.error || b.error || c.error || d.error;
    if (bad || !a.data) { setFatal('Could not load the CD tables. Did you run supabase-cd-service.sql in Supabase? (' + errText(bad || 'no settings row') + ')'); setLoading(false); return; }
    setSettings(a.data); setTiers((b.data as any[]) || []); setCovers((c.data as any[]) || []); setProducts((d.data as any[]) || []);
    setFatal(''); setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function run(p: PromiseLike<any>, okText: string) {
    const r = await p;
    if (r?.error) { flash(false, errText(r.error)); return false; }
    flash(true, okText); await load(); return true;
  }
  const confirmDel = (what: string) => window.confirm(`Delete ${what}? This cannot be undone. Orders already placed keep their saved prices and pictures.`);
  const TABS: [Tab, string][] = [['prices', 'Prices and switches'], ['songs', `Song choices (${tiers.length})`], ['covers', `Cover gallery (${covers.length})`], ['cds', `Ready-made CDs (${products.length})`]];

  return (
    <Shell title="CDs">
      <div className="saPage">
        {node}
        {fatal && <p className="saErr">{fatal}</p>}
        {loading && <p className="muted">Loading…</p>}
        {!loading && !fatal && settings && (
          <>
            <p className="saNote">Customers can buy the ready-made CDs you add here, or make their own album: they pick how many songs, a plain disc or a picture, and write their songs. You set every price. The service starts switched OFF with example prices: set your real prices, then switch it on. Paid orders appear in <Link to="/admin/service-orders">Service orders</Link> (filter: CD). Customers need Bakong set up to pay.</p>
            <div className="saTabs" role="tablist" aria-label="CD settings">
              {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
            </div>

            {tab === 'prices' && (
              <PricesCard key={JSON.stringify(settings)} s={settings} tiers={tiers} covers={covers}
                onSave={(patch: any) => run(supabase.from('cd_settings').upsert({ id: 1, ...patch, updated_at: new Date().toISOString() }), 'Saved.')} />
            )}

            {tab === 'songs' && (
              <section className="saCard">
                <h3>Song choices</h3>
                <p className="ssHint">The "how many songs" options the customer picks from, for example 16 songs or 30 songs. The price is added to the base price of the blank CD (see Prices and switches). You can add any number you like.</p>
                {tiers.map((t, i) => <TierRow key={t.id + t.songs + t.label_en + t.label_km + t.price + t.enabled} t={t} i={i} n={tiers.length}
                  onSave={(patch: any) => run(supabase.from('cd_song_tiers').update(patch).eq('id', t.id), 'Saved.')}
                  onMove={async (d: -1 | 1) => { const e = await reorder('cd_song_tiers', tiers, i, d); if (e) flash(false, errText(e)); else load(); }}
                  onDelete={() => confirmDel(`the "${tierLabel(t)}" choice`) && run(supabase.from('cd_song_tiers').delete().eq('id', t.id), 'Deleted.')} />)}
                {!tiers.length && <p className="muted">No song choices yet. Customers cannot make their own album until you add one.</p>}
                <div className="saBtns"><button className="pri" onClick={() => run(supabase.from('cd_song_tiers').insert({ songs: 20, price: 2, enabled: true, sort_order: (tiers.length + 1) * 10 }), 'Added. Set the number of songs and the price, then save.')}><Plus size={16} /> Add a choice</button></div>
              </section>
            )}

            {tab === 'covers' && (
              <section className="saCard">
                <h3>Cover gallery</h3>
                <p className="ssHint">Pictures the customer can put on the disc. The price of a gallery picture is set in Prices and switches ("A picture from your gallery"); each picture can add an extra on top. Square pictures look best (they are shown inside a round disc).</p>
                {covers.map((c, i) => <CoverRow key={c.id + c.name_en + c.name_km + c.image_url + c.extra_price + c.enabled} c={c} i={i} n={covers.length}
                  onSave={(patch: any) => run(supabase.from('cd_covers').update(patch).eq('id', c.id), 'Saved.')}
                  onMove={async (d: -1 | 1) => { const e = await reorder('cd_covers', covers, i, d); if (e) flash(false, errText(e)); else load(); }}
                  onDelete={() => confirmDel(`the picture "${c.name_en}"`) && run(supabase.from('cd_covers').delete().eq('id', c.id), 'Deleted.')}
                  onError={(t: string) => flash(false, t)} />)}
                <NewCover count={covers.length} onAdded={() => { flash(true, 'Picture added.'); load(); }} onError={(t: string) => flash(false, t)} />
                <p className="ssHint">Customers can also upload their own picture (priced in Prices and switches). You see it in Service orders, under "Customer files".</p>
              </section>
            )}

            {tab === 'cds' && (
              <section className="saPage">
                <ProductEditor key={'new' + products.length} count={products.length} onSaved={() => { flash(true, 'CD added.'); load(); }} onError={(t: string) => flash(false, t)} />
                {products.map((p, i) => (
                  <ProductEditor key={p.id + p.title_en + p.price + p.enabled + p.image_url + p.songs + (p.disc_image_url || '') + JSON.stringify([p.cover_frame, p.disc_frame])} p={p} i={i} n={products.length} count={products.length}
                    onSaved={() => { flash(true, 'Saved.'); load(); }} onError={(t: string) => flash(false, t)}
                    onMove={async (d: -1 | 1) => { const e = await reorder('cd_products', products, i, d); if (e) flash(false, errText(e)); else load(); }}
                    onDelete={() => confirmDel(`the CD "${p.title_en}"`) && run(supabase.from('cd_products').delete().eq('id', p.id), 'Deleted.')} />
                ))}
                {!products.length && <p className="muted">No ready-made CDs yet. Add one above.</p>}
              </section>
            )}
          </>
        )}
      </div>
    </Shell>
  );
}

/* ============================================ prices + switches ============================================ */

function PricesCard({ s, tiers, covers, onSave }: { s: any; tiers: any[]; covers: any[]; onSave: (patch: any) => void }) {
  const [d, setD] = useState({
    enabled: !!s.enabled, shop_enabled: s.shop_enabled !== false, custom_enabled: s.custom_enabled !== false,
    base_price: String(s.base_price), plain_cover_price: String(s.plain_cover_price), picture_cover_price: String(s.picture_cover_price), upload_cover_price: String(s.upload_cover_price),
    max_copies: String(s.max_copies), note_en: s.note_en || '', note_km: s.note_km || '',
    case_price: String(s.case_price ?? 1.5), disc_price: String(s.disc_price ?? 4), both_price: String(s.both_price ?? 5),
  });
  const hasOpt = s.case_price !== undefined;
  const bad = !okMoney(d.case_price) || !okMoney(d.disc_price) || !okMoney(d.both_price) || !okMoney(d.base_price) || !okMoney(d.plain_cover_price) || !okMoney(d.picture_cover_price) || !okMoney(d.upload_cover_price) || !(Number(d.max_copies) >= 1 && Number(d.max_copies) <= 100);
  const set = (k: string, v: any) => setD({ ...d, [k]: v });

  // example prices, computed with the same shared maths the server uses (what a customer would pay for ONE custom CD)
  const examples = useMemo(() => {
    const settings = { enabled: true, base_price: numberOr(d.base_price, 0), plain_cover_price: numberOr(d.plain_cover_price, 0), picture_cover_price: numberOr(d.picture_cover_price, 0), upload_cover_price: numberOr(d.upload_cover_price, 0), max_copies: 100 };
    const live = tiers.filter(t => t.enabled).map(t => ({ ...t, price: Number(t.price) }));
    const liveCovers = covers.filter(c => c.enabled).map(c => ({ ...c, extra_price: Number(c.extra_price) }));
    const q = (tier: any, cover: any) => { const r = computeCdQuote({ settings, tiers: live, covers: liveCovers, products: [], selection: { kind: 'custom', tier_id: tier.id, cover, copies: 1 }, fulfilment: 'pickup' }); return r.ok ? r.quote.unit_price : null; };
    return live.map(t => ({ label: tierLabel(t), plain: q(t, { mode: 'plain' }), picture: liveCovers[0] ? q(t, { mode: 'gallery', cover_id: liveCovers[0].id }) : null, own: q(t, { mode: 'upload' }) }));
  }, [d, tiers, covers]);

  return (
    <>
      <section className="saCard">
        <h3>Switches</h3>
        <label className="saBtns"><input type="checkbox" checked={d.enabled} onChange={e => set('enabled', e.target.checked)} /> <b>CD service switched on</b> <span className="ssHint">customers see it on the Services page</span></label>
        <label className="saBtns"><input type="checkbox" checked={d.custom_enabled} onChange={e => set('custom_enabled', e.target.checked)} /> <b>"Make my own album"</b> <span className="ssHint">needs at least one song choice</span></label>
        <label className="saBtns"><input type="checkbox" checked={d.shop_enabled} onChange={e => set('shop_enabled', e.target.checked)} /> <b>Ready-made CDs</b> <span className="ssHint">needs at least one CD</span></label>
      </section>

      <section className="saCard">
        <h3>Ready-made CDs: Case only / CD only / Both</h3>
        <p className="ssHint">The customer opens a CD, reads the description and picks one of these three. The price is the same for every ready-made CD. Change it any time.</p>
        {!hasOpt && <p className="saErr">Run supabase-cd-options.sql in Supabase &gt; SQL Editor first, then reload this page. Until then these prices cannot be saved.</p>}
        <div className="cdaPrices">
          <label>Case only ($)<input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.case_price} onChange={e => set('case_price', e.target.value)} /><small>just the case, shown without the disc</small></label>
          <label>CD only ($)<input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.disc_price} onChange={e => set('disc_price', e.target.value)} /><small>just the disc, shown turning</small></label>
          <label>Both ($)<input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.both_price} onChange={e => set('both_price', e.target.value)} /><small>case and disc together</small></label>
        </div>
      </section>

      <section className="saCard">
        <h3>Prices for a custom album (per CD)</h3>
        <p className="ssHint">One CD costs: blank CD and burning + the song choice + the cover. Then it is multiplied by the number of CDs. Delivery is added from Settings → delivery. Set a price to 0 to include it for free.</p>
        <div className="cdaPrices">
          <label>Blank CD and burning ($)<input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.base_price} onChange={e => set('base_price', e.target.value)} /><small>charged on every custom CD</small></label>
          <label>Plain disc, no picture ($)<input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.plain_cover_price} onChange={e => set('plain_cover_price', e.target.value)} /><small>added when the customer wants no picture</small></label>
          <label>A picture from your gallery ($)<input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.picture_cover_price} onChange={e => set('picture_cover_price', e.target.value)} /><small>plus each picture's own extra</small></label>
          <label>The customer's own picture ($)<input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.upload_cover_price} onChange={e => set('upload_cover_price', e.target.value)} /><small>they upload it; you print it</small></label>
          <label>Most CDs in one order<input type="number" min={1} max={100} step="1" inputMode="numeric" value={d.max_copies} onChange={e => set('max_copies', e.target.value)} /><small>1 to 100</small></label>
        </div>
        <p className="ssHint">The song choices are priced in the "Song choices" tab; the ready-made CDs in "Ready-made CDs".</p>
      </section>

      <section className="saCard">
        <h3>What one custom CD costs</h3>
        {examples.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead><tr style={{ textAlign: 'left' }}><th>Songs</th><th>Plain disc</th><th>Gallery picture</th><th>Own picture</th></tr></thead>
              <tbody>{examples.map(x => <tr key={x.label}><td style={{ padding: '6px 8px 6px 0' }}><b>{x.label}</b></td><td>{x.plain == null ? '–' : money(x.plain)}</td><td>{x.picture == null ? '–' : money(x.picture)}</td><td>{x.own == null ? '–' : money(x.own)}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <p className="muted">Add a song choice to see example prices.</p>}
        <p className="ssHint">Updates as you type. The gallery column uses your first gallery picture.</p>
      </section>

      <section className="saCard">
        <h3>Message on the CD page</h3>
        <p className="ssHint">Optional: for example how long a CD takes, or a rule about songs. Shown at the top of the customer's CD page.</p>
        <div className="saRow">
          <Field label="Message (English)"><textarea rows={2} maxLength={300} value={d.note_en} onChange={e => set('note_en', e.target.value)} /></Field>
          <Field label="Message (Khmer)"><textarea rows={2} maxLength={300} value={d.note_km} onChange={e => set('note_km', e.target.value)} /></Field>
        </div>
        <div className="saBtns"><button className="pri" disabled={bad} onClick={() => onSave({
          enabled: d.enabled, shop_enabled: d.shop_enabled, custom_enabled: d.custom_enabled,
          base_price: numberOr(d.base_price, 0), plain_cover_price: numberOr(d.plain_cover_price, 0), picture_cover_price: numberOr(d.picture_cover_price, 0), upload_cover_price: numberOr(d.upload_cover_price, 0),
          max_copies: Math.min(100, Math.max(1, Math.trunc(numberOr(d.max_copies, 20)))), note_en: d.note_en.trim(), note_km: d.note_km.trim(),
          ...(hasOpt ? { case_price: numberOr(d.case_price, 0), disc_price: numberOr(d.disc_price, 0), both_price: numberOr(d.both_price, 0) } : {}),
        })}>Save</button>{bad && <span className="saErr" style={{ padding: '6px 10px' }}>Check the prices (0 to 10000) and the number of CDs (1 to 100).</span>}</div>
      </section>
    </>
  );
}

/* ============================================ song choices ============================================ */

function TierRow({ t, i, n, onSave, onMove, onDelete }: any) {
  const [d, setD] = useState({ songs: String(t.songs), label_en: t.label_en || '', label_km: t.label_km || '', price: String(t.price), enabled: t.enabled });
  const bad = !(Number.isInteger(Number(d.songs)) && Number(d.songs) >= 1 && Number(d.songs) <= 500) || !okMoney(d.price);
  return (
    <div className={'saItem' + (d.enabled ? '' : ' off')}>
      <div className="saRow">
        <Field label="Number of songs"><input type="number" min={1} max={500} step="1" inputMode="numeric" value={d.songs} onChange={e => setD({ ...d, songs: e.target.value })} /></Field>
        <Field label="Price added per CD ($)"><input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.price} onChange={e => setD({ ...d, price: e.target.value })} /></Field>
        <Field label="Label (English, optional)"><input value={d.label_en} maxLength={60} placeholder={`${d.songs || '?'} songs`} onChange={e => setD({ ...d, label_en: e.target.value })} /></Field>
        <Field label="Label (Khmer, optional)"><input value={d.label_km} maxLength={60} onChange={e => setD({ ...d, label_km: e.target.value })} /></Field>
      </div>
      <div className="saBtns">
        <label><input type="checkbox" checked={d.enabled} onChange={e => setD({ ...d, enabled: e.target.checked })} /> On</label>
        <button className="pri" disabled={bad} onClick={() => onSave({ songs: Math.trunc(Number(d.songs)), price: numberOr(d.price, 0), label_en: d.label_en.trim(), label_km: d.label_km.trim(), enabled: d.enabled })}>Save</button>
        <MoveBtns i={i} n={n} onMove={onMove} />
        <button className="danger" onClick={onDelete} aria-label="Delete choice"><Trash2 size={16} /></button>
      </div>
    </div>
  );
}

/* ============================================ cover gallery ============================================ */

function CoverRow({ c, i, n, onSave, onMove, onDelete, onError }: any) {
  const [d, setD] = useState({ name_en: c.name_en, name_km: c.name_km || '', extra_price: String(c.extra_price), enabled: c.enabled, image_url: c.image_url });
  const [busy, setBusy] = useState(false);
  const bad = !d.name_en.trim() || !okMoney(d.extra_price);
  async function replace(f: File | null | undefined) {
    if (!f) return;
    setBusy(true);
    try { setD({ ...d, image_url: await uploadPicture(f) }); } catch (e) { onError(errText(e)); }
    setBusy(false);
  }
  return (
    <div className={'saItem' + (d.enabled ? '' : ' off')}>
      <div className="cdaRowTop">
        <img className="cdaThumb" src={d.image_url} alt="" />
        <div className="saRow">
          <Field label="Name (English)"><input value={d.name_en} maxLength={60} onChange={e => setD({ ...d, name_en: e.target.value })} /></Field>
          <Field label="Name (Khmer)"><input value={d.name_km} maxLength={60} onChange={e => setD({ ...d, name_km: e.target.value })} /></Field>
          <Field label="Extra price ($)"><input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.extra_price} onChange={e => setD({ ...d, extra_price: e.target.value })} /></Field>
        </div>
      </div>
      <div className="saBtns">
        <label><input type="checkbox" checked={d.enabled} onChange={e => setD({ ...d, enabled: e.target.checked })} /> On</label>
        <label className="saBtns" style={{ cursor: 'pointer' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 14px', border: '1.5px solid var(--line,#e9e2f4)', borderRadius: 12, fontWeight: 800 }}><ImagePlus size={16} /> {busy ? 'Uploading…' : 'Change picture'}</span><input hidden type="file" accept="image/*" disabled={busy} onChange={e => { replace(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <button className="pri" disabled={bad || busy} onClick={() => onSave({ name_en: d.name_en.trim(), name_km: d.name_km.trim(), extra_price: numberOr(d.extra_price, 0), enabled: d.enabled, image_url: d.image_url })}>Save</button>
        <MoveBtns i={i} n={n} onMove={onMove} />
        <button className="danger" onClick={onDelete} aria-label="Delete picture"><Trash2 size={16} /></button>
      </div>
    </div>
  );
}

function NewCover({ count, onAdded, onError }: { count: number; onAdded: () => void; onError: (t: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  async function add(f: File | null | undefined) {
    if (!f) return;
    setBusy(true);
    try {
      const image_url = await uploadPicture(f);
      const r = await supabase.from('cd_covers').insert({ name_en: name.trim() || f.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Picture', image_url, enabled: true, sort_order: (count + 1) * 10 });
      if (r.error) throw r.error;
      setName(''); onAdded();
    } catch (e) { onError(errText(e) + (/bucket|cd_covers/i.test(errText(e)) ? ' (did you run supabase-cd-service.sql?)' : '')); }
    setBusy(false);
  }
  return (
    <div className="saItem">
      <div className="saRow">
        <Field label="Name for the new picture (optional)"><input value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder="Sunset" /></Field>
      </div>
      <label className="saBtns" style={{ cursor: busy ? 'wait' : 'pointer' }}>
        <span className="pri" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 14px', border: '1.5px solid #0b7f72', borderRadius: 12, fontWeight: 800, background: '#0b7f72', color: '#fff' }}><Plus size={16} /> {busy ? 'Uploading…' : 'Add a picture'}</span>
        <input hidden type="file" accept="image/*" disabled={busy} onChange={e => { add(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
    </div>
  );
}

/* ============================================ album designer (ready-made CDs) ============================================ */

/**
 * The album the way the customer sees it: the sleeve in front, the disc half pulled out behind it.
 * Click the ALBUM COVER to give it a (square) picture and drag it to fit; click the DISC to put a picture on the disc and drag it to fit the circle.
 * The preview above is the same component the customer page uses, so what you see here is what the customer gets.
 */
export function AlbumDesigner({ cover, disc, coverFrame, discFrame, onCover, onDisc, onCoverFrame, onDiscFrame, onCopyToDisc, onBusy, onError }: {
  cover: string; disc: string; coverFrame: Frame; discFrame: Frame;
  onCover: (url: string) => void; onDisc: (url: string) => void; onCoverFrame: (f: Frame) => void; onDiscFrame: (f: Frame) => void;
  onCopyToDisc: () => void; onBusy: (b: boolean) => void; onError: (t: string) => void;
}) {
  const [part, setPart] = useState<AlbumPart>('cover');
  const [up, setUp] = useState(false);
  const isCover = part === 'cover';
  const src = isCover ? cover : disc;
  const frame = isCover ? coverFrame : discFrame;
  const aspect = useImageAspect(src || undefined);
  // a picture that is not square may only be dragged as far as it covers the frame
  useEffect(() => {
    if (!src) return;
    const n = clampFrame(frame, aspect);
    if (n.x !== frame.x || n.y !== frame.y) (isCover ? onCoverFrame : onDiscFrame)(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect, src, part]);

  async function pick(f: File | null | undefined) {
    if (!f) return;
    setUp(true); onBusy(true);
    try { const url = await uploadPicture(f); (isCover ? onCover : onDisc)(url); }
    catch (e) { onError(errText(e) + (/bucket/i.test(errText(e)) ? ' (did you run supabase-cd-service.sql?)' : '')); }
    setUp(false); onBusy(false);
  }
  const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 14px', border: '1.5px solid var(--line,#e9e2f4)', borderRadius: 12, fontWeight: 800, cursor: up ? 'wait' : 'pointer' };

  return (
    <div className="cdaDesigner">
      <div className="cdaLeft">
      <div className="cdaStage">
        <AlbumArt size="lg" image={cover || undefined} frame={coverFrame} discImage={disc || undefined} discFrame={discFrame} active={part} onPick={setPart} label="Album preview" />
      </div>
      <div className="cdaParts" role="tablist" aria-label="Which picture to edit">
        <button type="button" role="tab" aria-selected={isCover} className={isCover ? 'on' : ''} onClick={() => setPart('cover')}>Album cover{cover ? '' : ' (no picture)'}</button>
        <button type="button" role="tab" aria-selected={!isCover} className={!isCover ? 'on' : ''} onClick={() => setPart('disc')}>Disc{disc ? '' : ' (no picture)'}</button>
      </div>
      <p className="ssHint cdaTip">Click the <b>album cover</b> or the <b>disc</b> in the picture above to choose which one you are editing, add its picture, then drag the picture to fit.</p>
      </div>

      <div className="cdaRight">
      <div className="saBtns">
        <label style={{ cursor: up ? 'wait' : 'pointer' }}>
          <span style={btn}><ImagePlus size={16} /> {up ? 'Uploading…' : src ? (isCover ? 'Change the cover picture' : 'Change the disc picture') : (isCover ? 'Add the album cover picture' : 'Add the disc picture')}</span>
          <input hidden type="file" accept="image/*" disabled={up} onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {!isCover && cover && cover !== disc && <button type="button" onClick={onCopyToDisc}>Use the cover picture on the disc</button>}
        {src && <button type="button" className="danger" onClick={() => (isCover ? onCover('') : onDisc(''))} aria-label={isCover ? 'Remove the cover picture' : 'Remove the disc picture'}><Trash2 size={16} /> Remove</button>}
      </div>

      {src ? (
        <FrameEditor key={part + src} src={src} aspect={aspect} frame={frame} onChange={isCover ? onCoverFrame : onDiscFrame} shape={isCover ? 'square' : 'disc'}
          title={isCover ? 'Drag the picture to fit the album cover' : 'Drag the picture to fit the disc'}
          hint={isCover ? 'The square is the album cover.' : 'The circle is the disc (the small circle in the middle is the hole).'} />
      ) : (
        <p className="ssHint">{isCover ? 'No cover picture yet. Square pictures fit best; any picture can be dragged and zoomed to fit.' : 'No disc picture: the customer sees a silver disc with the cover picture as a small label. Add a picture to print it on the whole disc.'}</p>
      )}
      </div>
    </div>
  );
}

/* ============================================ ready-made CDs ============================================ */

export function ProductEditor({ p, i = 0, n = 0, count, onSaved, onError, onMove, onDelete }: { p?: any; i?: number; n?: number; count: number; onSaved: () => void; onError: (t: string) => void; onMove?: (d: -1 | 1) => void; onDelete?: () => void }) {
  const isNew = !p;
  const [d, setD] = useState({
    title_en: p?.title_en || '', title_km: p?.title_km || '', artist: p?.artist || '',
    songs: String(p?.songs ?? 0), tracklist: p?.tracklist || '', price: p ? String(p.price) : '', enabled: p ? !!p.enabled : true, image_url: p?.image_url || '',
    disc_image_url: p?.disc_image_url || '',
  });
  const [coverFrame, setCoverFrame] = useState<Frame>(toFrame(p?.cover_frame) || FRAME0);
  const [discFrame, setDiscFrame] = useState<Frame>(toFrame(p?.disc_frame) || FRAME0);
  const [busy, setBusy] = useState(false);
  const bad = !d.title_en.trim() || !okMoney(d.price) || !(Number.isInteger(Number(d.songs || 0)) && Number(d.songs || 0) >= 0 && Number(d.songs || 0) <= 500);
  const set = (k: string, v: any) => setD(x => ({ ...x, [k]: v }));
  async function save() {
    if (bad || busy) return;
    setBusy(true);
    const row = {
      title_en: d.title_en.trim().slice(0, 120), title_km: d.title_km.trim().slice(0, 120), artist: d.artist.trim().slice(0, 120),
      songs: Math.trunc(numberOr(d.songs, 0)),
      tracklist: d.tracklist.trim().slice(0, 6000), price: numberOr(d.price, 0), enabled: d.enabled, image_url: d.image_url,
    };
    const artUsed = !!d.disc_image_url || isMoved(coverFrame) || isMoved(discFrame);
    if (artUsed || (p && 'disc_image_url' in p)) Object.assign(row, { disc_image_url: d.disc_image_url, cover_frame: frameForSave(coverFrame), disc_frame: frameForSave(discFrame) });
    const r = p ? await supabase.from('cd_products').update(row).eq('id', p.id) : await supabase.from('cd_products').insert({ ...row, sort_order: (count + 1) * 10 });
    setBusy(false);
    if (r.error) { onError(errText(r.error) + (/disc_image_url|cover_frame|disc_frame/i.test(errText(r.error)) ? ' (run supabase-cd-album-art.sql once in Supabase, then try again)' : /cd_products/i.test(errText(r.error)) ? ' (did you run supabase-cd-service.sql?)' : '')); return; }
    onSaved();
  }
  const form = (
    <>
      <AlbumDesigner cover={d.image_url} disc={d.disc_image_url} coverFrame={coverFrame} discFrame={discFrame}
        onCover={(url) => { setD(x => ({ ...x, image_url: url })); setCoverFrame(FRAME0); }} onDisc={(url) => { setD(x => ({ ...x, disc_image_url: url })); setDiscFrame(FRAME0); }}
        onCoverFrame={setCoverFrame} onDiscFrame={setDiscFrame}
        onCopyToDisc={() => { setD(x => ({ ...x, disc_image_url: x.image_url })); setDiscFrame(coverFrame); }}
        onBusy={setBusy} onError={onError} />
      <div className="saRow">
        <Field label="Title (English)"><input value={d.title_en} maxLength={120} onChange={e => set('title_en', e.target.value)} /></Field>
        <Field label="Title (Khmer)"><input value={d.title_km} maxLength={120} onChange={e => set('title_km', e.target.value)} /></Field>
        <Field label="Artist / singer"><input value={d.artist} maxLength={120} onChange={e => set('artist', e.target.value)} /></Field>
        <Field label="Price per CD ($)"><input type="number" min={0} max={10000} step="0.01" inputMode="decimal" value={d.price} onChange={e => set('price', e.target.value)} /></Field>
        <Field label="Number of songs"><input type="number" min={0} max={500} step="1" inputMode="numeric" value={d.songs} onChange={e => set('songs', e.target.value)} /></Field>
      </div>
      <Field label="Song list (one song per line, optional)"><textarea rows={4} maxLength={6000} value={d.tracklist} onChange={e => set('tracklist', e.target.value)} /></Field>
      <div className="saBtns">
        <label><input type="checkbox" checked={d.enabled} onChange={e => set('enabled', e.target.checked)} /> On (customers can buy it)</label>
        <button className="pri" disabled={bad || busy} onClick={save}>{isNew ? 'Add this CD' : 'Save'}</button>
        {!isNew && onMove && <MoveBtns i={i} n={n} onMove={onMove} />}
        {!isNew && onDelete && <button className="danger" onClick={onDelete} aria-label="Delete CD"><Trash2 size={16} /></button>}
      </div>
      {bad && <p className="ssHint">A CD needs a title and a price from 0 to 10000.</p>}
    </>
  );
  if (isNew) return <section className="saCard"><h3>Add a ready-made CD</h3>{form}</section>;
  return (
    <details className={'saCard' + (d.enabled ? '' : ' off')} style={d.enabled ? undefined : { opacity: 0.7 }}>
      <summary style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', listStyle: 'none' }}>
        {p.image_url ? <img className="cdaThumb" src={p.image_url} alt="" /> : <span className="cdaThumb" aria-hidden="true" />}
        <span style={{ minWidth: 0, flex: 1 }}><b>{p.title_en}</b>{p.artist ? <> · {p.artist}</> : null}<br /><small className="muted">{money(p.price)}{p.songs ? ` · ${p.songs} songs` : ''}{p.enabled ? '' : ' · off'}</small></span>
      </summary>
      <div className="saPage" style={{ marginTop: 12 }}>{form}</div>
    </details>
  );
}
