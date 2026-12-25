import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { supabase } from './supabase';
import './vinyl.css';
import { readSong } from './id3';
import { ChevronDown, Disc3, ListMusic, Moon, Pause, Play, SkipBack, SkipForward, Sun, X } from 'lucide-react';

type Track = { id: string; album: string; artist: string; title: string; audio_path: string; cover_path: string | null; cover?: string };
const key = (t: Track) => t.album;
type Row = { id: string; file: File; title: string; artist: string; album: string; cover: File | null };

/* The page only provides an empty slot; the player itself lives in App so music survives page changes. */
let slot: HTMLElement | null = null; const subs = new Set<() => void>();
const setSlot = (el: HTMLElement | null) => { slot = el; subs.forEach(f => f()); };
export function VinylSlot() { return <div ref={setSlot} />; }

export function VinylHost() {
  const path = useLocation().pathname, admin = path.startsWith('/admin');
  const target = useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => slot);
  const [loaded, setTracks] = useState<Track[]>([]), [rev, setRev] = useState(() => localStorage.getItem('yn-vinyl-rev') === '1'), tracks = rev ? [...loaded].reverse() : loaded, [cur, setCur] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false), [time, setTime] = useState(0), [dur, setDur] = useState(0);
  const [edit, setEdit] = useState(false), [vol, setVol] = useState(0.8), [q, setQ] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(() => localStorage.getItem('yn-vinyl-auto') !== '0');
  const [ambient, setAmbient] = useState(false), [queueOpen, setQueueOpen] = useState(false), [albumOpen, setAlbumOpen] = useState(true);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [focus, setFocus] = useState(() => localStorage.getItem('yn-vinyl-focus') === '1');
  const audio = useRef<HTMLAudioElement>(null), lock = useRef(false), onDeck = useRef('');
  const x = useMotionValue(3), y = useMotionValue(16), scale = useMotionValue(1), z = useMotionValue(1), arm = useMotionValue(0), lift = useMotionValue(0);
  const [all, setAll] = useState(false), sy = useMotionValue(16), ss = useMotionValue(1), shown = useMotionValue(1), flat = useMotionValue(1);
  const sleeveTop = useTransform(sy, v => v + '%');
  const left = useTransform(x, v => v + '%'), top = useTransform(y, v => v + '%');

  const load = async () => {
    const { data, error } = await supabase.from('vinyl_tracks').select('*').order('created_at');
    if (error) return setMsg(error.message);
    const paths = [...new Set((data || []).map(t => t.cover_path).filter(Boolean))] as string[];
    const signed = paths.length ? (await supabase.storage.from('vinyl').createSignedUrls(paths, 43200)).data || [] : [];
    setTracks((data || []).map(t => ({ ...t, cover: signed.find(s => s.path === t.cover_path)?.signedUrl })));
  };
  useEffect(() => { if (target) load(); }, [target]);
  // Music keeps playing on the customer side, but only for the admin login that started it.
  const owner = useRef<string | null>(null);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const id = session?.user.id ?? null;
      if (owner.current && owner.current !== id) { // signed out, or switched to a customer account
        audio.current?.pause(); audio.current?.removeAttribute('src'); onDeck.current = ''; arm.set(0); x.set(3); y.set(16); z.set(1); sy.set(16); ss.set(1); flat.set(1); shown.set(1); setAll(false); setCur(null); setTracks([]);
      }
      owner.current = id;
    });
    return () => data.subscription.unsubscribe();
  }, []);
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

  const choose = (t: Track, crate = all) => run(async () => {
    const a = audio.current!; setMsg('');
    a.load(); await needleUp(); // inside the tap, so phones allow playback after the animation
    const signed = await supabase.storage.from('vinyl').createSignedUrl(t.audio_path, 43200);
    if (signed.error) return setMsg(signed.error.message);
    const home = crate ? 2 : 16, swap = crate || onDeck.current !== key(t);
    if (crate && onDeck.current) await move(sy, 2, 0.3); // line the cover up with the record
    if (swap && onDeck.current) { // old record goes home first
      await Promise.all([move(scale, 1.08, 0.3), move(y, 6, 0.3)]);
      await move(x, 24, 0.9); await Promise.all([move(y, home, 0.3), move(scale, 1, 0.3)]);
      z.set(1); await move(x, 3, 0.6);
      if (crate) { shown.set(0); await Promise.all([move(sy, 40, 0.7), move(ss, 0.8, 0.7)]); } // cover drops back into the basket
    }
    if (crate) { shown.set(0); x.set(3); y.set(home); z.set(1); sy.set(40); ss.set(0.8); }
    setCur(t); setTime(0); setDur(0); a.src = signed.data.signedUrl;
    if (crate) { await Promise.all([move(sy, 2, 0.8), move(ss, 1, 0.8), move(flat, 1, 0.8)]); shown.set(1); }
    else { sy.set(16); ss.set(1); flat.set(1); shown.set(1); y.set(swap ? 16 : y.get()); }
    if (swap) {
      await move(x, 24, 0.7); z.set(3);
      await Promise.all([move(scale, 1.08, 0.3), move(y, 6, 0.3)]);
      await move(x, 50, 0.9); await Promise.all([move(y, 16, 0.5), move(scale, 1, 0.5)]);
      onDeck.current = key(t);
    }
    await needleDown();
  });
  const queueTracks = (queueIds.length ? queueIds.map(id => tracks.find(t => t.id === id)).filter(Boolean) : tracks) as Track[];
  const step = (d: number) => { const list = queueTracks; if (!list.length) return; const i = list.findIndex(t => t.id === cur?.id); choose(list[(i + d + list.length) % list.length]); };
  const addToQueue = (t: Track) => setQueueIds(ids => ids.includes(t.id) ? ids : [...(ids.length ? ids : tracks.map(x => x.id)), t.id]);
  const removeFromQueue = (id: string) => setQueueIds(ids => (ids.length ? ids : tracks.map(x => x.id)).filter(x => x !== id));
  const moveQueue = (i: number, delta: number) => setQueueIds(ids => { const list = [...(ids.length ? ids : tracks.map(x => x.id))]; const j = i + delta; if (j < 0 || j >= list.length) return list; [list[i], list[j]] = [list[j], list[i]]; return list; });
  const toggle = () => { if (!cur) return step(1); run(() => playing ? needleUp() : needleDown()); };

  /* drag the tonearm: drop it on the record to play from that spot, or off the record to stop */
  const turn = useRef([0, 0]); // last pointer position on the volume knob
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

  const eject = () => { const a = audio.current!; a.pause(); a.removeAttribute('src'); onDeck.current = ''; arm.set(0); lift.set(0); x.set(3); y.set(16); z.set(1); sy.set(16); ss.set(1); flat.set(1); shown.set(1); setAll(false); setCur(null); setTime(0); setDur(0); };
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
  useEffect(() => { setCur(c => c && (tracks.find(t => t.id === c.id) || c)); }, [tracks]); // show new artwork on the record at once
  const changeCover = async (list: Track[], file?: File) => {
    if (!file) return; setMsg('Uploading cover…');
    const path = crypto.randomUUID() + '.' + file.name.split('.').pop();
    const up = await supabase.storage.from('vinyl').upload(path, file, { contentType: file.type });
    if (up.error) return setMsg('Cover upload failed: ' + up.error.message);
    const all = tracks.filter(t => key(t) === key(list[0]));
    const r = await supabase.from('vinyl_tracks').update({ cover_path: path }).in('id', all.map(t => t.id));
    if (r.error) return setMsg(r.error.message);
    const unused = [...new Set(all.map(t => t.cover_path).filter(Boolean) as string[])].filter(p => !tracks.some(t => key(t) !== key(list[0]) && t.cover_path === p));
    if (unused.length) await supabase.storage.from('vinyl').remove(unused);
    setMsg('Cover changed.'); await load();
  };
  const renameAlbum = (t: Track) => { const album = prompt('Album name', t.album)?.trim(); if (album) save(tracks.filter(o => key(o) === key(t)).map(o => o.id), { album }); };
  const [adding, setAdding] = useState(false), [rows, setRows] = useState<Row[]>([]), [album, setAlbum] = useState(''), [cover, setCover] = useState<File | null>(null), [saving, setSaving] = useState(false);
  const [same, setSame] = useState(true);
  const change = (id: string, part: Partial<Row>) => setRows(r => r.map(o => o.id === id ? { ...o, ...part } : o));
  const moveUp = (i: number) => setRows(r => { const n = [...r]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; });
  const addFiles = async (files: File[]) => {
    setMsg('Reading song details…');
    const picked = await Promise.all(files.map(async file => ({ id: crypto.randomUUID(), file, ...await readSong(file) })));
    const all = [...rows, ...picked], albums = new Set(all.map(r => r.album).filter(Boolean));
    setRows(r => [...r, ...picked]);
    if (albums.size > 1) setSame(false);
    else { setAlbum(a => a || [...albums][0] || ''); setCover(c => c || picked.find(r => r.cover)?.cover || null); }
    setMsg('Check the details before adding.');
  };
  async function upload(e: React.FormEvent) {
    e.preventDefault(); if (!rows.length) return;
    const albumOf = (r: Row) => (same ? album : r.album).trim();
    if (rows.some(r => !r.title.trim() || !r.artist.trim() || !albumOf(r))) return setMsg('Fill in every song name, artist and album.');
    const put = async (file: File) => { const p = crypto.randomUUID() + '.' + file.name.split('.').pop(); const r = await supabase.storage.from('vinyl').upload(p, file, { contentType: file.type }); if (r.error) throw r.error; return p; };
    setSaving(true);
    try {
      const covers = new Map<string, string | null>(); // one artwork per album
      for (const row of rows) {
        const name = albumOf(row), file = same ? cover : row.cover;
        if (file && !covers.has(name)) covers.set(name, await put(file));
      }
      for (const [i, row] of rows.entries()) { // one at a time, so they keep this order
        setMsg(`Uploading ${i + 1} of ${rows.length}…`);
        const r = await supabase.from('vinyl_tracks').insert({ album: albumOf(row), artist: row.artist.trim(), title: row.title.trim(), cover_path: covers.get(albumOf(row)) ?? tracks.find(t => t.album === albumOf(row))?.cover_path ?? null, audio_path: await put(row.file) });
        if (r.error) throw r.error;
        setRows(list => list.filter(o => o.id !== row.id));
      }
      setAlbum(''); setCover(null); setAdding(false); setMsg('Added to your cabinet.');
    } catch (err: any) { setMsg('Upload failed: ' + err.message); }
    setSaving(false); load();
  }

  const playAll = () => {
    if (all) { setAll(false); sy.set(16); ss.set(1); flat.set(1); shown.set(1); return; }
    if (tracks.length) { setAll(true); choose(tracks[0], true); }
  };
  const art = (t: Track | null) => t?.cover ? { backgroundImage: `url("${t.cover}")` } : undefined;
  const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const controls = <div className="vrControls vrTransport">
    <button onClick={() => step(-1)} disabled={busy} aria-label="Previous"><SkipBack /></button>
    <button className="vrPlay" onClick={toggle} disabled={busy} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause /> : <Play />}</button>
    <button onClick={() => step(1)} disabled={busy} aria-label="Next"><SkipForward /></button></div>;
  const found = tracks.filter(t => (t.title + ' ' + t.album + ' ' + t.artist).toLowerCase().includes(q.toLowerCase()));
  const albums = [...new Set(found.map(key))].map(k => found.filter(t => key(t) === k));

  const room = <div className={`vr${focus ? ' vrFocus' : ''}${ambient ? ' vrAmbient' : ''}`}>
    <header className="vrHeader">
      <div className="vrBrand"><span className="vrBrandMark"><Disc3 /></span><b>YN STUDIO</b><i>ANALOG ROOM</i></div>
      <nav><button className="vrNavActive" onClick={() => setFocus(false)}>Now Playing</button><button onClick={() => setAlbumOpen(v => !v)}>Library</button><button onClick={() => setQueueOpen(v => !v)}>Queue</button></nav>
      <div className="vrHeaderActions"><button aria-pressed={rev} onClick={() => { localStorage.setItem('yn-vinyl-rev', rev ? '' : '1'); setRev(!rev); setQueueIds([]); }}>⇅<span>{rev ? 'Newest first' : 'Oldest first'}</span></button><button onClick={() => setAmbient(v => !v)} aria-pressed={ambient}>{ambient ? <Sun /> : <Moon />}<span>{ambient ? 'Exit ambient' : 'Ambient mode'}</span></button><button className="vrSmall" onClick={() => { setFocus(!focus); localStorage.setItem('yn-vinyl-focus', focus ? '0' : '1'); }}>{focus ? 'Show everything' : 'Player only'}</button></div>
    </header>
    <div className="vrStage">
      <div className="vrDeck" /><div className="vrPlatter" /><div className="vrPivot" />
      <button className={`vrStart${playing ? ' on' : ''}`} onClick={toggle} disabled={busy} aria-label="Start or stop">{playing ? <Pause /> : <Play />}</button>
      <div className="vrVol" role="slider" tabIndex={0} aria-label="Volume" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(vol * 100)}
        onKeyDown={e => { const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 0.05 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -0.05 : 0; if (d) { e.preventDefault(); setVol(v => Math.max(0, Math.min(1, v + d))); } }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); turn.current = [e.clientX, e.clientY]; }}
        onPointerMove={e => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const [px, py] = turn.current; turn.current = [e.clientX, e.clientY]; setVol(v => Math.max(0, Math.min(1, v + (e.clientX - px + py - e.clientY) / 160))); }}>
        <i style={{ rotate: `${-135 + vol * 270}deg` }} /><small>VOL {Math.round(vol * 100)}</small></div>
      <motion.button className="vrRecord" style={{ left, top, scale, zIndex: z, opacity: shown, visibility: cur ? 'visible' : 'hidden' }} onClick={toggle} aria-label="Play or pause">
        <span className={`vrDisc${dur > 0 && dur - time <= 12 ? ' vrEnding' : ''}`} style={{ animationPlayState: playing ? 'running' : 'paused' }}><i style={art(cur)} /></span></motion.button>
      <motion.div className="vrSleeve" style={{ ...art(cur), top: sleeveTop, scale: ss, scaleY: flat }}>{!cur?.cover && (cur?.album || 'Pick a record')}</motion.div>
      {all && <motion.div className="vrBasket" initial={{ y: '-160%' }} animate={{ y: 0 }} transition={{ duration: 0.7 }} aria-hidden="true">
        {[...new Map(tracks.map(t => [key(t), t])).values()].filter(t => !cur || key(t) !== key(cur)).slice(0, 6).map((t, i) => <span key={t.id} style={{ ...art(t), left: 5 + i * 11 + '%', rotate: (i % 2 ? 5 : -5) + 'deg' }} />)}
        <i /></motion.div>}
      <motion.div className="vrArm" style={{ rotate: arm, scale: useTransform(lift, [0, 1], [1, 1.04]), filter: useTransform(lift, v => `drop-shadow(${4 + v * 12}px ${5 + v * 14}px ${3 + v * 4}px #0009)`) }} onPointerDown={armDown} onPointerMove={armMove} onPointerUp={armUp} onPointerCancel={armUp}>
        <svg viewBox="0 0 60 290"><defs><linearGradient id="vrChrome"><stop offset="0" stopColor="#6d6d70" /><stop offset=".45" stopColor="#fff" /><stop offset="1" stopColor="#85858a" /></linearGradient></defs>
          <rect x="17" y="-34" width="26" height="28" rx="5" fill="url(#vrChrome)" /><rect x="26" y="-8" width="8" height="14" fill="#999" />
          <path d="M30 10V150C30 188 17 198 18 228L21 260" stroke="url(#vrChrome)" strokeWidth="6" fill="none" />
          <g transform="rotate(14 21 273)"><rect x="11" y="254" width="20" height="34" rx="4" fill="#1c1a19" /><rect x="29" y="262" width="11" height="3" rx="1.5" fill="#ccc" /><rect x="19" y="286" width="4" height="7" fill="#d8b36a" /></g>
          <circle cx="30" cy="10" r="12" fill="url(#vrChrome)" /><circle cx="30" cy="10" r="5" fill="#2b2b2d" /></svg></motion.div>
    </div>
    <div className="vrNow"><h2>{cur?.album || 'Nothing on the platter'}</h2><p>{cur?.artist || 'Choose a record below.'}</p>
      {controls}
      <div className="vrProgress"><span>{clock(time)}</span><input type="range" min={0} max={dur || 1} value={time} onChange={e => { if (audio.current) audio.current.currentTime = +e.target.value; }} aria-label="Song progress" /><span>{clock(dur)}</span></div>
      <div className="vrLowerControls">
        <button className="vrTextControl" onClick={() => setQueueOpen(v => !v)}><ListMusic /> Queue</button>
        <button className="vrTextControl" onClick={playAll} disabled={busy || !tracks.length}>{all ? 'Stop play all' : 'Play all'}</button>
        <label className="vrAuto"><input type="checkbox" checked={auto} onChange={e => { setAuto(e.target.checked); localStorage.setItem('yn-vinyl-auto', e.target.checked ? '1' : '0'); }} /> Autoplay</label>
      </div>
      {msg && <p role="status">{msg}</p>}</div>
    {!focus && !ambient && <><section className={`vrCabinet${albumOpen ? ' open' : ' closed'}`}>
      <div className="vrDrawerHead"><h3>Vinyl Library</h3><button className="vrSmall" onClick={() => setAlbumOpen(v => !v)}>{albumOpen ? 'Close drawer' : 'Open drawer'} <ChevronDown /></button></div>
      {albumOpen && <><input className="vrSearch" placeholder="Search albums or artists" value={q} onChange={e => setQ(e.target.value)} />
      <div className="vrShelves">{albums.map(list => { const k = key(list[0]), on = !!cur && key(cur) === k; return <article key={k} className={on ? 'on' : ''}>
        <button className="vrPick" disabled={busy} onClick={() => choose(list[0])} aria-label={`Play ${list[0].album} by ${list[0].artist}`}>
          <span className="vrPeek"><i style={art(list[0])} /></span><span className="vrCover" style={art(list[0])}>{!list[0].cover && list[0].album}</span></button>
        <div className="vrPlate"><b>{list[0].album}</b><small>{[...new Set(list.map(t => t.artist))].join(', ')}</small><button className="vrSmall" onClick={() => addToQueue(list[0])}>Add to queue</button></div>
        {edit && <><ol>{list.map(t => <li key={t.id}><span>{t.title}</span><button className="vrSmall" disabled={busy} onClick={() => remove(t)} aria-label={'Delete ' + t.title}>✕</button></li>)}</ol>
          <button className="vrSmall" disabled={busy} onClick={() => renameAlbum(list[0])}>Rename album</button>
          <label className="vrSmall vrFile">Change cover<input type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; changeCover(list, f); }} /></label>
          <small role="status">{msg}</small></>}
      </article>; })}
        {!albums.length && <p>{q ? 'No matches.' : 'The cabinet is empty. Add your first record below.'}</p>}</div></>}
    </section>
    <div className="vrControls"><button onClick={() => setAdding(!adding)}>{adding ? 'Close' : '+ Add songs'}</button>
      <button onClick={() => setEdit(!edit)}>{edit ? 'Done editing' : 'Edit'}</button></div>
    {adding && <form className="vrUpload" onSubmit={upload}>
      <label>1. Choose MP3 files<input type="file" accept=".mp3,audio/mpeg" multiple disabled={saving} onChange={e => { const files = [...(e.target.files || [])]; e.target.value = ''; addFiles(files); }} /></label>
      {rows.length > 0 && <>
        <label><input type="radio" name="albums" checked={same} onChange={() => setSame(true)} />Same album</label>
        <label><input type="radio" name="albums" checked={!same} onChange={() => setSame(false)} />Different albums</label>
        {same && <>
          <input placeholder="Album name" value={album} onChange={e => setAlbum(e.target.value)} required />
          <label>Album artwork<input type="file" accept="image/*" onChange={e => setCover(e.target.files?.[0] || null)} /></label>
          {cover && <small>Artwork ready</small>}</>}
        {rows.map((r, i) => <fieldset key={r.id} disabled={saving}>
          <legend>Song {i + 1}</legend>
          <input placeholder="Song name" value={r.title} onChange={e => change(r.id, { title: e.target.value })} required />
          <input placeholder="Artist name" value={r.artist} onChange={e => change(r.id, { artist: e.target.value })} required />
          {!same && <>
            <input placeholder="Album name" value={r.album} onChange={e => change(r.id, { album: e.target.value })} required />
            <label>Artwork<input type="file" accept="image/*" onChange={e => change(r.id, { cover: e.target.files?.[0] || null })} /></label>
            {r.cover && <small>Artwork ready</small>}</>}
          <span><button type="button" className="vrSmall" disabled={!i} onClick={() => moveUp(i)}>↑ Move up</button> <button type="button" className="vrSmall" onClick={() => setRows(list => list.filter(o => o.id !== r.id))}>Remove</button></span>
        </fieldset>)}
        <button disabled={saving}>{saving ? 'Uploading…' : `Add ${rows.length} song${rows.length > 1 ? 's' : ''}`}</button></>}
    </form>}
    </>}
    {queueOpen && <><button className="vrDrawerScrim" aria-label="Close queue" onClick={() => setQueueOpen(false)} /><aside className="vrQueueDrawer">
      <div className="vrQueueHead"><div><small>UP NEXT</small><h3>Queue <span>{queueTracks.length} tracks</span></h3></div><button onClick={() => setQueueOpen(false)} aria-label="Close queue"><X /></button></div>
      <div className="vrQueueList">{queueTracks.map((t, i) => <article key={t.id} className={cur?.id === t.id ? 'current' : ''}>
        <button className="vrQueueTrack" onClick={() => choose(t)}><span className="vrQueueArt" style={art(t)} /><span><b>{t.title}</b><small>{t.artist}</small></span></button>
        <div className="vrQueueActions"><button onClick={() => moveQueue(i, -1)} aria-label="Move up" disabled={!i}><ChevronDown className="up" /></button><button onClick={() => moveQueue(i, 1)} aria-label="Move down" disabled={i === queueTracks.length - 1}><ChevronDown /></button><button onClick={() => removeFromQueue(t.id)} aria-label="Remove from queue"><X /></button></div>
      </article>)}</div>
      <div className="vrQueueFoot"><button onClick={() => setQueueIds([])}>Reset queue</button><button onClick={() => setQueueOpen(false)}>Done</button></div>
    </aside></>}
  </div>;

  return <>
    <audio ref={audio} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={e => setTime(e.currentTarget.currentTime)} onDurationChange={e => setDur(e.currentTarget.duration || 0)} onError={e => { if (e.currentTarget.getAttribute('src')) setMsg(`This song could not load (error ${e.currentTarget.error?.code}).`); }} onEnded={e => {
      const a = e.currentTarget, p = a.played; let heard = 0; for (let i = 0; i < p.length; i++) heard += p.end(i) - p.start(i);
      const broken = heard < 0.5 || a.duration < 5; // never really played: stop here instead of running through the whole cabinet
      if (broken) setMsg(`This song stopped right away (length ${Math.round(a.duration || 0)}s). Its MP3 may be damaged.`);
      if (!broken && (auto || all)) step(1); else run(async () => { await needleUp(); a.currentTime = 0; await move(lift, 0, 0.2); });
    }} />
    {target && createPortal(room, focus ? document.body : target)}
    {!target && cur && path !== '/admin/vinyl' && <div className={admin ? 'vrMini' : 'vrMini vrShop'}>
      <Link to="/admin/vinyl" className="vrDisc" style={{ animationPlayState: playing ? 'running' : 'paused' }} aria-label="Open record room"><i style={art(cur)} /></Link>
      <span><b>{cur.album}</b><small>{cur.artist}</small></span>{controls}</div>}
  </>;
}
