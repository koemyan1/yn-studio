// Admin "use customer account" (view-as).
//
// POST /api/admin/view-as  { user_id }  ->  { ok, token_hash, type, email, name }
//
// Mounted under /api/admin, so the default-deny check in index.js has already confirmed the caller is a signed-in admin
// (profiles.role = 'admin') and put them on req.admin. This handler never sends an email and never returns a password or a
// session: it asks Supabase for a one-time sign-in token for the customer. The browser then trades that token for a real
// session with supabase.auth.verifyOtp({ token_hash, type }). The token works once and expires with the project's OTP expiry.
//
// Rules: only plain customers can be opened (never an admin account, never yourself), and every use is written to the
// security event log (type admin_action / action view_as_customer) and to the server log.
import crypto from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OK_TYPES = new Set(['magiclink', 'email']);

function send(res, status, body) {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function createViewAs({ url, serviceKey, sb, store, fetchImpl = globalThis.fetch, log = console }) {
  const base = String(url || '').replace(/\/$/, '');
  const authHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };

  async function handler(req, res) {
    const admin = req.admin;
    if (!admin?.id) return send(res, 401, { error: 'Sign in required.' });
    if (!base || !serviceKey) return send(res, 503, { error: 'This needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server.' });

    const targetId = String(req.body?.user_id || '').trim();
    if (!UUID.test(targetId)) return send(res, 400, { error: 'Choose a customer.' });
    if (targetId.toLowerCase() === String(admin.id).toLowerCase()) return send(res, 400, { error: 'That is your own account.' });

    try {
      // 1. Must be a customer. Never open an admin account (that would be a way to hide who did something).
      const profile = (await sb(`profiles?user_id=eq.${encodeURIComponent(targetId)}&select=role,name,email&limit=1`))?.[0];
      if (!profile) return send(res, 404, { error: 'Customer not found.' });
      if (profile.role === 'admin') return send(res, 403, { error: 'Admin accounts cannot be opened this way.' });

      // 2. The sign-in email comes from the auth user itself, not from the editable profile row.
      const ur = await fetchImpl(`${base}/auth/v1/admin/users/${encodeURIComponent(targetId)}`, { headers: authHeaders });
      if (ur.status === 404) return send(res, 404, { error: 'This customer has no sign-in account.' });
      if (!ur.ok) throw new Error(`auth user lookup ${ur.status}`);
      const authUser = await ur.json();
      const email = String(authUser?.email || '').trim();
      if (!email) return send(res, 400, { error: 'This customer has no email address, so their account cannot be opened.' });

      // 3. One-time token. generate_link does NOT send an email.
      const gr = await fetchImpl(`${base}/auth/v1/admin/generate_link`, { method: 'POST', headers: authHeaders, body: JSON.stringify({ type: 'magiclink', email }) });
      if (!gr.ok) throw new Error(`generate_link ${gr.status}`);
      const g = await gr.json();
      const tokenHash = g?.hashed_token || g?.properties?.hashed_token;
      const type = g?.verification_type || g?.properties?.verification_type || 'magiclink';
      if (!tokenHash || !OK_TYPES.has(type)) throw new Error('generate_link returned no usable token');

      // 4. Audit trail.
      try { store?.log({ ip: req.sec?.ip, type: 'admin_action', severity: 'medium', action: 'view_as_customer', method: req.method, path: '/api/admin/view-as', ua: req.headers?.['user-agent'], userId: admin.id, details: { target: targetId, targetEmail: email } }); } catch { /* never matters */ }
      log.info?.(`[view-as] admin ${String(admin.id).slice(0, 8)} opened customer ${targetId.slice(0, 8)} (${crypto.createHash('sha256').update(email).digest('hex').slice(0, 8)})`);

      return send(res, 200, { ok: true, token_hash: tokenHash, type, email, name: profile.name || '' });
    } catch (e) {
      log.error?.('[view-as] failed', e?.message || e);
      return send(res, 502, { error: 'Could not open this customer account. Check the server log.' });
    }
  }

  return { handler };
}
