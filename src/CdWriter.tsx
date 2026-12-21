import React, { useEffect, useState } from 'react';
import { tr } from './lang';
import { AlbumArt } from './albumArt';
import type { Frame } from './albumArt';
import './cdWriter.css';

export type WriterDisc = { key: string; label: string; image?: string; discPrint?: boolean; frame?: Frame; discImage?: string; discFrame?: Frame };

/** A blank disc slides into the writer, the customer's disc comes out. One loop per ordered disc, in order. */
export function CdWriter({ discs }: { discs: WriterDisc[] }) {
  const [n, setN] = useState(0);
  const [still, setStill] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    const f = () => setStill(m.matches);
    m.addEventListener?.('change', f);
    return () => m.removeEventListener?.('change', f);
  }, []);
  if (!discs.length) return null;
  const i = n % discs.length;
  const d = discs[i];
  return (
    <figure className={'cdw' + (still ? ' still' : '')}>
      {/* key restarts every animation for the next disc */}
      <div className="cdwStage" key={n} aria-hidden="true">
        <div className="cdwBay in"><span className="cdwBlank"><i /></span></div>
        <div className="cdwDrive"><span className="cdwLed" /><span className="cdwSlot" /><span className="cdwBar"><i onAnimationEnd={e => e.stopPropagation()} /></span></div>
        <div className="cdwBay out">
          <span className="cdwDone" onAnimationEnd={e => { if (e.animationName === 'cdwOut') setN(v => v + 1); }}>
            <AlbumArt show="disc" image={d.image} discPrint={d.discPrint} frame={d.frame} discImage={d.discImage} discFrame={d.discFrame} />
          </span>
        </div>
      </div>
      <figcaption>
        <b>{d.label}</b>
        {discs.length > 1 && <span>{tr(`Disc ${i + 1} of ${discs.length}`, `ឌីស ${i + 1} ក្នុង ${discs.length}`)}</span>}
      </figcaption>
    </figure>
  );
}
