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
    <svg className="xmScene" viewBox="0 0 564 300" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <circle cx="360" cy="105" r="85" fill="#fdfdf6" />
      <path d="M0 240Q110 180 230 235T564 215V300H0Z" fill="#2b4f9e" /><path d="M0 270Q170 215 330 270T564 260V300H0Z" fill="#14296b" />
      {[30, 62, 500, 535].map((x, i) => <path key={x} d={`M${x} ${180 + i % 2 * 25}l22 40h-12l22 38h-64l22-38h-12z`} fill="#071038" />)}
      <g fill="#05081c"><path d="M40 150h22v22h34q18 0 22-20l10 3q-4 36-34 36H52Q34 188 40 150zM46 197h76q14 0 18-14l5 2q-5 20-24 20H46zM70 172q0-34 18-34t16 34z" />
        {[0, 1, 2, 3].map(i => <path key={i} d={deer} transform={`translate(${170 + i * 68} ${145 - i * 30}) scale(1.15)`} />)}
        <path d="M112 172Q260 150 400 80" stroke="#05081c" strokeWidth="2" fill="none" /></g></svg>
    <div className="xmSnow" aria-hidden="true">{Array.from({ length: 50 }, (_, i) => <i key={i} style={{ left: (i * 37) % 100 + '%', width: 3 + i % 4 * 2, height: 3 + i % 4 * 2, animationDuration: 8 + i % 7 * 1.6 + 's', animationDelay: -(i * 1.3) % 14 + 's' }} />)}</div>
  </>;
}
