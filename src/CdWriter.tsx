import React, { useEffect, useState } from 'react';
import { tr } from './lang';
import { AlbumArt } from './albumArt';
import type { Frame } from './albumArt';
import './cdWriter.css';

export type WriterDisc = { key: string; label: string; image?: string; discPrint?: boolean; frame?: Frame; discImage?: string; discFrame?: Frame; show?: 'case' | 'disc' | 'both' };

/** Which option was bought, from the saved value or the "(Case only)" style label. */
export const cdShow = (option: unknown, label = ''): 'case' | 'disc' | 'both' =>
  option === 'case' || option === 'disc' || option === 'both' ? option
    : /case only/i.test(label) ? 'case' : /case \+ cd|both/i.test(label) ? 'both' : 'disc';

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
    <figure className={'cdw ' + (d.show || 'disc') + (still ? ' still' : '')}>
      {/* key restarts every animation for the next disc */}
      <div className="cdwStage" key={n} aria-hidden="true">
        <div className="cdwDeck">
          <span className="cdwPower" /><span className="cdwLed" />
          <span className="cdwKeys"><i /><i /><i /><i /></span>
          <span className="cdwSlot" />
        </div>
        <div className="cdwBay">
          <div className="cdwTray" onAnimationEnd={e => { if (e.target === e.currentTarget) setN(v => v + 1); }}>
            <div className="cdwFlat">
              <span className="cdwBlank"><i /></span>
              <span className="cdwDone"><AlbumArt show={d.show === 'case' ? 'case' : 'disc'} image={d.image} discPrint={d.discPrint} frame={d.frame} discImage={d.discImage} discFrame={d.discFrame} /></span>
            </div>
          </div>
        </div>
      </div>
      <figcaption>
        <b>{d.label}</b>
        {discs.length > 1 && <span>{tr(`Disc ${i + 1} of ${discs.length}`, `ឌីស ${i + 1} ក្នុង ${discs.length}`)}</span>}
      </figcaption>
    </figure>
  );
}
