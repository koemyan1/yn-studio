import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { uploads } from './upload';
import './motion.css';

const spring = { type: 'spring', stiffness: 420, damping: 28 } as const;
const SPRING = 'cubic-bezier(.3,1.5,.5,1)';

/** 1. Momentum Dial: drag (with a flick) to change a number. The typed field stays usable. */
export function MomentumDial({ value, step, max, onChange }: { value: number; step: number; max: number; onChange: (v: number) => void }) {
  const v = useRef(value), from = useRef(value), run = useRef<{ stop(): void } | null>(null), ticks = useRef<HTMLSpanElement>(null);
  v.current = value;
  const set = (n: number) => { const c = Math.max(0, Math.min(max, Math.round(n / step) * step)); ticks.current!.style.backgroundPositionX = `${-n / step * 10}px`; onChange(Number(c.toFixed(2))); };
  return <motion.div className="mDial" role="slider" tabIndex={0} aria-label="Amount dial" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}
    onPanStart={() => { run.current?.stop(); from.current = v.current || 0; }}
    onPan={(_, i) => set(from.current - i.offset.x / 10 * step)}
    onPanEnd={(_, i) => { const a = Math.max(0, from.current - i.offset.x / 10 * step); run.current = animate(a, a, { type: 'inertia', velocity: -i.velocity.x / 10 * step, power: .25, timeConstant: 220, min: 0, max, onUpdate: set }); }}
    onPointerDown={() => run.current?.stop()}
    onKeyDown={e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); set((v.current || 0) + d * step); } }}><span ref={ticks} /></motion.div>;
}

/** 4. Hold to Delete: fill the button for one second; letting go early rewinds. */
export function HoldButton({ onConfirm, label }: { onConfirm: () => void; label: string }) {
  const [on, setOn] = useState(false), t = useRef(0);
  const stop = () => { clearTimeout(t.current); setOn(false); };
  const start = () => { stop(); setOn(true); t.current = window.setTimeout(() => { setOn(false); navigator.vibrate?.(25); onConfirm(); }, 1000); };
  useEffect(() => () => clearTimeout(t.current), []);
  return <button type="button" className={on ? 'icon danger mHold on' : 'icon danger mHold'} aria-label={`Hold to delete ${label}`} title="Hold to delete"
    onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={e => e.preventDefault()}
    onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start(); } }} onKeyUp={stop} onBlur={stop}><i /><Trash2 /></button>;
}

const useUpload = () => useSyncExternalStore(uploads.sub, uploads.get);
/** 8. Progress Button: fills with the real upload percentage. */
export function ProgressFill({ children }: { children: ReactNode }) {
  const u = useUpload();
  return <span className="mProgress">{u.state === 'busy' && <i style={{ width: u.pct + '%' }} />}<b>{u.state === 'busy' ? `Uploading ${u.pct}%` : children}</b></span>;
}

/** 10. Slot Transition + 9. interruptible springs: floating upload status. */
function StatusSlot() {
  const u = useUpload(), [open, setOpen] = useState(false);
  const text = u.state === 'busy' ? `Uploading ${u.pct}%` : u.state === 'done' ? 'Uploaded ✓' : 'Upload failed';
  return <AnimatePresence>{u.state !== 'idle' && <motion.button type="button" layout className="mSlot" onClick={() => setOpen(!open)} aria-live="polite"
    initial={{ y: -70, x: '-50%', scale: .6 }} animate={{ y: 0, x: '-50%', scale: 1 }} exit={{ y: -70, x: '-50%', opacity: 0 }} transition={spring}>
    <motion.span layout="position" key={u.state} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>{text}</motion.span>
    {open && <motion.small layout>{u.state === 'busy' ? `${u.active} file${u.active > 1 ? 's' : ''} in progress. Keep this page open.` : 'Finished.'}<progress max={100} value={u.pct} /></motion.small>}
  </motion.button>}</AnimatePresence>;
}

const TABS = '.bottom,.chips,.agTabs', ITEMS = '.cartItem,.statusRow,.product,.adminOrderCard,.mangaCard,.cdCard,.notification';
const POPS = '.payModalCard,.modal,[role="dialog"],[role="menu"],[class*="Menu"],[class*="Sheet"],[class*="Popover"]';

