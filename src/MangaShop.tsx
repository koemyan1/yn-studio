import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { supabase } from './supabase';
import { tr } from './lang';
import './manga.css';

/* Services -> Manga copy (customer side). Customers see ONLY the cover, the number of pages and the price.
   They read the `manga_catalog` view (supabase-manga.sql): every volume the admin adds is listed; one without a picture shows a plain box, one without pages shows no price yet.
   `onPick` is where the order / payment step plugs in (it gets the chosen volume). */

export type MangaVol = { volume_id: string; series_id: string; title: string; author: string; vol_no: number; cover_url: string; pages: number; price: number };

const riel = (n: number) => Math.round(Number(n) || 0).toLocaleString('en-US') + ' ៛';

export function MangaShop({ onPick }: { onPick?: (v: MangaVol) => void }) {
  const [rows, setRows] = useState<MangaVol[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const r = await supabase.from('manga_catalog').select('*').order('sort_order').order('title').order('vol_no');
      if (!alive) return;
      if (r.error) setErr(r.error.message);
      else setRows(((r.data || []) as any[]).map(x => ({
        ...x, volume_id: x.volume_id || `series-${x.series_id}`, vol_no: Number(x.vol_no) || 0,
        cover_url: x.cover_url || '', pages: Number(x.pages) || 0, price: Number(x.price) || 0,
      })) as MangaVol[]);
      setLoading(false);
    };
    load();
    return () => { alive = false; };
  }, []);

  const groups = useMemo(() => {
    const m = new Map<string, MangaVol[]>();
    rows.forEach(r => m.set(r.series_id, [...(m.get(r.series_id) || []), r]));
    return [...m.values()];
  }, [rows]);
  const shown = groups.filter(g => g[0].title.toLowerCase().includes(q.trim().toLowerCase()));
  const current = openId ? groups.find(g => g[0].series_id === openId) : null;

  if (loading) return <p className="muted">Loading…</p>;
  if (err) return <p className="notice">{err}</p>;

  if (current) {
    return (
      <section>
        <button className="secondary mgBack" onClick={() => setOpenId(null)}><ArrowLeft size={16} />All manga</button>
        <h2 style={{ margin: '0 0 12px' }}>{current[0].title}</h2>
        <div className="mgShopGrid">
          {current.map((v, i) => (
            <button key={v.volume_id} className="mgCard" style={{ ['--i' as any]: Math.min(i, 14), cursor: onPick && v.vol_no > 0 && v.price > 0 ? 'pointer' : 'default' }} onClick={() => onPick?.(v)} disabled={!onPick || !(v.vol_no > 0 && v.price > 0)}>
              {v.cover_url ? <img className="mgCover" src={v.cover_url} alt={`${v.title} vol ${v.vol_no}`} loading="lazy" draggable={false} /> : <div className="mgCover mgPlaceholder">{tr('No picture yet', 'មិនទាន់មានរូប')}</div>}
              {v.vol_no > 0 ? <b>Vol {v.vol_no}</b> : <b>{v.title}</b>}
              {v.pages > 0 ? <><small>{v.pages} {tr('pages', 'ទំព័រ')}</small><span className="mgPrice">{riel(v.price)}</span></> : <small>{tr('Details coming soon', 'ព័ត៌មានលម្អិតនឹងមកដល់ឆាប់ៗ')}</small>}
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '0 0 14px' }}><Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search manga" aria-label="Search manga" /></label>
      <div className="mgShopGrid">
        {shown.map((g, i) => (
          <button key={g[0].series_id} className="mgCard" style={{ ['--i' as any]: Math.min(i, 14) }} onClick={() => setOpenId(g[0].series_id)}>
            {(() => { const c = g.find(x => x.cover_url)?.cover_url; return c ? <img className="mgCover" src={c} alt={g[0].title} loading="lazy" draggable={false} /> : <div className="mgCover mgPlaceholder">{tr('No picture yet', 'មិនទាន់មានរូប')}</div>; })()}
            <b>{g[0].title}</b>
            <small>{g[0].vol_no > 0 ? `${g.length} volume${g.length === 1 ? '' : 's'}` : tr('Volumes coming soon', 'ភាគនឹងមកដល់ឆាប់ៗ')}</small>
          </button>
        ))}
      </div>
      {!shown.length && <p className="muted">{rows.length ? 'No manga found.' : 'No manga yet.'}</p>}
    </section>
  );
}

export default MangaShop;
