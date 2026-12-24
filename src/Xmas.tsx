import { useEffect, useState } from 'react';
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
    <svg className="xmScene" viewBox="0 0 600 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {Array.from({ length: 36 }, (_, i) => <circle key={i} className="xmStar" cx={(i * 97) % 600} cy={(i * 53) % 170} r={i % 5 ? 1 : 1.8} fill="#fff" style={{ animationDelay: (i % 7) * 0.4 + 's' }} />)}
      <path className="xmAurora" d="M-40 120C90 30 190 150 310 75S520 30 640 90" />
      <circle cx="475" cy="78" r="52" fill="#fff3c4" opacity=".16" /><circle cx="475" cy="78" r="36" fill="#fff3c4" /><circle cx="490" cy="68" r="7" fill="#eadb9d" /><circle cx="462" cy="90" r="5" fill="#eadb9d" />
      <path d="M0 230Q120 160 260 225T600 200V320H0Z" fill="#8fb2e8" /><path d="M0 262Q150 210 320 262T600 245V320H0Z" fill="#cfe0fb" />
      {[[48, 250], [130, 268], [330, 266]].map(([x, y], i) => <g key={x} transform={`translate(${x} ${y})`}>
        <rect x="-22" y="-28" width="44" height="34" fill={['#8c2f39', '#1f5c4a', '#7a4a2b'][i]} /><rect x="10" y="-50" width="7" height="18" fill="#4a2a20" />
        <path d="M-30-26L0-54L30-26Z" fill="#fff" /><rect className="xmGlow" x="-15" y="-20" width="11" height="11" fill="#ffd36b" /><rect className="xmGlow" x="5" y="-20" width="11" height="11" fill="#ffd36b" /></g>)}
      {[[12, 270, 1], [90, 262, .7], [200, 280, .9], [420, 268, 1.25], [515, 280, .8], [575, 262, 1.1]].map(([x, y, k]) => <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
        <path d="M0-78L18-48H8L26-20H13L32 8H-32L-13-20H-26L-8-48H-18Z" fill="#12463f" /><path d="M0-78L12-58Q0-52-12-58Z" fill="#fff" /><rect x="-4" y="8" width="8" height="9" fill="#4a2a20" /></g>)}
      {[[0, 0, '#ffd36b'], [-12, -34, '#ff5a5f'], [14, -20, '#5ad1ff'], [-8, -8, '#ff5a5f']].map(([x, y, c], i) => <circle key={i} className="xmGlow" cx={420 + +x} cy={260 + +y} r="3.5" fill={c as string} />)}
      <path d="M0 296Q160 268 330 298T600 286V320H0Z" fill="#fff" />
    </svg>
    <div className="xmSleigh" aria-hidden="true"><svg viewBox="0 0 270 70">
      {[0, 1, 2].map(i => <g key={i} transform={`translate(${108 + i * 52} ${18 - i * 6})`}><path d={deer} fill="#2a1a3a" />{i === 2 && <circle className="xmGlow" cx="44" cy="17" r="3.5" fill="#ff3b30" />}</g>)}
      <path d="M58 46L240 20" stroke="#ffd36b" strokeWidth="1.5" fill="none" />
      <path d="M8 34h16q2 16 26 14l12-12v18q-2 8-14 8H24Q8 58 8 34Z" fill="#d62839" /><path d="M6 66h56q10 0 10-10" stroke="#ffd36b" strokeWidth="3" fill="none" />
      <circle cx="22" cy="34" r="11" fill="#7a4a2b" /><circle cx="42" cy="31" r="10" fill="#d62839" /><circle cx="42" cy="18" r="7" fill="#f4c7a1" /><path d="M34 17q6-17 20-3z" fill="#d62839" /><circle cx="55" cy="15" r="3" fill="#fff" /><path d="M36 20q6 14 13 0z" fill="#fff" /></svg></div>
    <div className="xmLights" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</div>
    <div className="xmSnow" aria-hidden="true">{Array.from({ length: 60 }, (_, i) => <i key={i} style={{ left: (i * 37) % 100 + '%', width: 2 + i % 5 * 1.6, height: 2 + i % 5 * 1.6, opacity: 0.45 + (i % 5) * 0.12, animationDuration: 16 - (i % 5) * 2 + (i % 3) + 's', animationDelay: -(i * 1.3) % 17 + 's' }} />)}</div>
  </>;
}
