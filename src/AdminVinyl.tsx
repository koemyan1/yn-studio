import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { supabase } from './supabase';
import './vinyl.css';

type Track = { id: string; album: string; artist: string; title: string; audio_path: string; cover_path: string | null; cover?: string };
const key = (t: Track) => t.artist + '\n' + t.album;

/* The page only provides an empty slot; the player itself lives in App so music survives page changes. */
let slot: HTMLElement | null = null; const subs = new Set<() => void>();
const setSlot = (el: HTMLElement | null) => { slot = el; subs.forEach(f => f()); };
export function VinylSlot() { return <div ref={setSlot} />; }

export function VinylHost() {
  const path = useLocation().pathname, admin = path.startsWith('/admin');
  const target = useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => slot);
  const [tracks, setTracks] = useState<Track[]>([]), [cur, setCur] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false), [time, setTime] = useState(0), [dur, setDur] = useState(0);
  const [edit, setEdit] = useState(''), [vol, setVol] = useState(0.8), [q, setQ] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(() => localStorage.getItem('yn-vinyl-auto') !== '0');
  const audio = useRef<HTMLAudioElement>(null), lock = useRef(false), onDeck = useRef('');
  const x = useMotionValue(3), y = useMotionValue(16), scale = useMotionValue(1), z = useMotionValue(1), arm = useMotionValue(0), lift = useMotionValue(0);
  const left = useTransform(x, v => v + '%'), top = useTransform(y, v => v + '%');

  const load = async () => {
    const { data, error } = await supabase.from('vinyl_tracks').select('*').order('artist').order('album').order('created_at');
    if (error) return setMsg(error.message);
    const paths = [...new Set((data || []).map(t => t.cover_path).filter(Boolean))] as string[];
    const signed = paths.length ? (await supabase.storage.from('vinyl').createSignedUrls(paths, 43200)).data || [] : [];
    setTracks((data || []).map(t => ({ ...t, cover: signed.find(s => s.path === t.cover_path)?.signedUrl })));
  };
  useEffect(() => { if (target) load(); }, [target]);
  useEffect(() => { if (!admin) { audio.current?.pause(); audio.current?.removeAttribute('src'); onDeck.current = ''; arm.set(0); setCur(null); setTracks([]); } }, [admin]);
  useEffect(() => { if (audio.current) audio.current.volume = vol; }, [vol, cur]);
  useEffect(() => { if (playing && !lock.current && !drag.current && dur) animate(arm, 24 + 19 * time / dur, { duration: 0.3 }); }, [time, playing]);

  const move = async (v: typeof x, to: number, s = 0.6): Promise<unknown> => document.hidden ? v.set(to) : animate(v, to, { duration: slot && !matchMedia('(prefers-reduced-motion: reduce)').matches ? s : 0, ease: [0.45, 0, 0.2, 1] });
  const needleUp = async () => { audio.current!.pause(); await move(lift, 1, 0.25); await move(arm, 0, 0.7); };
  const needleDown = async () => {
    const a = audio.current!;
    await move(lift, 1, 0.1); await move(arm, 24 + (a.duration ? 19 * a.currentTime / a.duration : 0), 0.9); await move(lift, 0, 0.45);
    await a.play().catch(() => setMsg('Tap play to start the music.'));
  };
  const run = async (fn: () => Promise<unknown>) => { if (lock.current) return; lock.current = true; setBusy(true); try { await fn(); } finally { lock.current = false; setBusy(false); } };

  const choose = (t: Track) => run(async () => {
    const a = audio.current!; setMsg('');
    await needleUp(); a.load(); // inside the tap, so phones allow playback after the animation
    const signed = await supabase.storage.from('vinyl').createSignedUrl(t.audio_path, 43200);
    if (signed.error) return setMsg(signed.error.message);
    const swap = onDeck.current !== key(t);
    if (swap && onDeck.current) { // old record goes home first
      await Promise.all([move(scale, 1.08, 0.3), move(y, 6, 0.3)]);
      await move(x, 24, 0.9); await Promise.all([move(y, 16, 0.3), move(scale, 1, 0.3)]);
      z.set(1); await move(x, 3, 0.6);
    }
    setCur(t); setTime(0); setDur(0); a.src = signed.data.signedUrl;
    if (swap) {
      await move(x, 24, 0.7); z.set(3);
      await Promise.all([move(scale, 1.08, 0.3), move(y, 6, 0.3)]);
      await move(x, 50, 0.9); await Promise.all([move(y, 16, 0.5), move(scale, 1, 0.5)]);
      onDeck.current = key(t);
    }
    await needleDown();
  });
  const step = (d: number) => { if (!tracks.length) return; const i = tracks.findIndex(t => t.id === cur?.id); choose(tracks[(i + d + tracks.length) % tracks.length]); };
  const toggle = () => { if (!cur) return step(1); run(() => playing ? needleUp() : needleDown()); };

  /* drag the tonearm: drop it on the record to play from that spot, or off the record to stop */
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const armDown = (e: React.PointerEvent<HTMLDivElement>) => { if (!cur || lock.current) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, moved: false }; };
  const armMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6)) return;
    if (!d.moved) { d.moved = true; audio.current!.pause(); arm.stop(); lift.set(1); }
    const r = e.currentTarget.parentElement!.getBoundingClientRect();
    arm.set(Math.max(0, Math.min(43, Math.atan2(r.left + r.width * 0.9 - e.clientX, e.clientY - r.top - r.height * 0.2) * 180 / Math.PI)));
  };
  const armUp = () => {
    const d = drag.current; drag.current = null; if (!d) return; if (!d.moved) return toggle();
    const a = audio.current!, at = arm.get();
    if (at >= 22 && a.duration) { a.currentTime = Math.min(a.duration - 1, Math.max(0, (at - 24) / 19) * a.duration); setTime(a.currentTime); run(needleDown); }
    else run(async () => { await needleUp(); await move(lift, 0, 0.2); });
  };

  const eject = () => { const a = audio.current!; a.pause(); a.removeAttribute('src'); onDeck.current = ''; arm.set(0); lift.set(0); x.set(3); z.set(1); setCur(null); setTime(0); setDur(0); };
  const remove = (t: Track) => { if (!confirm(`Delete "${t.title}"? This cannot be undone.`)) return; run(async () => {
    const r = await supabase.from('vinyl_tracks').delete().eq('id', t.id); if (r.error) return setMsg(r.error.message);
    if (t.id === cur?.id) eject();
    const shared = tracks.some(o => o.id !== t.id && o.cover_path === t.cover_path);
    const gone = await supabase.storage.from('vinyl').remove([t.audio_path, ...(t.cover_path && !shared ? [t.cover_path] : [])]);
    setMsg(gone.error ? 'Song removed, but its file stayed in storage: ' + gone.error.message : 'Song deleted.'); await load();
  }); };
  const save = async (ids: string[], change: Partial<Track>) => {
    const r = await supabase.from('vinyl_tracks').update(change).in('id', ids); if (r.error) return setMsg(r.error.message);
    if (cur && ids.includes(cur.id)) { const next = { ...cur, ...change }; setCur(next); onDeck.current = key(next); }
    await load();
  };
  const renameAlbum = (t: Track) => {
    const album = prompt('Album name', t.album)?.trim(); if (!album) return;
    const artist = prompt('Artist', t.artist)?.trim(); if (!artist) return;
    save(tracks.filter(o => key(o) === key(t)).map(o => o.id), { album, artist });
  };

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget, f = new FormData(form);
    const artist = String(f.get('artist')).trim(), album = String(f.get('album')).trim(), art = f.get('art') as File;
    const put = async (file: File) => { const p = crypto.randomUUID() + '.' + file.name.split('.').pop(); const r = await supabase.storage.from('vinyl').upload(p, file, { contentType: file.type }); if (r.error) throw r.error; return p; };
    setMsg('Uploading…');
    try {
      const cover_path = art?.size ? await put(art) : tracks.find(t => t.artist === artist && t.album === album)?.cover_path ?? null;
      for (const file of f.getAll('mp3') as File[]) {
        const r = await supabase.from('vinyl_tracks').insert({ artist, album, cover_path, title: file.name.replace(/\.mp3$/i, ''), audio_path: await put(file) });
        if (r.error) throw r.error;
      }
      form.reset(); setMsg('Added to your crate.'); load();
    } catch (err: any) { setMsg('Upload failed: ' + err.message); }
  }

  const art = (t: Track | null) => t?.cover ? { backgroundImage: `url("${t.cover}")` } : undefined;
  const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const controls = <div className="vrControls">
    <button onClick={() => step(-1)} disabled={busy} aria-label="Previous">⏮</button>
    <button onClick={toggle} disabled={busy} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
    <button onClick={() => step(1)} disabled={busy} aria-label="Next">⏭</button></div>;
  const found = tracks.filter(t => (t.title + ' ' + t.album + ' ' + t.artist).toLowerCase().includes(q.toLowerCase()));
  const albums = [...new Set(found.map(key))].map(k => found.filter(t => key(t) === k));

  const room = <div className="vr">
    <div className="vrStage">
      <div className="vrDeck" /><div className="vrPlatter" />
      <motion.button className="vrRecord" style={{ left, top, scale, zIndex: z, visibility: cur ? 'visible' : 'hidden' }} onClick={toggle} aria-label="Play or pause">
        <span className="vrDisc" style={{ animationPlayState: playing ? 'running' : 'paused' }}><i style={art(cur)} /></span></motion.button>
      <div className="vrSleeve" style={art(cur)}>{!cur?.cover && (cur?.album || 'Pick a record')}</div>
      <motion.div className="vrArm" style={{ rotate: arm, scale: useTransform(lift, [0, 1], [1, 1.04]), filter: useTransform(lift, v => `drop-shadow(${4 + v * 12}px ${5 + v * 14}px ${3 + v * 4}px #0009)`) }} onPointerDown={armDown} onPointerMove={armMove} onPointerUp={armUp} onPointerCancel={armUp}>
        <svg viewBox="0 0 60 290"><path d="M30 8V225Q30 248 22 262" stroke="#cfc6b8" strokeWidth="7" fill="none" /><rect x="10" y="256" width="22" height="34" rx="4" fill="#2a2421" transform="rotate(14 21 273)" /><circle cx="30" cy="10" r="16" fill="#8d8375" /><circle cx="30" cy="10" r="6" fill="#e8dfd0" /></svg></motion.div>
    </div>
    <div className="vrNow"><h2>{cur?.album || 'Nothing on the platter'}</h2><p>{cur?.artist || 'Choose a record below.'}</p>
      {controls}
      <label>{clock(time)}<input type="range" min={0} max={dur || 1} value={time} onChange={e => { audio.current!.currentTime = +e.target.value; }} aria-label="Song progress" />{clock(dur)}</label>
      <label>Volume<input type="range" min={0} max={1} step={0.01} value={vol} onChange={e => setVol(+e.target.value)} /></label>
      <label><input type="checkbox" checked={auto} onChange={e => { setAuto(e.target.checked); localStorage.setItem('yn-vinyl-auto', e.target.checked ? '1' : '0'); }} />Autoplay all songs</label>
      {msg && <p role="status">{msg}</p>}</div>
    <section className="vrCabinet">
      <input className="vrSearch" placeholder="Search albums or artists" value={q} onChange={e => setQ(e.target.value)} />
      <div className="vrShelves">{albums.map(list => { const k = key(list[0]), on = !!cur && key(cur) === k; return <article key={k} className={on ? 'on' : ''}>
        <button className="vrPick" disabled={busy} onClick={() => choose(list[0])} aria-label={`Play ${list[0].album} by ${list[0].artist}`}>
          <span className="vrPeek"><i style={art(list[0])} /></span><span className="vrCover" style={art(list[0])}>{!list[0].cover && list[0].album}</span></button>
        <div className="vrPlate"><b>{list[0].album}</b><small>{list[0].artist}</small></div>
        <button className="vrSmall" onClick={() => setEdit(edit === k ? '' : k)}>{edit === k ? 'Done' : 'Edit'}</button>
        {edit === k && <ol><li><button className="vrSmall" disabled={busy} onClick={() => renameAlbum(list[0])}>Rename album or artist</button></li>
          {list.map(t => <li key={t.id}><span>{t.title}</span><button className="vrSmall" disabled={busy} onClick={() => remove(t)} aria-label={'Delete ' + t.title}>✕</button></li>)}</ol>}
      </article>; })}
        {!albums.length && <p>{q ? 'No matches.' : 'The cabinet is empty. Add your first record below.'}</p>}</div>
    </section>
    <form className="vrUpload" onSubmit={upload}>
      <input name="artist" placeholder="Artist" required /><input name="album" placeholder="Album" required />
      <label>MP3 files<input name="mp3" type="file" accept=".mp3,audio/mpeg" multiple required /></label>
      <label>Album artwork<input name="art" type="file" accept="image/*" /></label>
      <button>Add to crate</button></form>
  </div>;

  return <>
    <audio ref={audio} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={e => setTime(e.currentTarget.currentTime)} onDurationChange={e => setDur(e.currentTarget.duration || 0)} onEnded={() => auto ? step(1) : run(async () => { await needleUp(); audio.current!.currentTime = 0; await move(lift, 0, 0.2); })} />
    {target && createPortal(room, target)}
    {admin && !target && cur && path !== '/admin/vinyl' && <div className="vrMini">
      <Link to="/admin/vinyl" className="vrDisc" style={{ animationPlayState: playing ? 'running' : 'paused' }} aria-label="Open record room"><i style={art(cur)} /></Link>
      <span><b>{cur.album}</b><small>{cur.artist}</small></span>{controls}</div>}
  </>;
}
