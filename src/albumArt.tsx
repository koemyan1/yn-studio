import React, { useEffect, useRef, useState } from 'react';
import { Disc, Minus, Plus } from 'lucide-react';
import { tr } from './lang';

/* ---------------------------------------------------------------------------------------------
   The album picture: a sleeve in front, the disc half pulled out behind it (like a record in a shop).
   Shared by the customer CD page (Cd.tsx) and Admin -> CDs (AdminCd.tsx), so both show exactly the same album.
   A "Frame" says where a picture sits inside its square: x / y = how far it was dragged (a fraction of the box),
   z = zoom (1 = the picture just fills the box). Styles: cd.css (.cdAlbum, .cdFrame ...).
   --------------------------------------------------------------------------------------------- */

export type Frame = { x: number; y: number; z: number };
export const FRAME0: Frame = { x: 0, y: 0, z: 1 };
export const frameCss = (f?: Frame | null): React.CSSProperties | undefined => f ? { transform: `translate(${f.x * 100}%, ${f.y * 100}%) scale(${f.z})` } : undefined;
export const isMoved = (f: Frame) => f.x !== 0 || f.y !== 0 || f.z !== 1;
export const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The picture may never be dragged so far that an empty edge shows inside the frame. `a` = picture width / height. */
export function clampFrame(f: Frame, a: number): Frame {
  const cw = a >= 1 ? a : 1, ch = a >= 1 ? 1 : 1 / a;
  const mx = Math.max(0, (cw * f.z - 1) / 2), my = Math.max(0, (ch * f.z - 1) / 2);
  return { z: f.z, x: Math.min(mx, Math.max(-mx, f.x)), y: Math.min(my, Math.max(-my, f.y)) };
}

/** A frame read from the database (jsonb) or from an order: anything unusable becomes undefined (= the picture just fills the box). */
export function toFrame(v: any): Frame | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const x = Number(v.x), y = Number(v.y), z = Number(v.z);
  if (![x, y, z].every(Number.isFinite)) return undefined;
  return { x: Math.min(3, Math.max(-3, x)), y: Math.min(3, Math.max(-3, y)), z: Math.min(3, Math.max(1, z)) };
}
/** What goes into the database: null when the picture was not moved. */
export const frameForSave = (f: Frame) => (isMoved(f) ? { x: round3(f.x), y: round3(f.y), z: round3(f.z) } : null);

export function useImageAspect(src?: string) {
  const [a, setA] = useState(1);
  useEffect(() => {
    setA(1);
    if (!src) return;
    let live = true;
    const i = new Image();
    i.onload = () => { if (live && i.naturalWidth && i.naturalHeight) setA(i.naturalWidth / i.naturalHeight); };
    i.src = src;
    return () => { live = false; };
  }, [src]);
  return a;
}

/**
 * A picture placed inside a square box. Without a frame it just covers the box (CSS object-fit: cover).
 * With a frame the picture is drawn at its natural shape (so a wide or tall picture can be dragged to show the part you want),
 * x / y are fractions of the BOX and z the zoom: the very same maths as clampFrame() and cropSquare(), so what you see is what is printed.
 * `aspect` (width / height) can be passed when the caller already knows it; otherwise it is read when the picture loads.
 */
export function FramedImg({ src, frame, aspect }: { src: string; frame?: Frame | null; aspect?: number }) {
  const [own, setOwn] = useState(1);
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const i = e.currentTarget;
    if (aspect === undefined && i.naturalWidth && i.naturalHeight) setOwn(i.naturalWidth / i.naturalHeight);
  };
  if (!frame) return <img src={src} alt="" draggable={false} onLoad={onLoad} />;
  const a = aspect ?? own;
  const cw = a >= 1 ? a : 1, ch = a >= 1 ? 1 : 1 / a;
  const style: React.CSSProperties = {
    left: `${(1 - cw) * 50}%`, top: `${(1 - ch) * 50}%`, right: 'auto', bottom: 'auto', width: `${cw * 100}%`, height: `${ch * 100}%`, maxWidth: 'none', objectFit: 'fill',
    transform: `translate(${(frame.x * 100) / cw}%, ${(frame.y * 100) / ch}%) scale(${frame.z})`,
  };
  return <img src={src} alt="" draggable={false} style={style} onLoad={onLoad} />;
}

export type AlbumPart = 'cover' | 'disc';

/**
 * `image` = the album sleeve picture (also the small disc label when the disc has no picture of its own).
 * `discPrint` = (custom CD) the same picture is printed on the whole disc, framed like the sleeve.
 * `discImage` / `discFrame` = (ready-made CD) the disc has its OWN picture, framed on its own.
 * `onPick` = Admin: the sleeve and the disc become buttons (click one to edit it); `active` is the one being edited.
 */
