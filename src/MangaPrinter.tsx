import React, { useState } from 'react';
import { tr } from './lang';
import { CdWriter, cdShow } from './CdWriter';
import type { Frame } from './albumArt';
import './mangaPrinter.css';

type Book = { key: string; label: string; cover?: string };

/** Blank paper goes into the printer, three printed pages come out, the cover lands on top. One loop per copy. */
function MangaPrinter({ books }: { books: Book[] }) {
  const [n, setN] = useState(0);
  if (!books.length) return null;
  const i = n % books.length, b = books[i];
  return (
    <figure className="mgp">
      <div className="mgpStage" key={n} aria-hidden="true">
        <div className="mgpBay in"><span className="mgpBlank" /></div>
        <div className="mgpBox"><span /></div>
        <div className="mgpBay out">
          {[0, 1, 2].map(k => <span key={k} className={'mgpPage p' + k}><i /><i /><i /></span>)}
          <span className="mgpCover" onAnimationEnd={() => setN(v => v + 1)}>
            {b.cover ? <img src={b.cover} alt="" /> : <b>{b.label}</b>}
          </span>
        </div>
      </div>
      <figcaption><b>{b.label}</b>{books.length > 1 && <span>{tr(`Book ${i + 1} of ${books.length}`, `សៀវភៅ ${i + 1} ក្នុង ${books.length}`)}</span>}</figcaption>
    </figure>
  );
}

const stepOf = (s: string) => {
  const n = String(s || '').toLowerCase();
  if (/cancel|reject|fail|pending|unpaid/.test(n)) return -1;
  if (/complet|^delivered$/.test(n)) return 4;
  if (/out for|deliver|driver/.test(n)) return 3;
  if (n === 'printed') return 2;
  if (n === 'processing') return 1;
  return 0;
};
const madeItems = (o: any, type: 'manga' | 'cd') => (o.order_items || []).filter((x: any) => x.item_type === type);

/** The printer / CD writer for one order (null once it has left, so the delivery animation takes over). */
export function makingScene(o: any) {
  const at = stepOf(o.status);
  if (at < 0 || at > 2) return null;
  const list = (type: 'manga' | 'cd') => madeItems(o, type).flatMap((x: any) => Array.from({ length: Number(x.quantity) || 1 }, (_, k) => ({ key: x.id + k, label: x.product_name as string, image: x.product_image as string | undefined, details: x.item_details || {}, option: x.selected_options?.cd_option || x.item_details?.cd_option })));
  const books = list('manga'), cds = list('cd');
  if (!books.length && !cds.length) return null;
  return <>
    <MangaPrinter books={books.map((m: any) => ({ key: m.key, label: m.label, cover: m.image }))} />
    <CdWriter discs={cds.map((c: any) => ({ key: c.key, label: c.label, image: c.image, discPrint: true, show: cdShow(c.option, c.label),
      frame: c.details.cover_frame as Frame | undefined, discImage: c.details.disc_image_url || undefined, discFrame: c.details.disc_frame as Frame | undefined }))} />
  </>;
}

/** Paid → Making it → Complete → Delivering → Complete, for orders that hold manga or CDs only. */
export function makeSteps(o: any) {
  const items = o.order_items || [];
  const at = stepOf(o.status);
  if (at < 0 || !items.length || !items.every((x: any) => x.item_type === 'manga' || x.item_type === 'cd')) return null;
  const labels = [tr('Paid', 'បានបង់'), tr('We’re making it', 'យើងកំពុងធ្វើ'), tr('Printing complete', 'ធ្វើរួច'), tr('Delivering', 'កំពុងដឹក'), tr('Complete', 'រួចរាល់')];
  return (
    <ol className="mgpSteps">
      {labels.map((l, i) => <li key={i} className={i < at || at === 4 ? 'past' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>{l}</li>)}
    </ol>
  );
}
