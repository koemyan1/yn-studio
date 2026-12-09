import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Eye, EyeOff, ExternalLink, FileUp, Files, Plus, Sparkles, Trash2 } from 'lucide-react';
import { supabase } from './supabase';
import { readPdf } from './mangaPdf';
import { MANGA_SEED, MAX_PDF_MB, cleanTitle, sortVolumes, volFromName, volumePrice } from '../shared/mangaMath.js';
import './manga.css';

/* ---------------------------------------------------------------------------------------------
   Admin -> Manga
     Add a manga, add its volumes, upload the PDF of each volume. The page count, the cover (first page) and the price are made
     from the PDF by themselves. Admin sees every PDF; customers only get cover, pages and price (see supabase-manga.sql).
   SQL: supabase-manga.sql
   --------------------------------------------------------------------------------------------- */

type Shell = React.ComponentType<{ title: string; children: React.ReactNode }>;
type Series = { id: string; title: string; author: string; enabled: boolean; sort_order: number };
type Vol = { id: string; series_id: string; vol_no: number; cover_url: string; pdf_path: string; pages: number; price: number; enabled: boolean };

const COVERS = 'manga-covers', PDFS = 'manga-pdfs';
const riel = (n: number) => Math.round(Number(n) || 0).toLocaleString('en-US') + ' ៛';
const errText = (e: any) => String(e?.message || e || 'Something went wrong.');
const fileKey = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40) || 'manga';

