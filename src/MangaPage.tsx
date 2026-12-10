import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { supabase } from './supabase';
import { tr, useLang } from './lang';
import { MangaShop } from './MangaShop';
import type { MangaVol } from './MangaShop';
import './manga.css';

/* Customer page: /services/manga. Customers see the cover, volume and price only. A request goes to Admin -> Requests (service_requests). */

type Chrome = { Top: React.ComponentType<{ title?: string; back?: boolean }>; Nav: React.ComponentType };
const riel = (_n: number) => '12,000 ៛';

export default function MangaPage({ Top, Nav }: Chrome) {
  useLang();
  const [pick, setPick] = useState<MangaVol | null>(null);
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);

  const close = () => { setPick(null); setSent(false); setErr(''); setContact(''); };
  async function send() {
    if (!pick || busy) return;
    setBusy(true); setErr('');
    try {
      const { data } = await supabase.auth.getUser();
      const u = data.user?.id;
      if (!u) throw new Error(tr('Please sign in again.', 'សូមចូលគណនីម្ដងទៀត។'));
      const r = await supabase.rpc('manga_create_request', {
        p_volume_id: pick.volume_id,
        p_contact: contact.trim() || null,
      });
      if (r.error) throw r.error;
      const latest = await supabase.from('manga_catalog').select('title,vol_no,cover_url,price,volume_id,series_id,author,pages').eq('volume_id', pick.volume_id).maybeSingle();
      if (latest.data) setPick({ ...pick, ...latest.data, volume_id: latest.data.volume_id });
      setSent(true);
    } catch (e: any) { setErr(e?.message || tr('Could not send. Please try again.', 'មិនអាចផ្ញើបានទេ។ សូមព្យាយាមម្ដងទៀត។')); }
    setBusy(false);
  }

  return (
    <>
      <main className="shop">
        <Top title={tr('Manga copy', 'ថតចម្លងមង្ហា')} back />
        <MangaShop onPick={v => setPick(v)} />
      </main>
      <Nav />
      {pick && (
        <div className="svcScrim" role="presentation" onClick={close}>
          <div className="svcSheet" role="dialog" aria-modal="true" style={{ ['--svc' as any]: '#e5007d', ['--svc-fg' as any]: '#fff' }} onClick={e => e.stopPropagation()}>
            <button type="button" className="svcClose" onClick={close} aria-label={tr('Close', 'បិទ')}><X /></button>
            {sent ? (
              <div className="mgDone">
                <div className="mgStage" aria-hidden="true">
                  <svg className="mgBurst" viewBox="-100 -100 200 200"><polygon points={Array.from({ length: 24 }, (_, k) => { const a = (k * Math.PI) / 12, r = k % 2 ? 62 : 96; return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`; }).join(' ')} /></svg>
                  {pick.cover_url ? <img className="mgFly" src={pick.cover_url} alt="" /> : null}
                  {Array.from({ length: 18 }, (_, k) => <i key={k} className="mgConf" style={{ ['--a' as any]: (k * 20) + 'deg', ['--c' as any]: ['#e5007d', '#f2b705', '#00a3d9', '#16a34a'][k % 4], ['--d' as any]: (0.55 + (k % 5) * 0.06) + 's' }} />)}
                </div>
                <h3 className="mgSugoi"><Check size={22} /> {tr('Ordered!', 'កុម្ម៉ង់រួចហើយ!')}</h3>
                <p className="muted">{pick.title} · Vol {pick.vol_no}</p>
                <button type="button" onClick={close}>{tr('Done', 'រួចរាល់')}</button>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  {pick.cover_url ? <img className="mgCover" style={{ width: 90 }} src={pick.cover_url} alt={`${pick.title} vol ${pick.vol_no}`} /> : null}
                  <div><b>{pick.title}</b><div>Vol {pick.vol_no}</div><div className="mgPrice">{riel(pick.price)}</div></div>
                </div>
                <label>{tr('Phone / Telegram (optional)', 'លេខទូរស័ព្ទ / តេឡេក្រាម (ស្រេចចិត្ត)')}<input value={contact} maxLength={80} onChange={e => setContact(e.target.value)} /></label>
                {err && <p className="notice">{err}</p>}
                <button type="button" disabled={busy} onClick={send}>{tr('Order this volume', 'កុម្ម៉ង់ភាគនេះ')}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
