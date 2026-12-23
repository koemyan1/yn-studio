/* Reads song name, artist, album and artwork from an MP3's ID3v2 tag; falls back to "Artist - Song.mp3". */
export async function readSong(file: File) {
  const out = { title: '', artist: '', album: '', cover: null as File | null };
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    const safe = (b: Uint8Array, i: number) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
    const ver = head[3];
    if (String.fromCharCode(...head.slice(0, 3)) === 'ID3' && (ver === 3 || ver === 4)) {
      const d = new Uint8Array(await file.slice(10, 10 + safe(head, 6)).arrayBuffer());
      const num = (i: number) => ver === 4 ? safe(d, i) : ((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0;
      const text = (b: Uint8Array, enc: number) => new TextDecoder(['latin1', 'utf-16', 'utf-16be', 'utf-8'][enc] || 'utf-8').decode(b).split('\0')[0].trim();
      let i = head[5] & 0x40 ? num(0) + (ver === 3 ? 4 : 0) : 0;
      while (i + 10 <= d.length && d[i]) {
        const id = String.fromCharCode(...d.slice(i, i + 4)), size = num(i + 4), body = d.subarray(i + 10, i + 10 + size);
        if (id === 'TIT2') out.title = text(body.subarray(1), body[0]);
        if (id === 'TPE1') out.artist = text(body.subarray(1), body[0]);
        if (id === 'TALB') out.album = text(body.subarray(1), body[0]);
        if (id === 'APIC' && !out.cover) {
          const wide = body[0] === 1 || body[0] === 2;
          let p = body.indexOf(0, 1);
          const mime = text(body.subarray(1, p), 0); p += 2; // skip the picture type
          if (wide) { while (p + 1 < body.length && (body[p] || body[p + 1])) p += 2; p += 2; } else p = body.indexOf(0, p) + 1;
          if (mime.startsWith('image/')) out.cover = new File([body.slice(p)], 'art.' + (mime.includes('png') ? 'png' : 'jpg'), { type: mime });
        }
        i += 10 + size;
      }
    }
  } catch { /* unreadable tag: use the file name */ }
  if (!out.title) {
    const parts = file.name.replace(/\.mp3$/i, '').replace(/_/g, ' ').split(' - ');
    if (parts.length > 1 && !out.artist) out.artist = parts[0].trim();
    out.title = (parts.length > 1 ? parts.slice(1).join(' - ') : parts[0]).trim();
  }
  return out;
}