export function AdminManga({ Shell }: { Shell: Shell }) {
  const [series, setSeries] = useState<Series[]>([]);
  const [vols, setVols] = useState<Vol[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [adding, setAdding] = useState<{ title: string; author: string; volumes: string } | null>(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from('manga_series').select('*').order('sort_order').order('title'),
      supabase.from('manga_volumes').select('*').order('vol_no'),
    ]);
    if (a.error || b.error) setMsg(errText(a.error || b.error) + ' — did you run supabase-manga.sql?');
    setSeries((a.data as Series[]) || []); setVols((b.data as Vol[]) || []); setLoading(false);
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
    const rows = Array.from({ length: Math.max(0, Math.min(200, count)) }, (_, i) => ({ series_id: seriesId, vol_no: from + i }));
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
    if (!confirm(`Delete “${s.title}” and all its volumes and PDFs?`)) return;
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
  /** Reads the PDF, uploads it (private) + its cover (public) and fills pages and price. Replaces the old files. */
  async function putPdf(s: Series, volNo: number, file: File) {
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') throw new Error(`${file.name}: choose a PDF file.`);
    if (file.size > MAX_PDF_MB * 1024 * 1024) throw new Error(`${file.name} is bigger than ${MAX_PDF_MB} MB (Supabase free plan limit). Compress it first.`);
    const info = await readPdf(file);
    const id = crypto.randomUUID();
    const pdfPath = `${s.id}/${volNo}-${id}.pdf`, coverFile = `${fileKey(s.title)}-${volNo}-${id}.jpg`;
    const up1 = await supabase.storage.from(PDFS).upload(pdfPath, file, { contentType: 'application/pdf', upsert: false });
    if (up1.error) throw up1.error;
    const up2 = await supabase.storage.from(COVERS).upload(coverFile, info.cover, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (up2.error) { await supabase.storage.from(PDFS).remove([pdfPath]); throw up2.error; }
    const old = vols.find(v => v.series_id === s.id && v.vol_no === volNo);
    const row = { series_id: s.id, vol_no: volNo, pdf_path: pdfPath, cover_url: supabase.storage.from(COVERS).getPublicUrl(coverFile).data.publicUrl, pages: info.pages, price: volumePrice(info.pages), enabled: true };
    const r = await supabase.from('manga_volumes').upsert(row, { onConflict: 'series_id,vol_no' });
    if (r.error) { await supabase.storage.from(PDFS).remove([pdfPath]); await supabase.storage.from(COVERS).remove([coverFile]); throw r.error; }
    if (old?.pdf_path) supabase.storage.from(PDFS).remove([old.pdf_path]).catch(() => {});
    if (old?.cover_url && coverPath(old.cover_url)) supabase.storage.from(COVERS).remove([coverPath(old.cover_url)]).catch(() => {});
  }
  const uploadOne = (s: Series, v: Vol, f: File | null) => f && guard(`Vol ${v.vol_no}: reading PDF…`, () => putPdf(s, v.vol_no, f));
  /** Many PDFs at once: the volume number is taken from each file name ("vol 12", "v03", "12"). */
  const uploadMany = (s: Series, files: File[]) => guard('Uploading…', async () => {
    const bad: string[] = [];
    let n = 0;
    for (const f of files) {
      const no = volFromName(f.name);
      if (!no) { bad.push(f.name); continue; }
      setBusy(`Uploading ${++n}/${files.length}: vol ${no}…`);
      try { await putPdf(s, no, f); } catch (e) { bad.push(`${f.name} (${errText(e)})`); }
    }
    if (bad.length) setMsg('Not uploaded: ' + bad.join(' · ') + ' — name files like “vol 12.pdf”.');
  });
  const patchVol = (v: Vol, p: Partial<Vol>) => guard('Saving…', async () => { const r = await supabase.from('manga_volumes').update(p).eq('id', v.id); if (r.error) throw r.error; });
  const removeVol = (v: Vol) => {
    if (!confirm(`Delete volume ${v.vol_no}?`)) return;
    guard('Deleting…', async () => {
      if (v.pdf_path) await supabase.storage.from(PDFS).remove([v.pdf_path]);
      if (coverPath(v.cover_url)) await supabase.storage.from(COVERS).remove([coverPath(v.cover_url)]);
      const r = await supabase.from('manga_volumes').delete().eq('id', v.id); if (r.error) throw r.error;
    });
  };
  async function openPdf(v: Vol, s: Series, save: boolean) {
    const r = await supabase.storage.from(PDFS).createSignedUrl(v.pdf_path, 300, save ? { download: `${s.title} vol ${v.vol_no}.pdf` } : undefined);
    if (r.error || !r.data) { setMsg(errText(r.error)); return; }
    window.open(r.data.signedUrl, '_blank', 'noopener');
  }

  return (
    <Shell title="Manga">
      {msg && <p className="notice">{msg}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && (
        <>
          <div className="mgTop">
            <p className="muted" style={{ margin: 0 }}>Upload each volume’s PDF: pages, cover and price are made automatically. Customers see only cover, pages and price.</p>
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
            const list = volsOf(s.id), ready = list.filter(v => v.pdf_path).length, isOpen = open === s.id;
            return (
              <article key={s.id} className={'mgSeries' + (s.enabled ? '' : ' off')}>
                <header onClick={() => setOpen(isOpen ? null : s.id)}>
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    <span><b>{s.title}</b><small>{s.author ? s.author + ' · ' : ''}{ready}/{list.length} volumes with PDF{s.enabled ? '' : ' · Hidden'}</small></span>
                  </span>
                </header>
                {isOpen && (
                  <div className="mgBody">
                    <div className="bcaRow" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <label className="secondary" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', padding: '8px 12px', border: '1px solid var(--line,#ccc)', borderRadius: 6, margin: 0 }}><Files size={15} />Upload many PDFs
                        <input hidden multiple type="file" accept="application/pdf,.pdf" onChange={e => { uploadMany(s, Array.from(e.target.files || [])); e.target.value = ''; }} /></label>
                      <button className="secondary" disabled={!!busy} onClick={() => guard('Adding…', () => addVolumeRows(s.id, (list.at(-1)?.vol_no || 0) + 1, 1))}><Plus size={15} />Add volume</button>
                      <button className="secondary" disabled={!!busy} onClick={() => { const t = prompt('Manga name', s.title); if (t && cleanTitle(t)) patchSeries(s, { title: cleanTitle(t) }); }}>Rename</button>
                      <button className="secondary" disabled={!!busy} onClick={() => patchSeries(s, { enabled: !s.enabled })}>{s.enabled ? <><EyeOff size={15} />Hide</> : <><Eye size={15} />Show</>}</button>
                      <button className="icon danger" disabled={!!busy} onClick={() => removeSeries(s)} aria-label="Delete manga"><Trash2 size={15} /></button>
                    </div>
                    <div className="mgVols">
                      {list.map(v => <VolCard key={v.id} v={v} s={s} busy={!!busy} onUpload={f => uploadOne(s, v, f)} onOpen={save => openPdf(v, s, save)} onPatch={p => patchVol(v, p)} onDelete={() => removeVol(v)} />)}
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

function VolCard({ v, s, busy, onUpload, onOpen, onPatch, onDelete }: { v: Vol; s: Series; busy: boolean; onUpload: (f: File | null) => void; onOpen: (save: boolean) => void; onPatch: (p: Partial<Vol>) => void; onDelete: () => void }) {
  const price = useRef<HTMLInputElement>(null);
  const has = !!v.pdf_path;
  return (
    <div className={'mgVol' + (has ? '' : ' empty')}>
      {v.cover_url ? <img src={v.cover_url} alt={`${s.title} vol ${v.vol_no}`} loading="lazy" /> : <div className="mgPlaceholder">No PDF yet</div>}
      <b>Vol {v.vol_no}</b>
      {has && <small>{v.pages} pages · {v.enabled ? 'On' : 'Hidden'}</small>}
      {has && <input ref={price} type="number" min={0} step={500} defaultValue={v.price} key={v.price} aria-label="Price (riel)" onBlur={e => { const n = Math.max(0, Math.round(Number(e.target.value) || 0)); if (n !== v.price) onPatch({ price: n }); }} title={`Price in riel (automatic: ${riel(volumePrice(v.pages))})`} />}
      <div className="mgRow">
        <label className="secondary" style={{ display: 'inline-flex', gap: 4, alignItems: 'center', cursor: busy ? 'default' : 'pointer', padding: '5px 8px', fontSize: 12, border: '1px solid var(--line,#ccc)', borderRadius: 6, margin: 0 }}><FileUp size={13} />{has ? 'Replace' : 'Upload PDF'}
          <input hidden type="file" accept="application/pdf,.pdf" disabled={busy} onChange={e => { onUpload(e.target.files?.[0] || null); e.target.value = ''; }} /></label>
        {has && <button className="secondary" onClick={() => onOpen(false)} aria-label="Open PDF"><ExternalLink size={13} />Open</button>}
        {has && <button className="secondary" onClick={() => onOpen(true)} aria-label="Download PDF"><Download size={13} /></button>}
        {has && <button className="secondary" onClick={() => onPatch({ enabled: !v.enabled })} aria-label={v.enabled ? 'Hide' : 'Show'}>{v.enabled ? <EyeOff size={13} /> : <Eye size={13} />}</button>}
        <button className="icon danger" onClick={onDelete} aria-label="Delete volume"><Trash2 size={13} /></button>
      </div>
    </div>
  );
}

export default AdminManga;
