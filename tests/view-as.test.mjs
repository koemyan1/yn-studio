import test from 'node:test';
import assert from 'node:assert/strict';
import { createViewAs } from '../server/viewAs.js';

const ADMIN = { id: '11111111-1111-4111-8111-111111111111', email: 'boss@example.com' };
const CUSTOMER = '22222222-2222-4222-8222-222222222222';
const OTHER_ADMIN = '33333333-3333-4333-8333-333333333333';

function fakeRes() {
  const r = { statusCode: 0, headers: {}, body: null, headersSent: false };
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v; };
  r.end = s => { r.body = JSON.parse(s); r.headersSent = true; };
  return r;
}
const jsonRes = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

function setup({ profile = { role: 'customer', name: 'Sokha', email: 'p@example.com' }, authUser = { id: CUSTOMER, email: 'sokha@example.com' }, link = { hashed_token: 'HASH123', verification_type: 'magiclink', action_link: 'https://x/verify?token=SECRET' } } = {}) {
  const calls = { fetch: [], sb: [], log: [] };
  const sb = async q => { calls.sb.push(q); return profile ? [profile] : []; };
  const fetchImpl = async (url, init = {}) => {
    calls.fetch.push({ url, init });
    if (url.includes('/auth/v1/admin/users/')) return authUser ? jsonRes(200, authUser) : jsonRes(404, {});
    if (url.endsWith('/auth/v1/admin/generate_link')) return link ? jsonRes(200, link) : jsonRes(500, {});
    throw new Error('unexpected ' + url);
  };
  const store = { log: e => calls.log.push(e) };
  const quiet = { info() {}, error() {} };
  const { handler } = createViewAs({ url: 'https://proj.supabase.co/', serviceKey: 'SERVICE', sb, store, fetchImpl, log: quiet });
  const call = async (body, admin = ADMIN) => { const res = fakeRes(); await handler({ admin, body, method: 'POST', sec: { ip: '203.0.113.9' }, headers: { 'user-agent': 'test' } }, res); return res; };
  return { call, calls };
}

test('returns a one-time token for a customer and audits it', async () => {
  const { call, calls } = setup();
  const res = await call({ user_id: CUSTOMER });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.token_hash, 'HASH123');
  assert.equal(res.body.type, 'magiclink');
  assert.equal(res.body.email, 'sokha@example.com');
  assert.equal(res.body.name, 'Sokha');
  assert.equal(res.headers['cache-control'], 'no-store');
  // never hands the browser the clickable link or the service key
  assert.ok(!JSON.stringify(res.body).includes('SECRET'));
  assert.ok(!JSON.stringify(res.body).includes('SERVICE'));
  // the sign-in email is read from the auth user, not trusted from the profile row
  const gen = calls.fetch.find(c => c.url.endsWith('/generate_link'));
  assert.deepEqual(JSON.parse(gen.init.body), { type: 'magiclink', email: 'sokha@example.com' });
  assert.equal(gen.init.headers.Authorization, 'Bearer SERVICE');
  assert.equal(calls.log.length, 1);
  assert.equal(calls.log[0].type, 'admin_action');
  assert.equal(calls.log[0].action, 'view_as_customer');
  assert.equal(calls.log[0].userId, ADMIN.id);
  assert.equal(calls.log[0].details.target, CUSTOMER);
});

test('refuses to open another admin account', async () => {
  const { call, calls } = setup({ profile: { role: 'admin', name: 'Other', email: 'a@example.com' } });
  const res = await call({ user_id: OTHER_ADMIN });
  assert.equal(res.statusCode, 403);
  assert.equal(calls.fetch.length, 0);       // no token was even requested
  assert.equal(calls.log.length, 0);
});

test('refuses your own account, bad ids and a missing caller', async () => {
  const { call, calls } = setup();
  assert.equal((await call({ user_id: ADMIN.id })).statusCode, 400);
  assert.equal((await call({ user_id: 'not-a-uuid' })).statusCode, 400);
  assert.equal((await call({ user_id: `${CUSTOMER}&role=eq.admin` })).statusCode, 400);   // no query-string smuggling into the REST call
  assert.equal((await call({})).statusCode, 400);
  assert.equal((await call({ user_id: CUSTOMER }, null)).statusCode, 401);
  assert.equal(calls.fetch.length, 0);
});

test('unknown customer, no email, and upstream failures give clear errors and no token', async () => {
  assert.equal((await setup({ profile: null }).call({ user_id: CUSTOMER })).statusCode, 404);
  assert.equal((await setup({ authUser: null }).call({ user_id: CUSTOMER })).statusCode, 404);
  assert.equal((await setup({ authUser: { id: CUSTOMER, email: '' } }).call({ user_id: CUSTOMER })).statusCode, 400);
  const bad = await setup({ link: null }).call({ user_id: CUSTOMER });
  assert.equal(bad.statusCode, 502);
  assert.ok(!('token_hash' in bad.body));
  const odd = await setup({ link: { hashed_token: 'x', verification_type: 'recovery' } }).call({ user_id: CUSTOMER });   // only sign-in token types are accepted
  assert.equal(odd.statusCode, 502);
});

test('accepts the nested properties shape some Supabase versions return', async () => {
  const res = await setup({ link: { properties: { hashed_token: 'NEST', verification_type: 'magiclink' } } }).call({ user_id: CUSTOMER });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.token_hash, 'NEST');
});

test('says what is missing when the service key is not configured', async () => {
  const { handler } = createViewAs({ url: 'https://proj.supabase.co', serviceKey: '', sb: async () => [], store: null, fetchImpl: async () => { throw new Error('no'); }, log: { info() {}, error() {} } });
  const res = fakeRes();
  await handler({ admin: ADMIN, body: { user_id: CUSTOMER }, headers: {} }, res);
  assert.equal(res.statusCode, 503);
});
