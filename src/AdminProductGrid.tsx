import { HoldButton } from './motion/motion';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import './adminProducts.css';

export function AdminProductGrid({ items, base, snack, money, toggle, remove }: { items: any[]; base: string; snack: boolean; money: (n: any) => any; toggle: (x: any) => void; remove: (x: any, held?: boolean) => void }) {
  const [q, setQ] = useState(''), [tab, setTab] = useState<'all' | 'live' | 'hidden'>('all');
  const live = items.filter(x => x.status === 'published').length;
  const shown = items.filter(x => (tab === 'all' || (x.status === 'published') === (tab === 'live')) && String(x.name || '').toLowerCase().includes(q.trim().toLowerCase()));
  return <div className="apg">
    <div className="apgBar">
      <input type="search" placeholder="Search products" value={q} onChange={e => setQ(e.target.value)} />
      <Link className="button" to={base + '/new'}><Plus />{snack ? 'Add snack' : 'Add product'}</Link></div>
    <div className="apgTabs">{([['all', `All ${items.length}`], ['live', `Published ${live}`], ['hidden', `Hidden ${items.length - live}`]] as const).map(([k, label]) =>
      <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}</div>
    <div className="apgGrid">{shown.map(x => <article key={x.id}>
      <div className="apgPic">{x.main_image_url && <img src={x.main_image_url} alt="" loading="lazy" />}<span className={x.status === 'published' ? 'apgChip live' : 'apgChip'}>{x.status === 'published' ? 'Published' : 'Hidden'}</span></div>
      <b className="apgName">{x.name}</b><strong>{money(x.price)}</strong>
      <div className="apgActions">
        <Link to={base + '/' + x.id + '/edit'}><Pencil />Edit</Link>
        <button type="button" onClick={() => toggle(x)} aria-label={x.status === 'published' ? 'Unpublish' : 'Publish'}>{x.status === 'published' ? <EyeOff /> : <Eye />}</button>
        <HoldButton label={x.name} onConfirm={() => remove(x, true)} /></div>
    </article>)}</div>
    {!shown.length && <p className="muted">{items.length ? 'No products match.' : snack ? 'No snacks yet.' : 'No products yet.'}</p>}
  </div>;
}