export function AlbumArt({ image, discPrint, frame, discImage, discFrame, spin, size = 'md', label, active, onPick, show = 'both' }: {
  image?: string; discPrint?: boolean; frame?: Frame; discImage?: string; discFrame?: Frame;
  spin?: boolean; size?: 'sm' | 'md' | 'lg'; label?: string; active?: AlbumPart | null; onPick?: (p: AlbumPart) => void;
  /** 'case' = only the sleeve, 'disc' = only the turning disc, 'both' (default) = the sleeve with the disc behind it */
  show?: 'both' | 'case' | 'disc';
}) {
  const discPic = discImage || (image && discPrint ? image : undefined);
  const discFr = discImage ? discFrame : frame;
  const pick = (p: AlbumPart, what: string) => onPick ? {
    role: 'button' as const, tabIndex: 0, 'aria-label': what, 'aria-pressed': active === p,
    onClick: () => onPick(p),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(p); } },
  } : { 'aria-hidden': true as const };
  return (
    <div className={'cdAlbum ' + size + (spin ? ' spin' : '') + (onPick ? ' edit' : '') + (show === 'case' ? ' onlyCase' : show === 'disc' ? ' onlyDisc' : '')} role={onPick ? 'group' : 'img'} aria-label={label || tr('CD', 'ស៊ីឌី')}>
      <div className={'cdAlbDisc' + (active === 'disc' ? ' on' : '')} {...pick('disc', tr('Edit the disc picture', 'កែរូបភាពលើឌីស'))}>
        <div className={'cdD2' + (discPic ? ' pic' : '')}>
          {discPic && <FramedImg src={discPic} frame={discFr} />}
          {!discPic && image && <span className="cdD2Label"><img src={image} alt="" draggable={false} /></span>}
        </div>
        <i className="cdD2Hole" />
        <b className="cdD2Shine" />
      </div>
      <div className={'cdSleeve' + (active === 'cover' ? ' on' : '')} {...pick('cover', tr('Edit the album cover picture', 'កែរូបភាពគម្របអាល់ប៊ុម'))}>
        {image ? <FramedImg src={image} frame={frame} /> : <span className="cdSleevePlain"><Disc /></span>}
        <b className="cdSleeveGloss" />
      </div>
    </div>
  );
}

/**
 * Drag the picture, zoom it. shape "disc" (default): the circle shows what lands on the disc.
 * shape "square": no circle, the whole square is the album cover.
 */
export function FrameEditor({ src, aspect, frame, onChange, shape = 'disc', title, hint }: {
  src: string; aspect: number; frame: Frame; onChange: (f: Frame) => void; shape?: 'disc' | 'square'; title?: string; hint?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const set = (f: Frame) => onChange(clampFrame(f, aspect));
  return (
    <div className="cdFrame">
      <span className="ssLabel">{title || tr('Drag your picture to place it', 'អូសរូបភាពរបស់អ្នកដើម្បីរៀបចំ')}</span>
      <div ref={box} className={'cdFrameBox' + (shape === 'square' ? ' sq' : '')} tabIndex={0} role="group" aria-label={tr('Move the picture with your finger or the arrow keys', 'រំកិលរូបភាពដោយម្រាមដៃ ឬគ្រាប់ចុចព្រួញ')}
        onPointerDown={e => { drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } }}
        onPointerMove={e => {
          const d = drag.current, el = box.current;
          if (!d || d.id !== e.pointerId || !el) return;
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return;
          set({ ...frame, x: frame.x + (e.clientX - d.x) / r.width, y: frame.y + (e.clientY - d.y) / r.height });
          drag.current = { id: d.id, x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onKeyDown={e => {
          const s = 0.02;
          const d = e.key === 'ArrowLeft' ? [-s, 0] : e.key === 'ArrowRight' ? [s, 0] : e.key === 'ArrowUp' ? [0, -s] : e.key === 'ArrowDown' ? [0, s] : null;
          if (d) { e.preventDefault(); set({ ...frame, x: frame.x + d[0], y: frame.y + d[1] }); }
        }}>
        <FramedImg src={src} frame={frame} aspect={aspect} />
        {shape === 'disc' && <span className="cdFrameGuide" aria-hidden="true" />}
        <span className="cdFrameHint" aria-hidden="true">{tr('Drag', 'អូស')}</span>
      </div>
      <div className="cdFrameBar">
        <button type="button" aria-label={tr('Zoom out', 'បង្រួម')} onClick={() => set({ ...frame, z: Math.max(1, round3(frame.z - 0.1)) })} disabled={frame.z <= 1}><Minus /></button>
        <input type="range" min={1} max={3} step={0.01} value={frame.z} aria-label={tr('Zoom', 'ពង្រីក')} onChange={e => set({ ...frame, z: Number(e.target.value) })} />
        <button type="button" aria-label={tr('Zoom in', 'ពង្រីក')} onClick={() => set({ ...frame, z: Math.min(3, round3(frame.z + 0.1)) })} disabled={frame.z >= 3}><Plus /></button>
        <button type="button" className="ssLinkBtn" onClick={() => onChange(FRAME0)} disabled={!isMoved(frame)}>{tr('Reset', 'កំណត់ឡើងវិញ')}</button>
      </div>
      <small className="ssHint">{hint || tr('The circle is the disc. The album cover shows the same picture.', 'រង្វង់គឺឌីស។ គម្របអាល់ប៊ុមបង្ហាញរូបភាពដូចគ្នា។')}</small>
    </div>
  );
}

/** Only the round disc (no sleeve, no card): same picture rules as the disc in the CD options. */
export function DiscArt({ image, discPrint, frame, discImage, discFrame }: { image?: string; discPrint?: boolean; frame?: Frame; discImage?: string; discFrame?: Frame }) {
  const pic = discImage || (image && discPrint ? image : undefined);
  return (
    <span className="cdwDisc">
      <span className={'cdD2' + (pic ? ' pic' : '')}>
        {pic && <FramedImg src={pic} frame={discImage ? discFrame : frame} />}
        {!pic && image && <span className="cdD2Label"><img src={image} alt="" /></span>}
      </span>
      <i className="cdD2Hole" /><b className="cdD2Shine" />
    </span>
  );
}
