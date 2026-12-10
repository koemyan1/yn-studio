import React from 'react';
import { Check } from 'lucide-react';
import './mangaStack.css';

/* Payment-complete animation for the Manga page: blank manga pages drop onto each other and pile up,
   then the cover(s) the customer ordered land on top (the first ordered volume ends on the very top).
   All motion lives in mangaStack.css (it is switched off by prefers-reduced-motion, showing the finished pile). */

export type StackCover = { url: string; title: string };

const css = (o: Record<string, string | number>) => o as React.CSSProperties;
const SHEETS = 7;
const DX = [-5, 4, -3, 6, -6, 3, -2];
const ROT = [-4, 3, -2, 5, -5, 2, -1];
const PAPER_STEP = 0.14;           // seconds between pages
const COVER_START = 0.15 + SHEETS * PAPER_STEP + 0.25;
const COVER_STEP = 0.38;

export default function MangaStack({ covers, qty }: { covers: StackCover[]; qty: number }) {
  // At most 3 covers are piled; index 0 (the first ordered) must be the top-most element, so it is drawn last.
  const shown = covers.slice(0, 3);
  const order = [...shown].reverse();
  const lastDelay = COVER_START + (order.length - 1) * COVER_STEP;
  return (
    <div className="mgs" aria-hidden="true" style={css({ '--sheets': SHEETS, '--end': `${lastDelay}s` })}>
      <span className="mgsShadow" />
      <div className="mgsPile">
        {Array.from({ length: SHEETS }, (_, i) => (
          <i key={'p' + i} className="mgsSheet" style={css({
            '--n': i, '--dx': DX[i] + 'px', '--rot': ROT[i] + 'deg', '--d': `${0.15 + i * PAPER_STEP}s`,
          })} />
        ))}
        {order.map((c, i) => {
          const top = i === order.length - 1;
          return (
            <div key={'c' + i} className={'mgsCover' + (top ? ' top' : '')} style={css({
              '--k': i + 1, '--dx': (top ? 0 : i % 2 ? 5 : -5) + 'px', '--rot': (top ? 0 : i % 2 ? 4 : -4) + 'deg',
              '--d': `${COVER_START + i * COVER_STEP}s`,
            })}>
              {c.url ? <img src={c.url} alt="" draggable={false} /> : <span className="mgsNoCover">{c.title}</span>}
            </div>
          );
        })}
      </div>
      {qty > 1 && <b className="mgsQty">×{qty}</b>}
      <span className="mgsTick"><Check strokeWidth={3} /></span>
    </div>
  );
}
