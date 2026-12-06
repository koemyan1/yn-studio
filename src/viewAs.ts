/* Admin "use customer account" (view-as).
   An admin opens a customer's account from Admin -> Customers. The admin's own login is saved on this device, the browser is
   signed in as the customer, and a bar across the top (ViewAsBar) lets the admin go back. While this is on:
   - Sign out never signs the customer out of their own devices: it returns to the admin instead (leaveViewAs).
   - Only THIS view-as session is revoked on the way back (signOut scope "local"), so the customer's real sessions are untouched.
   - The visit is not counted as a live visitor (livePresence.ts).
   The server side is POST /api/admin/view-as (server/viewAs.js): admins only, customers only, audited. */
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';

const API_BASE: string = (((import.meta as any).env?.VITE_API_BASE_URL as string | undefined) || '').replace(/\/$/, '');
const KEY = 'yn-view-as';
const EVT = 'yn-view-as-change';

export type ViewAsState = {
  admin: { access_token: string; refresh_token: string; user_id: string; email: string };
  target: { user_id: string; name: string; email: string };
  at: number;
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** The saved view-as state, or null when the admin is not using a customer account. Never throws. */
export function getViewAs(): ViewAsState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    if (!str(j?.admin?.access_token) || !str(j?.admin?.refresh_token) || !str(j?.target?.user_id)) return null;
    return {
      admin: { access_token: j.admin.access_token, refresh_token: j.admin.refresh_token, user_id: str(j.admin.user_id), email: str(j.admin.email) },
      target: { user_id: j.target.user_id, name: str(j.target.name), email: str(j.target.email) },
      at: Number(j.at) || 0,
    };
  } catch { return null; }
}
export const isViewAs = () => getViewAs() !== null;

function put(state: ViewAsState | null) {
  try {
    if (state) localStorage.setItem(KEY, JSON.stringify(state)); else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(EVT));
  } catch { /* storage blocked */ }
}

let cache: { raw: string | null; val: ViewAsState | null } = { raw: null, val: null };
function snapshot(): ViewAsState | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* ignore */ }
  if (raw !== cache.raw) cache = { raw, val: getViewAs() };   // same object until the stored value changes (required by useSyncExternalStore)
  return cache.val;
}
function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => { if (e.key === KEY || e.key === null) cb(); };   // another tab started / ended it
  window.addEventListener(EVT, cb);
  window.addEventListener('storage', onStorage);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener('storage', onStorage); };
}
/** React hook: the current view-as state, kept in sync across tabs. */
export const useViewAs = (): ViewAsState | null => useSyncExternalStore(subscribe, snapshot, () => null);

/** Sign in as a customer (admin only). Resolves once the browser holds the customer's session; the caller should then reload the app (location.assign('/')). */
export async function startViewAs(target: { user_id: string; name?: string | null; email?: string | null }): Promise<void> {
  if (getViewAs()) throw new Error('You are already using a customer account. Go back to admin first.');
  const { data: cur } = await supabase.auth.getSession();
  const adminSession = cur.session;
  if (!adminSession) throw new Error('Please sign in again.');

  const r = await fetch(API_BASE + '/api/admin/view-as', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adminSession.access_token },
    body: JSON.stringify({ user_id: target.user_id }),
  });
  const j = await r.json().catch(() => ({} as any));
  if (!r.ok || !j?.token_hash) throw new Error(j?.error || 'Could not open this customer account.');

  // Save the way back BEFORE switching, so a crash half-way never strands the admin.
  const saved: ViewAsState = {
    admin: { access_token: adminSession.access_token, refresh_token: adminSession.refresh_token, user_id: adminSession.user.id, email: adminSession.user.email || '' },
    target: { user_id: target.user_id, name: str(j.name) || str(target.name), email: str(j.email) || str(target.email) },
    at: Date.now(),
  };
  put(saved);

  const { data, error } = await supabase.auth.verifyOtp({ token_hash: j.token_hash, type: j.type === 'email' ? 'email' : 'magiclink' });
  if (error || !data?.session || data.session.user.id !== target.user_id) {
    put(null);
    // If something went wrong after the session switched, put the admin back.
    if (data?.session && data.session.user.id !== adminSession.user.id) {
      try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
      try { await supabase.auth.setSession({ access_token: saved.admin.access_token, refresh_token: saved.admin.refresh_token }); } catch { /* ignore */ }
    }
    throw new Error(error?.message || 'Could not sign in to this customer account.');
  }
}

/** Go back to the admin's own login. Resolves true when the admin session is restored, false when it could not be (the caller sends them to /login). */
export async function endViewAs(): Promise<boolean> {
  const s = getViewAs();
  if (!s) return true;
  // Revoke only this view-as session on the server; scope "local" leaves the customer's own devices signed in.
  try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
  let ok = false;
  try {
    const { data, error } = await supabase.auth.setSession({ access_token: s.admin.access_token, refresh_token: s.admin.refresh_token });
    ok = !error && !!data.session && (!s.admin.user_id || data.session.user.id === s.admin.user_id);
  } catch { ok = false; }
  if (!ok) { try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignore */ } }
  put(null);
  return ok;
}

/** "Back to admin" button and Log out buttons: leaves the customer account and reloads into the right place. Returns false when not in view-as (the caller signs out normally). */
export async function leaveViewAs(): Promise<boolean> {
  if (!isViewAs()) return false;
  const ok = await endViewAs();
  window.location.assign(ok ? '/admin/customers' : '/login');
  return true;
}
