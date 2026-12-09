import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { supabase } from './supabase';
import { tr, useLang } from './lang';
import { MangaShop } from './MangaShop';
import type { MangaVol } from './MangaShop';
import './manga.css';

/* Customer page: /services/manga. Customers see only cover, pages and price. A request goes to Admin -> Requests (service_requests). */

type Chrome = { Top: React.ComponentType<{ title?: string; back?: boolean }>; Nav: React.ComponentType };
const riel = (n: number) => Math.round(Number(n) || 0).toLocaleString('en-US') + ' ៛';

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
      const r = await supabase.from('service_requests').insert({
        user_id: u, service: 'manga', service_label: 'Manga copy',
        details: `${pick.title} vol ${pick.vol_no} · ${pick.pages} pages · ${riel(pick.price)}`,
        contact: contact.trim() || null,
      });
      if (r.error) throw r.error;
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
              <div className="svcDone"><h3><Check size={20} /> {tr('Request sent', 'បានផ្ញើសំណើ')}</h3><button type="button" onClick={close}>{tr('Done', 'រួចរាល់')}</button></div>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <img className="mgCover" style={{ width: 90 }} src={pick.cover_url} alt={`${pick.title} vol ${pick.vol_no}`} />
                  <div><b>{pick.title}</b><div>Vol {pick.vol_no}</div><small>{pick.pages} {tr('pages', 'ទំព័រ')}</small><div className="mgPrice">{riel(pick.price)}</div></div>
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
