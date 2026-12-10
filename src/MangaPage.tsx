import React, { useEffect, useMemo, useState } from 'react';
import { Check, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { supabase } from './supabase';
import { tr, useLang } from './lang';
import { MangaShop } from './MangaShop';
import MangaStack from './MangaStack';
import type { StackCover } from './MangaStack';
import type { MangaVol } from './MangaShop';
import './manga.css';

type Chrome = { Top: React.ComponentType<{ title?: string; back?: boolean }>; Nav: React.ComponentType };
type CartLine = { volume: MangaVol; qty: number };
const money = (n: number) => `${Number(n || 0).toLocaleString('en-US')} ៛`;

export default function MangaPage({ Top, Nav }: Chrome) {
  useLang();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<any>(null);
  const [doneCovers, setDoneCovers] = useState<StackCover[]>([]);
  const [doneQty, setDoneQty] = useState(0);
  const [orders, setOrders] = useState<any[]>([]);
  const [wallet, setWallet] = useState<number | null>(null);

  async function loadAccount() {
    const { data } = await supabase.auth.getUser();
    const uid = data.user?.id;
    if (!uid) { setWallet(null); setOrders([]); return; }
    const [w, o] = await Promise.all([
      supabase.from('wallets').select('balance_khr').eq('user_id', uid).order('balance_khr', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('manga_orders').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(12),
    ]);
    setWallet(w.error ? null : Number(w.data?.balance_khr || 0));
    setOrders(o.data || []);
  }
  useEffect(() => { loadAccount(); }, []);

  const quantity = cart.reduce((n, x) => n + x.qty, 0);
  const total = quantity * 12000;
  const add = (v: MangaVol) => {
    setCart(old => {
      const found = old.find(x => x.volume.volume_id === v.volume_id);
      return found ? old.map(x => x.volume.volume_id === v.volume_id ? { ...x, qty: x.qty + 1 } : x) : [...old, { volume: v, qty: 1 }];
    });
    setErr('');
  };
  const change = (id: string, delta: number) => setCart(old => old.map(x => x.volume.volume_id === id ? { ...x, qty: x.qty + delta } : x).filter(x => x.qty > 0));
  const volumeIds = useMemo(() => cart.flatMap(x => Array.from({ length: x.qty }, () => x.volume.volume_id)), [cart]);

  async function checkout() {
    if (!cart.length || busy) return;
    setBusy(true); setErr('');
    try {
      const { data: user } = await supabase.auth.getUser();
      if (!user.user) throw new Error(tr('Please sign in again.', 'សូមចូលគណនីម្ដងទៀត។'));
      const r = await supabase.rpc('manga_checkout_with_wallet', { p_volume_ids: volumeIds });
      if (r.error) throw r.error;
      // Keep the ordered covers (first ordered = top of the pile) for the payment-complete animation before the cart is emptied.
      const seen = new Set<string>();
      setDoneCovers(cart.filter(x => !seen.has(x.volume.volume_id) && seen.add(x.volume.volume_id)).map(x => ({ url: x.volume.cover_url || '', title: `${x.volume.title} · Vol ${x.volume.vol_no}` })));
      setDoneQty(quantity);
      setDone(r.data); setCart([]); setCartOpen(false); await loadAccount();
    } catch (e: any) {
      const msg = e?.message || '';
      setErr(/manga_checkout_with_wallet|schema cache/i.test(msg)
        ? tr('Manga checkout needs the database update. Please run supabase-manga-cart-wallet.sql in Supabase first.', 'ការទូទាត់ Manga ត្រូវការធ្វើបច្ចុប្បន្នភាព Database។')
        : msg);
    } finally { setBusy(false); }
  }

  return <>
    <main className="shop mangaPage">
      <Top title={tr('Manga collection', 'បណ្ណាល័យមង្ហា')} back />
      <section className="mgHero">
        <div className="mgHeroGlow" />
        <div className="mgHeroEyebrow">YN STUDIO · MANGA STORE</div>
        <h1>{tr('Your next story starts here.', 'រឿងបន្ទាប់របស់អ្នកចាប់ផ្តើមនៅទីនេះ។')}</h1>
        <p>{tr('Explore your favourites, collect the volumes you love, and check out in one go.', 'ស្វែងរករឿងដែលអ្នកចូលចិត្ត ប្រមូលភាគដែលអ្នកចង់បាន ហើយទូទាត់ក្នុងពេលតែមួយ។')}</p>
        <div className="mgHeroMeta"><span>12,000 ៛ <small>/ {tr('volume', 'ភាគ')}</small></span><button type="button" className="mgCartButton" onClick={() => setCartOpen(true)}><ShoppingBag size={18}/>{tr('Cart', 'កន្ត្រក')}<b>{quantity}</b></button></div>
      </section>
      <MangaShop onPick={add} />
      <section className="mgOrders">
        <div className="mgSectionHead"><div><span>YOUR COLLECTION</span><h2>{tr('Manga orders', 'ការបញ្ជាទិញ Manga')}</h2></div><small>{orders.length} {tr('recent', 'ថ្មីៗ')}</small></div>
        {orders.map(o => <article className="mgOrderRow" key={o.id}><div><b>{o.order_number}</b><small>{new Date(o.created_at).toLocaleString()}</small><small>{o.quantity} {tr('volume(s)', 'ភាគ')} · {money(o.total_khr)}</small></div><span className="mgPaid"><Check size={14}/>{tr('Paid', 'បានទូទាត់')}</span></article>)}
        {!orders.length && <p className="muted">{tr('Your paid manga orders will appear here.', 'ការបញ្ជាទិញ Manga ដែលបានទូទាត់នឹងបង្ហាញនៅទីនេះ។')}</p>}
      </section>
    </main>
    {cartOpen && <div className="mgCartShade" onClick={() => setCartOpen(false)}><section className="mgCartPanel" role="dialog" aria-modal="true" aria-label={tr('Manga cart', 'កន្ត្រក Manga')} onClick={e => e.stopPropagation()}>
      <header><div><span>YOUR BAG</span><h2>{tr('Manga cart', 'កន្ត្រក Manga')}</h2></div><button className="icon" onClick={() => setCartOpen(false)} aria-label={tr('Close', 'បិទ')}><X/></button></header>
      {!cart.length ? <div className="mgCartEmpty"><ShoppingBag/><b>{tr('Your cart is empty', 'កន្ត្រករបស់អ្នកទទេ')}</b><small>{tr('Add a volume to start your collection.', 'បន្ថែមភាគដើម្បីចាប់ផ្តើមប្រមូលរឿង។')}</small></div> : <>
        <div className="mgCartLines">{cart.map(x => <article className="mgCartLine" key={x.volume.volume_id}><img src={x.volume.cover_url || ''} alt=""/><div className="grow"><b>{x.volume.title}</b><small>Vol {x.volume.vol_no} · {money(12000)}</small><div className="mgQty"><button onClick={() => change(x.volume.volume_id, -1)} aria-label="Remove one"><Minus/></button><b>{x.qty}</b><button onClick={() => change(x.volume.volume_id, 1)} aria-label="Add one"><Plus/></button><button className="mgRemove" onClick={() => setCart(old => old.filter(y => y.volume.volume_id !== x.volume.volume_id))} aria-label="Remove item"><Trash2/></button></div></div><strong>{money(x.qty * 12000)}</strong></article>)}</div>
        <div className="mgCartTotal"><span>{tr('Total', 'សរុប')}</span><b>{money(total)}</b></div>
        <div className="mgWalletLine"><span>{tr('Riel wallet balance', 'សមតុល្យកាបូបរៀល')}</span><b>{wallet === null ? '—' : money(wallet)}</b></div>
        {wallet !== null && wallet < total && <a className="mgTopupLink" href="/wallet">{tr('Top up your Riel wallet', 'បញ្ចូលប្រាក់ទៅកាបូបរៀល')}</a>}
        {err && <p className="notice">{err}</p>}
        <button className="mgCheckout" disabled={busy || wallet === null || wallet < total} onClick={checkout}>{busy ? tr('Processing…', 'កំពុងដំណើរការ…') : tr('Pay with Riel wallet', 'ទូទាត់តាមកាបូបរៀល')} · {money(total)}</button>
        <small className="mgSecureNote">{tr('Payment is deducted securely from your Riel wallet.', 'ការទូទាត់ត្រូវបានដកដោយសុវត្ថិភាពពីកាបូបរៀលរបស់អ្នក។')}</small>
      </>}
    </section></div>}
    {done && <div className="mgCartShade" onClick={() => setDone(null)}><section className="mgPaidModal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}><MangaStack covers={doneCovers} qty={doneQty} /><span>PAYMENT COMPLETE</span><h2>{tr('Your manga is ordered!', 'ការកុម្ម៉ង់ Manga របស់អ្នកបានជោគជ័យ!')}</h2><b>{done.order_number}</b><strong>{money(done.total_khr)}</strong><small>{tr('Paid from your Riel wallet. You can follow this order in Manga orders.', 'បានទូទាត់ពីកាបូបរៀល។ អ្នកអាចមើលការបញ្ជាទិញនៅផ្នែក Manga orders។')}</small><button className="mgCheckout" onClick={() => setDone(null)}>{tr('Done', 'រួចរាល់')}</button></section></div>}
    <Nav />
  </>;
}
