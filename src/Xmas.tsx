import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from './supabase';
import './xmas.css';

const OFF = 'yn-xmas-off', EVT = 'yn-xmas';
/* Customer switch, typed in the Customer Service secret code box. Returns a message if the code was one of ours. */
export function xmasCode(code: string) {
  const c = code.trim().toUpperCase(); if (c !== 'XMASOFF' && c !== 'XMASON') return '';
  try { c === 'XMASOFF' ? localStorage.setItem(OFF, '1') : localStorage.removeItem(OFF); } catch {}
  window.dispatchEvent(new Event(EVT));
  return c === 'XMASOFF' ? 'Christmas theme turned off. Type XMASON to bring it back.' : 'Christmas theme is back on.';
}
const siteOn = async () => (await supabase.from('yn_site_theme').select('christmas').eq('id', 1).maybeSingle()).data?.christmas ?? true;

export function XmasAdmin() {
  const [on, setOn] = useState<boolean | null>(null), [msg, setMsg] = useState('');
  useEffect(() => { siteOn().then(setOn); }, []);
  const pick = async (v: boolean) => {
    const r = await supabase.from('yn_site_theme').upsert({ id: 1, christmas: v });
    if (r.error) return setMsg(r.error.message + ' (run supabase/sql/supabase-xmas.sql first)');
    setOn(v); setMsg('Saved. Customers see it next time they open or refresh the app.'); window.dispatchEvent(new Event(EVT));
  };
  return <section className="panel" style={{ marginBottom: 14 }}><h2>Season theme</h2>
    <p className="muted">Current: {on === null ? 'loading…' : on ? 'Christmas' : 'Normal'}</p>
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><button type="button" disabled={on === true} onClick={() => pick(true)}>Christmas</button><button type="button" disabled={on === false} onClick={() => pick(false)}>Normal</button></div>
    {msg && <p role="status">{msg}</p>}</section>;
}

const deer = 'M0 22q8-9 22-6l6-10-5-9 6 5 1-8 3 9 7-4-6 8 6 3-8 3-4 12 9 9-3 2-10-8H11L3 36l-3-1 7-11z';
function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, g = c?.getContext('2d'); if (!c || !g || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let w = 0, h = 0, raf = 0, last = 0; const mouse = { x: -999, y: -999, dx: 0 };
    const size = () => { const d = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = innerHeight; c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); };
    size();
    const flakes = Array.from({ length: Math.min(170, Math.round(innerWidth / 5) + 50) }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 3, vx: 0, vy: 0, p: Math.random() * 7 }));
    const point = (x: number, y: number) => { mouse.dx = mouse.x < -900 ? 0 : x - mouse.x; mouse.x = x; mouse.y = y; };
    const move = (e: PointerEvent) => point(e.clientX, e.clientY), touch = (e: TouchEvent) => point(e.touches[0].clientX, e.touches[0].clientY);
    const leave = () => { mouse.x = mouse.y = -999; mouse.dx = 0; };
    const draw = (t: number) => {
      const k = Math.min(3, (t - last) / 16.7 || 1); last = t; g.clearRect(0, 0, w, h); g.fillStyle = '#fff';
      for (const f of flakes) {
        const ax = f.x - mouse.x, ay = f.y - mouse.y, dist = Math.hypot(ax, ay);
        if (dist < 90 && dist > 0) { const push = (1 - dist / 90) * 2.4; f.vx += ax / dist * push + mouse.dx * 0.03; f.vy += ay / dist * push; }
        f.vx *= 0.93 ** k; f.vy *= 0.93 ** k;
        f.x += (f.vx + Math.sin(t / 900 + f.p) * 0.35) * k; f.y += (f.vy + 0.35 + f.r * 0.28) * k;
        if (f.y > h + 6) { f.y = -6; f.x = Math.random() * w; } if (f.y < -20) f.y = -6; f.x = (f.x + w) % w;
        g.globalAlpha = 0.45 + f.r / 8; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const on = { passive: true };
    addEventListener('resize', size); addEventListener('pointermove', move, on); addEventListener('pointerdown', move, on);
    addEventListener('touchstart', touch, on); addEventListener('touchmove', touch, on); addEventListener('touchend', leave); document.addEventListener('mouseleave', leave);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('pointermove', move); removeEventListener('pointerdown', move);
      removeEventListener('touchstart', touch); removeEventListener('touchmove', touch); removeEventListener('touchend', leave); document.removeEventListener('mouseleave', leave); };
  }, []);
  return <canvas ref={ref} className="xmSnow" aria-hidden="true" />;
}

export function XmasLayer() {
  const path = useLocation().pathname, [site, setSite] = useState(false), [tick, setTick] = useState(0);
  useEffect(() => { const load = () => { siteOn().then(setSite); setTick(t => t + 1); }; load();
    window.addEventListener(EVT, load); window.addEventListener('yn-refresh', load);
    return () => { window.removeEventListener(EVT, load); window.removeEventListener('yn-refresh', load); }; }, []);
  let off = false, own = false; try { off = !!localStorage.getItem(OFF); own = !!localStorage.getItem('yn-secret-theme-id'); } catch {}
  const on = site && window.self === window.top && (path.startsWith('/admin') || (!off && !own));
  useEffect(() => { document.documentElement.classList.toggle('yn-xmas', on); return () => document.documentElement.classList.remove('yn-xmas'); }, [on, tick]);
  if (!on) return null;
  return <>
    <div className="xmSky" aria-hidden="true">
      {Array.from({ length: 130 }, (_, i) => <i key={i} className="xmStar" style={{ left: (i * 61.8) % 100 + '%', top: (i * 37.7) % 100 + '%', width: 1 + (i % 9 === 0 ? 3 : i % 3), height: 1 + (i % 9 === 0 ? 3 : i % 3), animationDelay: (i % 11) * 0.3 + 's' }} />)}
      <div className="xmMoon"><b /><b /><b /><b /></div>
    <div className="xmSleigh" aria-hidden="true"><svg viewBox="0 0 270 70">
      {[0, 1, 2].map(i => <g key={i} transform={`translate(${108 + i * 52} ${18 - i * 6})`}><path d={deer} fill="#2a1a3a" />{i === 2 && <circle className="xmGlow" cx="44" cy="17" r="3.5" fill="#ff3b30" />}</g>)}
      <path d="M58 46L240 20" stroke="#ffd36b" strokeWidth="1.5" fill="none" />
      <path d="M8 34h16q2 16 26 14l12-12v18q-2 8-14 8H24Q8 58 8 34Z" fill="#d62839" /><path d="M6 66h56q10 0 10-10" stroke="#ffd36b" strokeWidth="3" fill="none" />
      <circle cx="22" cy="34" r="11" fill="#7a4a2b" /><circle cx="42" cy="31" r="10" fill="#d62839" /><circle cx="42" cy="18" r="7" fill="#f4c7a1" /><path d="M34 17q6-17 20-3z" fill="#d62839" /><circle cx="55" cy="15" r="3" fill="#fff" /><path d="M36 20q6 14 13 0z" fill="#fff" /></svg></div>
    </div>
    <div className="xmLights" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</div>
    <Snow />
  </>;
}
