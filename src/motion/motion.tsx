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
  return <StatusSlot />;
}
