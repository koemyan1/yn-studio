import React, { useEffect, useState } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { supabase } from './supabase';
import { tr, useLang } from './lang';
import { MangaShop } from './MangaShop';
import type { MangaVol } from './MangaShop';
import { addUnifiedCatalogItem } from './unifiedCart';
import './manga.css';

type Chrome = { Top: React.ComponentType<{ title?: string; back?: boolean; cart?: boolean }>; Nav: React.ComponentType };
const money = (n: number) => `$${Number(n || 0).toFixed(2)}`;

/** Manga catalogue now writes directly to the marketplace cart. Legacy manga_orders remain readable below. */
export default function MangaPage({ Top, Nav }: Chrome) {
  useLang();
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [orders, setOrders] = useState<any[]>([]);

  async function loadAccount() {
    const { data } = await supabase.auth.getUser();
    const uid = data.user?.id;
    if (!uid) { setOrders([]); return; }
    const o = await supabase.from('manga_orders').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(12);
    setOrders(o.data || []);
  }
  useEffect(() => { loadAccount(); }, []);

  async function add(volume: MangaVol, source?: HTMLElement | null) {
    if (adding) return;
    setAdding(volume.volume_id);
    setErr('');
    try {
      await addUnifiedCatalogItem({
        kind: 'manga', refId: volume.volume_id, price: 3,
        snapshot: {
          title: volume.title, author: volume.author, vol_no: volume.vol_no,
          series_id: volume.series_id, cover_url: volume.cover_url,
          pages: volume.pages, name: `${volume.title} · Vol ${volume.vol_no}`,
          image: volume.cover_url, currency: 'USD',
        },
        source,
      });
    } catch (e: any) {
      setErr(e?.message || tr('Could not add this volume. Please try again.', 'មិនអាចបន្ថែមភាគនេះបានទេ។ សូមព្យាយាមម្ដងទៀត។'));
    } finally { setAdding(null); }
  }

  return <>
    <main className="shop mangaPage">
      <Top title={tr('Manga collection', 'បណ្ណាល័យមង្ហា')} back cart />
      <section className="mgHero">
        <div className="mgHeroGlow" />
        <h1>{tr('Your next story starts here.', 'រឿងបន្ទាប់របស់អ្នកចាប់ផ្តើមនៅទីនេះ។')}</h1>
        <p>{tr('Explore your favourites, collect the volumes you love, and add them to your YN Studio shopping cart.', 'ស្វែងរករឿងដែលអ្នកចូលចិត្ត ប្រមូលភាគដែលអ្នកចង់បាន ហើយបន្ថែមទៅកន្ត្រក YN Studio។')}</p>
        <div className="mgHeroMeta"><span>$3.00 <small>/ {tr('volume', 'ភាគ')}</small></span><a className="mgCartButton" href="/cart"><ShoppingBag size={18}/>{tr('View shopping cart', 'មើលកន្ត្រកទិញទំនិញ')}</a></div>
      </section>
      {err && <p className="notice">{err}</p>}
      <MangaShop onPick={add} addingId={adding} />
      <section className="mgOrders">
        <div className="mgSectionHead"><div><span>ORDER HISTORY</span><h2>{tr('Previous manga orders', 'ការបញ្ជាទិញ Manga មុនៗ')}</h2></div><small>{orders.length} {tr('legacy records', 'កំណត់ត្រាចាស់')}</small></div>
        {orders.map(o => <article className="mgOrderRow" key={o.id}><div><b>{o.order_number}</b><small>{new Date(o.created_at).toLocaleString()}</small><small>{o.quantity} {tr('volume(s)', 'ភាគ')} · {Number(o.total_khr || 0).toLocaleString('en-US')} ៛</small></div><span className="mgPaid"><Check size={14}/>{o.payment_status || tr('Paid', 'បានទូទាត់')}</span></article>)}
        {!orders.length && <p className="muted">{tr('New Manga purchases will appear in your normal Orders page.', 'ការទិញ Manga ថ្មីនឹងបង្ហាញនៅទំព័រការបញ្ជាទិញធម្មតា។')}</p>}
      </section>
    </main>
    <Nav />
  </>;
}
