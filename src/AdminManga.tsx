import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, Edit2, Eye, EyeOff, ImagePlus, Images, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { supabase } from './supabase';
import { prepareCover } from './mangaCover';
import { MANGA_SEED, cleanTitle, sortVolumes } from '../shared/mangaMath.js';
import './manga.css';

/* Admin -> Manga. Manga volumes use the unified USD storefront price: $3.00 each. */

type Shell = React.ComponentType<{ title: string; children: React.ReactNode }>;
type Series = { id: string; title: string; author: string; enabled: boolean; sort_order: number };
type Vol = { id: string; series_id: string; vol_no: number; cover_url: string; pdf_path: string; pages: number; price: number; enabled: boolean };
type BulkFile = { name: string; preview: string; volume: number | null; status: 'pending' | 'uploading' | 'success' | 'failed' | 'skipped'; error?: string };
type BulkProgress = { manga: string; files: BulkFile[]; current: number; finished: boolean };

const COVERS = 'manga-covers', PDFS = 'manga-pdfs';   // PDFS only to clean up volumes that were uploaded as PDF before
const errText = (e: any) => String(e?.message || e || 'Something went wrong.');
const fileKey = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40) || 'manga';

export function AdminManga({ Shell }: { Shell: Shell }) {
  const [series, setSeries] = useState<Series[]>([]);
  const [vols, setVols] = useState<Vol[]>([]);
  const [paidOrders, setPaidOrders] = useState<any[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [adding, setAdding] = useState<{ title: string; author: string; volumes: string } | null>(null);
  const [bulkProgress, setBulkProgress] = useState<BulkProgress | null>(null);

  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([
      supabase.from('manga_series').select('*').order('sort_order').order('title'),
      supabase.from('manga_volumes').select('*').order('vol_no'),
      supabase.from('manga_orders').select('*').order('created_at', { ascending: false }).limit(100),
    ]);
    if (a.error || b.error) setMsg(errText(a.error || b.error) + ' — did you run supabase-manga.sql?');
    setSeries((a.data as Series[]) || []); setVols((b.data as Vol[]) || []);
    setPaidOrders(c.error ? [] : c.data || []); setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const volsOf = (id: string) => sortVolumes(vols.filter(v => v.series_id === id));
  const guard = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(label); setMsg('');
    try { await fn(); } catch (e) { setMsg(errText(e)); }
    setBusy(''); load();
  };

  /* ---------- series ---------- */
  const createSeries = (title: string, author: string, volumes: number) => guard('Saving…', async () => {
    const t = cleanTitle(title); if (!t) throw new Error('Give the manga a name.');
    const r = await supabase.from('manga_series').insert({ title: t, author: cleanTitle(author), sort_order: series.length }).select('id').single();
    if (r.error) throw r.error;
    await addVolumeRows(r.data.id, 1, volumes);
    setAdding(null); setOpen(r.data.id);
  });
  async function addVolumeRows(seriesId: string, from: number, count: number) {
    const rows = Array.from({ length: Math.max(0, Math.min(200, count)) }, (_, i) => ({
      series_id: seriesId, vol_no: from + i, pages: 180, price: 3
    }));
    if (!rows.length) return;
    const r = await supabase.from('manga_volumes').upsert(rows, { onConflict: 'series_id,vol_no', ignoreDuplicates: true });
    if (r.error) throw r.error;
  }
  const seedPopular = () => guard('Adding popular manga…', async () => {
    const have = new Set(series.map(s => s.title.toLowerCase()));
    let order = series.length;
    for (const m of MANGA_SEED) {
      if (have.has(m.title.toLowerCase())) continue;
      const r = await supabase.from('manga_series').insert({ title: m.title, author: m.author, sort_order: order++ }).select('id').single();
      if (r.error) throw r.error;
      await addVolumeRows(r.data.id, 1, m.volumes);
    }
  });
  const patchSeries = (s: Series, p: Partial<Series>) => guard('Saving…', async () => { const r = await supabase.from('manga_series').update(p).eq('id', s.id); if (r.error) throw r.error; });
  const removeSeries = (s: Series) => {
    if (!confirm(`Delete “${s.title}” and all its volumes?`)) return;
    guard('Deleting…', async () => {
      const files = volsOf(s.id);
      const pdfs = files.map(v => v.pdf_path).filter(Boolean), covers = files.map(v => coverPath(v.cover_url)).filter(Boolean) as string[];
      if (pdfs.length) await supabase.storage.from(PDFS).remove(pdfs);
      if (covers.length) await supabase.storage.from(COVERS).remove(covers);
      const r = await supabase.from('manga_series').delete().eq('id', s.id); if (r.error) throw r.error;
    });
  };

  /* ---------- volumes ---------- */
  const coverPath = (url: string) => (url.includes(`/${COVERS}/`) ? url.split(`/${COVERS}/`)[1] : '');
  /** Uploads a cover and updates the existing volume by immutable UUID (never upserts/recreates a volume). */
  async function putCover(s: Series, v: Vol, file: File, onlyIfEmpty = false) {
    const existing = await supabase.from('manga_volumes').select('id,cover_url').eq('id', v.id).eq('series_id', s.id).maybeSingle();
    if (existing.error) throw existing.error;
    if (!existing.data) throw new Error(`Volume ${v.vol_no} no longer exists; no volume was created.`);
    if (onlyIfEmpty && existing.data.cover_url) throw new Error(`Volume ${v.vol_no} already has a cover; existing cover was protected.`);
    const cover = await prepareCover(file);
    const coverFile = `${fileKey(s.title)}-${v.vol_no}-${crypto.randomUUID()}.jpg`;
    const up = await supabase.storage.from(COVERS).upload(coverFile, cover, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (up.error) throw up.error;
    const publicUrl = supabase.storage.from(COVERS).getPublicUrl(coverFile).data.publicUrl;
    let update = supabase.from('manga_volumes').update({ cover_url: publicUrl }).eq('id', v.id).eq('series_id', s.id);
    if (onlyIfEmpty) update = update.eq('cover_url', '');
    const r = await update.select('id').single();
    if (r.error) { await supabase.storage.from(COVERS).remove([coverFile]); throw (onlyIfEmpty ? new Error(`Volume ${v.vol_no} changed or already has a cover; existing cover was protected.`) : r.error); }
    if (existing.data.cover_url && coverPath(existing.data.cover_url)) supabase.storage.from(COVERS).remove([coverPath(existing.data.cover_url)]).catch(() => {});
  }
  const uploadOne = (s: Series, v: Vol, f: File | null) => f && guard(`Vol ${v.vol_no}: saving picture…`, () => putCover(s, v, f));
  /** Bulk upload: pictures are assigned in natural filename order to existing volumes
   * that do not have a cover yet. Existing covers and volume rows are never replaced/created. */
  const uploadMany = async (s: Series, selected: File[]) => {
    if (busy || bulkProgress || !selected.length) return;
    const targets = volsOf(s.id).filter(v => !v.cover_url);
    const ordered = [...selected].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    const count = Math.min(targets.length, ordered.length);
    const files: BulkFile[] = ordered.map((f, i) => ({
      name: f.name, preview: URL.createObjectURL(f), volume: i < count ? targets[i].vol_no : null,
      status: 'pending'
    }));
    setMsg('');
    setBulkProgress({ manga: s.title, files, current: -1, finished: false });
    setBusy('Uploading manga covers…');
    let success = 0;
    for (let i = 0; i < count; i++) {
      const f = ordered[i], v = targets[i];
      setBulkProgress(prev => prev ? { ...prev, current: i, files: prev.files.map((item, index) => index === i ? { ...item, status: 'uploading' } : item) } : prev);
      try {
        await putCover(s, v, f, true);
        success++;
        setBulkProgress(prev => prev ? { ...prev, files: prev.files.map((item, index) => index === i ? { ...item, status: 'success', error: undefined } : item) } : prev);
      } catch (e) {
        const error = errText(e);
        setBulkProgress(prev => prev ? { ...prev, files: prev.files.map((item, index) => index === i ? { ...item, status: 'failed', error } : item) } : prev);
      }
    }
    const failed = count - success;
    const extra = ordered.length - count;
    if (extra) setBulkProgress(prev => prev ? { ...prev, files: prev.files.map((item, index) => index >= count ? { ...item, status: 'skipped', error: 'No existing empty volume available' } : item) } : prev);
    const summary = `Bulk upload complete: ${success} uploaded, ${failed} failed${extra ? `, ${extra} not assigned (no empty existing volumes)` : ''}.`;
    setMsg(summary);
    await load();
    setBusy('');
    setBulkProgress(prev => prev ? { ...prev, current: count - 1, finished: true } : prev);
  };
  const patchVol = (v: Vol, p: Partial<Vol>) => guard('Saving…', async () => { const r = await supabase.from('manga_volumes').update(p).eq('id', v.id); if (r.error) throw r.error; });
  const renumberVol = (v: Vol, raw: string) => guard('Updating volume number…', async () => {
    if (!/^\d+$/.test(raw.trim())) throw new Error('Volume number must be a positive whole number.');
    const next = Number(raw);
    if (!Number.isSafeInteger(next) || next < 1) throw new Error('Volume number must be a positive whole number.');
    if (next === v.vol_no) return;
    if (vols.some(other => other.series_id === v.series_id && other.id !== v.id && other.vol_no === next)) throw new Error(`Volume ${next} already exists in this manga series.`);
    if (!window.confirm(`Change ${sTitle(v.series_id)} Vol ${v.vol_no} to Vol ${next}? This keeps the same volume record and cover.`)) return;
    const r = await supabase.rpc('manga_renumber_volume', { p_volume_id: v.id, p_new_vol_no: next });
    if (r.error) throw r.error;
  });
  const sTitle = (seriesId: string) => series.find(item => item.id === seriesId)?.title || 'this manga';
  const removeVol = (v: Vol) => {
    if (!confirm(`Delete volume ${v.vol_no}?`)) return;
    guard('Deleting…', async () => {
      if (v.pdf_path) await supabase.storage.from(PDFS).remove([v.pdf_path]);
      if (coverPath(v.cover_url)) await supabase.storage.from(COVERS).remove([coverPath(v.cover_url)]);
      const r = await supabase.from('manga_volumes').delete().eq('id', v.id); if (r.error) throw r.error;
    });
  };
  return (
    <Shell title="Manga">
      {bulkProgress && createPortal(<BulkUploadOverlay progress={bulkProgress} onDone={() => { bulkProgress.files.forEach(file => URL.revokeObjectURL(file.preview)); setBulkProgress(null); }} />, document.body)}
      {msg && <p className="notice">{msg}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && (
        <>
          <section className="panel mgAdminOrders"><div className="sectionHead"><div><span className="eyebrow">LEGACY ORDER HISTORY</span><h2>Previous Manga orders</h2></div><b>{paidOrders.length}</b></div>{paidOrders.map(o => <article className="mgAdminOrder" key={o.id}><div><b>{o.order_number}</b><small>{new Date(o.created_at).toLocaleString()} · {o.quantity} volume(s)</small><small>{(Array.isArray(o.items) ? o.items : []).map((x: any) => `${x.title} Vol ${x.vol_no}`).join(' · ')}</small></div><strong>{Number(o.total_khr || 0).toLocaleString('en-US')} ៛</strong><span className="mgPaid">{o.payment_status}</span></article>)}{!paidOrders.length && <p className="muted">Older Riel-wallet Manga orders remain listed here. New $3.00 Manga purchases appear in Admin → Orders with the rest of the marketplace orders.</p>}</section>
          <div className="mgTop">
            <p className="muted" style={{ margin: 0 }}>Bulk-select cover pictures to fill existing empty volumes in filename order. Every manga volume is $3.00 and is paid in the normal marketplace checkout.</p>
            <span className="bcaRow" style={{ display: 'flex', gap: 8 }}>
              <button className="secondary" disabled={!!busy} onClick={seedPopular}><Sparkles size={16} />Add popular manga</button>
              <button disabled={!!busy} onClick={() => setAdding({ title: '', author: '', volumes: '1' })}><Plus size={16} />Add manga</button>
            </span>
          </div>
          {busy && <p className="muted">{busy}</p>}

          {adding && (
            <div className="panel" style={{ display: 'grid', gap: 12, marginBottom: 14 }}>
              <div className="two">
                <label>Name<input value={adding.title} maxLength={80} onChange={e => setAdding({ ...adding, title: e.target.value })} placeholder="e.g. One Piece" /></label>
                <label>Author (optional)<input value={adding.author} maxLength={80} onChange={e => setAdding({ ...adding, author: e.target.value })} /></label>
              </div>
              <label>How many volumes to start with<input type="number" min={1} max={200} value={adding.volumes} onChange={e => setAdding({ ...adding, volumes: e.target.value })} /></label>
              <div className="actions">
                <button className="secondary" onClick={() => setAdding(null)}>Cancel</button>
                <button disabled={!!busy} onClick={() => createSeries(adding.title, adding.author, Number(adding.volumes) || 1)}>Add manga</button>
              </div>
            </div>
          )}

          {series.map(s => {
            const list = volsOf(s.id), ready = list.filter(v => !!v.cover_url).length, isOpen = open === s.id;
            return (
              <article key={s.id} className={'mgSeries' + (s.enabled ? '' : ' off')}>
                <header onClick={() => setOpen(isOpen ? null : s.id)}>
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    <span><b>{s.title}</b><small>{s.author ? s.author + ' · ' : ''}{ready}/{list.length} volumes ready{s.enabled ? '' : ' · Hidden'}</small></span>
                  </span>
                </header>
                {isOpen && (
                  <div className="mgBody">
                    <div className="bcaRow" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <label className="secondary" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', padding: '8px 12px', border: '1px solid var(--line,#ccc)', borderRadius: 6, margin: 0 }}><Images size={15} />Add many pictures
                        <input hidden multiple type="file" accept="image/*" disabled={!!busy || !!bulkProgress} onChange={e => { void uploadMany(s, Array.from(e.target.files || [])); e.target.value = ''; }} /></label>
                      <button className="secondary" disabled={!!busy} onClick={() => guard('Adding…', () => addVolumeRows(s.id, (list.at(-1)?.vol_no || 0) + 1, 1))}><Plus size={15} />Add volume</button>
                      <button className="secondary" disabled={!!busy} onClick={() => { const t = prompt('Manga name', s.title); if (t && cleanTitle(t)) patchSeries(s, { title: cleanTitle(t) }); }}>Rename</button>
                      <button className="secondary" disabled={!!busy} onClick={() => patchSeries(s, { enabled: !s.enabled })}>{s.enabled ? <><EyeOff size={15} />Hide</> : <><Eye size={15} />Show</>}</button>
                      <button className="icon danger" disabled={!!busy} onClick={() => removeSeries(s)} aria-label="Delete manga"><Trash2 size={15} /></button>
                    </div>
                    <div className="mgVols">
                      {list.map(v => <VolCard key={v.id} v={v} s={s} busy={!!busy} onUpload={f => uploadOne(s, v, f)} onRenumber={n => renumberVol(v, n)} onPatch={p => patchVol(v, p)} onDelete={() => removeVol(v)} />)}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
          {!series.length && <p className="muted">No manga yet. Press “Add popular manga” or “Add manga”.</p>}
        </>
      )}
    </Shell>
  );
}

function BulkUploadOverlay({ progress, onDone }: { progress: BulkProgress; onDone: () => void }) {
  const total = progress.files.length;
  const completed = progress.files.filter(file => file.status === 'success' || file.status === 'failed' || file.status === 'skipped').length;
  const successful = progress.files.filter(file => file.status === 'success').length;
  const failed = progress.files.filter(file => file.status === 'failed').length;
  const pending = progress.files.filter(file => file.status === 'pending' || file.status === 'uploading').length;
  const active = progress.files[progress.current];
  const percent = total ? Math.round((completed / total) * 100) : 100;
  return (
    <div className="mgUploadShade" role="dialog" aria-modal="true" aria-label="Bulk manga cover upload">
      <section className="mgUploadModal">
        <div className="mgUploadGlow" />
        <div className="mgUploadFloaters" aria-hidden="true">
          {progress.files.slice(0, 5).map((file, i) => <img key={`${file.name}-${i}`} src={file.preview} style={{ ['--float-index' as any]: i } as React.CSSProperties} />)}
        </div>
        {progress.finished ? (
          <div className="mgUploadComplete">
            <div className="mgUploadSuccessMark">✓</div>
            <h2>Upload complete!</h2>
            <p>Your manga covers have been processed.</p>
            <div className="mgUploadStats">
              <span><b>{successful}</b><small>Successful</small></span>
              <span><b>{failed}</b><small>Failed</small></span>
              {progress.files.some(file => file.status === 'skipped') && <span><b>{progress.files.filter(file => file.status === 'skipped').length}</b><small>Unassigned</small></span>}
            </div>
            <button className="mgUploadDone" onClick={onDone}>Done</button>
          </div>
        ) : (
          <>
            <div className="mgUploadIcon"><span>✦</span><span>✧</span><span>✦</span></div>
            <p className="mgUploadEyebrow">YN STUDIO · MANGA LIBRARY</p>
            <h2>Uploading Manga Covers...</h2>
            <div className="mgUploadPercent">{percent}<small>%</small></div>
            <div className="mgUploadTrack"><span style={{ width: `${percent}%` }} /></div>
            <p className="mgUploadCount"><b>{successful} / {total}</b> pictures uploaded</p>
            <div className="mgUploadCurrent">
              <span className="mgUploadSpinner" />
              <div><small>Currently uploading</small><b>{active?.volume != null ? `Volume ${active.volume}` : 'Preparing next picture'}</b></div>
            </div>
            <p className="mgUploadFilename" title={active?.name || ''}>{active?.name || 'Finishing up…'}</p>
            <div className="mgUploadFoot"><span>{pending} remaining</span><span>{failed} failed</span></div>
            <p className="mgUploadWarning">Please don't close this page.</p>
          </>
        )}
        <div className="mgUploadFileList">
          {progress.files.map((file, i) => <div className={`mgUploadFile ${file.status}`} key={`${file.name}-${i}`} title={file.error || file.name}>
            <img src={file.preview} alt="" /><span>{file.name}</span>
            <small>{file.status === 'success' ? 'Uploaded' : file.status === 'failed' ? `Failed: ${file.error}` : file.status === 'skipped' ? 'Not assigned' : file.status === 'uploading' ? 'Uploading…' : 'Waiting'}</small>
          </div>)}
        </div>
      </section>
    </div>
  );
}

function VolCard({ v, s, busy, onUpload, onRenumber, onPatch, onDelete }: { v: Vol; s: Series; busy: boolean; onUpload: (f: File | null) => void; onRenumber: (n: string) => void; onPatch: (p: Partial<Vol>) => void; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [number, setNumber] = useState(String(v.vol_no));
  const has = !!v.cover_url;
  useEffect(() => { if (!editing) setNumber(String(v.vol_no)); }, [v.vol_no, editing]);
  return (
    <div className={'mgVol' + (has ? '' : ' empty')}>
      {has ? <img src={v.cover_url} alt={`${s.title} vol ${v.vol_no}`} loading="lazy" /> : <div className="mgPlaceholder">No picture yet</div>}
      <div className="mgVolHeading"><b>Vol {v.vol_no}</b><button type="button" className="icon mgEditVol" disabled={busy} onClick={() => setEditing(x => !x)} aria-label={`Edit volume number ${v.vol_no}`} title="Edit volume number">{editing ? <X size={14} /> : <Edit2 size={14} />}</button></div>
      {editing && <div className="mgVolEdit"><label>New volume number<input type="number" min={1} step={1} inputMode="numeric" value={number} disabled={busy} onChange={e => setNumber(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { onRenumber(number); setEditing(false); } }} /></label><div className="mgVolEditActions"><button type="button" className="secondary" disabled={busy} onClick={() => { setEditing(false); setNumber(String(v.vol_no)); }}>Cancel</button><button type="button" disabled={busy || !/^\d+$/.test(number.trim()) || !Number.isSafeInteger(Number(number)) || Number(number) < 1} onClick={() => { onRenumber(number); setEditing(false); }}>Save</button></div></div>}
      <label className="secondary mgCoverPick"><ImagePlus size={13} />{has ? 'Change picture' : 'Add picture'}
        <input hidden type="file" accept="image/*" disabled={busy} onChange={e => { onUpload(e.target.files?.[0] || null); e.target.value = ''; }} /></label>
      <div className="mgFixedPrice"><span>Fixed price</span><b>$3.00 USD</b></div>
      <div className="mgRow">
        <button className="secondary" disabled={busy} onClick={() => onPatch({ enabled: !v.enabled })} aria-label={v.enabled ? 'Hide' : 'Show'}>{v.enabled ? <><EyeOff size={13} />Hide</> : <><Eye size={13} />Show</>}</button>
        {!v.enabled && <small>Hidden</small>}
        <button className="icon danger" disabled={busy} onClick={onDelete} aria-label="Delete volume"><Trash2 size={13} /></button>
      </div>
    </div>
  );
}

export default AdminManga;
