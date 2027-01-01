// Real upload progress for every Supabase Storage upload (XHR reports bytes sent; fetch cannot).
export type Upload = { active: number; pct: number; state: 'idle' | 'busy' | 'done' | 'error' };
let now: Upload = { active: 0, pct: 0, state: 'idle' }, timer = 0;
const live = new Map<object, [number, number]>(), subs = new Set<() => void>();
export const uploads = { get: () => now, sub: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; } };
function emit(state: Upload['state']) {
  let a = 0, b = 0; live.forEach(([l, t]) => { a += l; b += t; });
  now = { active: live.size, pct: b ? Math.round(a / b * 100) : state === 'done' ? 100 : 0, state }; subs.forEach(f => f());
  clearTimeout(timer); if (state === 'done' || state === 'error') timer = window.setTimeout(() => { now = { active: 0, pct: 0, state: 'idle' }; subs.forEach(f => f()); }, 2600);
}
export const progressFetch: typeof fetch = (input, init) => {
  const url = String(input instanceof Request ? input.url : input), body = init?.body;
  if (!url.includes('/storage/v1/object/') || !(body instanceof Blob || body instanceof FormData)) return fetch(input, init);
  return new Promise<Response>((resolve, reject) => {
    const x = new XMLHttpRequest(), key = {}; x.open(init!.method || 'POST', url);
    new Headers(init!.headers).forEach((v, k) => x.setRequestHeader(k, v));
    const end = (ok: boolean) => { live.delete(key); emit(live.size ? 'busy' : ok ? 'done' : 'error'); };
    x.upload.onprogress = e => { if (e.lengthComputable) { live.set(key, [e.loaded, e.total]); emit('busy'); } };
    x.onload = () => { end(x.status < 300); resolve(new Response(x.responseText || null, { status: x.status, headers: { 'Content-Type': x.getResponseHeader('content-type') || 'application/json' } })); };
    x.onerror = x.onabort = () => { end(false); reject(new TypeError('Upload failed')); };
    init!.signal?.addEventListener('abort', () => x.abort());
    live.set(key, [0, body instanceof Blob ? body.size : 1]); emit('busy'); x.send(body);
  });
};