export function MotionLayer() {
  const reduce = useReducedMotion(), path = useLocation().pathname, first = useRef(path);
  useEffect(() => {
    if (reduce) return;
    let point = [innerWidth / 2, innerHeight / 2], frame = 0;
    const seen = new WeakMap<Element, [number, number]>(), tabs = new WeakMap<Element, string>();
    const click = (e: MouseEvent) => {
      point = [e.clientX, e.clientY];
      if (!(e.target as Element).closest('button,a,[role="button"]')) return;
      const r = document.createElement('i'); r.className = 'mRipple'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      document.body.appendChild(r); setTimeout(() => r.remove(), 650);
    };
    const watched = new WeakSet<Element>();
    const io = new IntersectionObserver(list => list.filter(e => e.isIntersecting).forEach((e, i) => {
      io.unobserve(e.target);
      e.target.animate([{ opacity: 0, translate: '0 46px', scale: .86, rotate: i % 2 ? '2.5deg' : '-2.5deg' }, { opacity: 1, translate: '0 0', scale: 1, rotate: '0deg' }], { duration: 650, delay: Math.min(i, 8) * 70, easing: SPRING, fill: 'backwards' });
    }), { threshold: .08 });
    const scan = () => {
      frame = 0;
      // 3. Elastic Tabs: the indicator stretches across old and new, then snaps to the new tab.
      document.querySelectorAll<HTMLElement>(TABS).forEach(bar => {
        const a = bar.querySelector<HTMLElement>(':scope > .active, :scope > .on'); if (!a) return;
        const next = `${a.offsetLeft},${a.offsetWidth}`, old = tabs.get(bar); if (old === next) return; tabs.set(bar, next);
        const [l, w] = old ? old.split(',').map(Number) : [a.offsetLeft, a.offsetWidth];
        const put = (x: number, y: number) => { bar.style.setProperty('--ix', x + 'px'); bar.style.setProperty('--iw', y + 'px'); };
        bar.classList.add('mTabs'); put(Math.min(l, a.offsetLeft), Math.max(l + w, a.offsetLeft + a.offsetWidth) - Math.min(l, a.offsetLeft));
        setTimeout(() => { if (tabs.get(bar) === next) put(a.offsetLeft, a.offsetWidth); }, 140);
      });
      // 7. Spring Reflow: items that moved glide from where they were.
      document.querySelectorAll<HTMLElement>(ITEMS + ',.panel,.stat,.agBento>a,.quickGrid>a').forEach(el => {
        if (!watched.has(el)) { watched.add(el); io.observe(el); }
        const p: [number, number] = [el.offsetLeft, el.offsetTop], o = seen.get(el); seen.set(el, p);
        if (o && (o[0] !== p[0] || o[1] !== p[1])) el.animate([{ translate: `${o[0] - p[0]}px ${o[1] - p[1]}px` }, { translate: '0 0' }], { duration: 420, easing: SPRING });
      });
    };
    const mo = new MutationObserver(list => {
      // 5. Transform Origin: menus and dialogs grow out of the thing you tapped.
      for (const m of list) for (const n of m.addedNodes) if (n instanceof HTMLElement) {
        const el = n.matches(POPS) ? n : n.querySelector<HTMLElement>(POPS); if (!el) continue;
        const r = el.getBoundingClientRect(); el.style.transformOrigin = `${point[0] - r.left}px ${point[1] - r.top}px`;
        el.animate([{ scale: .6, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 360, easing: SPRING });
      }
      frame ||= requestAnimationFrame(scan);
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    document.addEventListener('click', click, true); scan();
    return () => { io.disconnect(); mo.disconnect(); cancelAnimationFrame(frame); document.removeEventListener('click', click, true); };
  }, [reduce]);
  return <><StatusSlot />{!reduce && path !== first.current && <div key={path} className={path.startsWith('/admin') ? 'mCurtain dark' : 'mCurtain'} aria-hidden="true">
    {[0, 1, 2, 3].map(i => <motion.i key={i} initial={{ scaleY: 1 }} animate={{ scaleY: 0 }} style={{ originY: i % 2 }} transition={{ duration: .55, delay: i * .06, ease: [.76, 0, .24, 1] }} />)}</div>}</>;
}
