// T16 — License server check: runs the real Cloudflare Worker against an in-memory KV.
// Covers: issue → bind (name+email+device) → 2nd device ok → 3rd device refused → other person refused →
// copied session detected → auto-lock after 3 alerts → admin unlock/reset/lock, bad admin key, token signature.
import worker from '../server/license-worker/src/worker.js';
import { normCode, verifyToken, getSigningKeys } from '../server/license-worker/src/license.js';

class MemKV {
  constructor() { this.m = new Map(); }
  async get(k, type) { const v = this.m.get(k); if (v == null) return null; return type === 'json' ? JSON.parse(v) : v; }
  async put(k, v) { this.m.set(k, String(v)); }
  async list({ prefix = '' } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; }
}
const env = { LICENSES: new MemKV(), ADMIN_KEY: 'test-admin-key-0123456789', ALLOWED_ORIGINS: 'https://example.github.io' };
let ipN = 0;
async function call(path, body, { admin, ip } = {}) {
  const headers = { 'content-type': 'application/json', origin: 'https://example.github.io', 'cf-connecting-ip': ip || `10.0.0.${(ipN++ % 200) + 1}` };
  if (admin) headers.authorization = `Bearer ${admin}`;
  const res = await worker.fetch(new Request('https://lic.test' + path, { method: 'POST', headers, body: JSON.stringify(body || {}) }), env);
  return { status: res.status, cors: res.headers.get('access-control-allow-origin'), ...(await res.json()) };
}
let fails = 0;
const ok = (cond, msg) => { console.log(`  [${cond ? 'OK  ' : 'FAIL'}] ${msg}`); if (!cond) fails++; };

const A = 'test-admin-key-0123456789';
const fpA = 'a'.repeat(48), fpB = 'b'.repeat(48), fpC = 'c'.repeat(48);
const devA = '1'.repeat(32), devB = '2'.repeat(32), devC = '3'.repeat(32);

const bad = await call('/api/admin/issue', { count: 1 }, { admin: 'wrong-key-xxxxxxxxxxxx' });
ok(bad.status === 401, 'wrong admin key refused');
const iss = await call('/api/admin/issue', { count: 2, maxDevices: 2, label: 'test' }, { admin: A });
ok(iss.codes && iss.codes.length === 2 && iss.codes.every(c => normCode(c) === c), `issued 2 codes (${iss.codes && iss.codes[0]})`);
const code = iss.codes[0];
const me = { code: code.toLowerCase().replace(/-/g, ' '), name: 'Nguyễn Văn  A', email: 'A@Example.com' };

const r1 = await call('/api/activate', { ...me, deviceId: devA, fp: fpA });
ok(r1.status === 200 && r1.token && r1.pub, 'first activation binds the person + device A (code typed loosely)');
ok(r1.cors === 'https://example.github.io', 'CORS allowed for the app origin');
const keys = await getSigningKeys(env.LICENSES);
const claims = await verifyToken(keys.pubKey, r1.token);
ok(claims && claims.c === code && claims.d === devA && claims.f === fpA, 'session token signature + claims valid');
const forged = r1.token.slice(0, -4) + (r1.token.endsWith('AAAA') ? 'BBBB' : 'AAAA');
ok(!(await verifyToken(keys.pubKey, forged)), 'tampered token rejected');

const r1b = await call('/api/activate', { ...me, name: 'nguyen van a', deviceId: devA, fp: fpA });
ok(r1b.status === 200, 'same person, same device again (no accents, other case/spaces) → ok');
const r2 = await call('/api/activate', { ...me, deviceId: devB, fp: fpB });
ok(r2.status === 200, 'same person on device B (limit 2) → ok');
const r3 = await call('/api/activate', { ...me, deviceId: devC, fp: fpC });
ok(r3.status === 403 && r3.error === 'too_many_devices', 'device C refused: too_many_devices (alert 1)');
const r4 = await call('/api/activate', { code, name: 'Tran B', email: 'b@example.com', deviceId: devC, fp: fpC });
ok(r4.status === 403 && r4.error === 'other_person', 'another person refused: other_person (alert 2)');

const c1 = await call('/api/check', { token: r1.token, fp: fpA });
ok(c1.status === 200 && c1.ok, 'heartbeat from the real device A → ok');
const c2 = await call('/api/check', { token: r1.token, fp: fpC });
ok(c2.status === 403 && c2.error === 'copied_session', 'token copied to another machine → copied_session (alert 3)');
const g1 = await call('/api/admin/get', { code }, { admin: A });
ok(g1.code.status === 'locked' && g1.code.lockReason === 'auto' && g1.code.alerts === 3, 'code auto-locked after 3 alerts');
const c3 = await call('/api/check', { token: r1.token, fp: fpA });
ok(c3.status === 403 && c3.error === 'locked', 'locked code logs the real device out too');
const r5 = await call('/api/activate', { ...me, deviceId: devA, fp: fpA });
ok(r5.status === 403 && r5.error === 'locked', 'activation refused while locked');
ok(g1.code.events.some(e => e.type === 'other_person' && e.triedEmail === 'b@example.com'), 'admin log shows who tried the code');

await call('/api/admin/unlock', { code }, { admin: A });
const r6 = await call('/api/activate', { ...me, deviceId: devA, fp: fpA });
ok(r6.status === 200, 'admin unlock → owner can use it again');
await call('/api/admin/remove_device', { code, device: devB }, { admin: A });
const r7 = await call('/api/activate', { ...me, deviceId: devC, fp: fpC });
ok(r7.status === 200, 'admin removes device B → a new device fits');
await call('/api/admin/lock', { code, reason: 'test' }, { admin: A });
const c4 = await call('/api/check', { token: r6.token, fp: fpA });
ok(c4.status === 403 && c4.error === 'locked', 'admin lock takes effect on next check');
await call('/api/admin/reset', { code }, { admin: A });
const r8 = await call('/api/activate', { code, name: 'Tran B', email: 'b@example.com', deviceId: devC, fp: fpC });
ok(r8.status === 200, 'admin reset → code can be given to a new buyer');
const c5 = await call('/api/check', { token: r6.token, fp: fpA });
ok(c5.status === 403, 'old owner logged out after reset');

const unk = await call('/api/activate', { code: 'AOS-2222-3333-4444', name: 'x', email: 'x@y.zz', deviceId: devA, fp: fpA });
ok(unk.status === 404 && unk.error === 'unknown_code', 'unknown code refused');
let limited = false;
for (let i = 0; i < 25; i++) { const r = await call('/api/activate', { code: 'AOS-2222-3333-4444' }, { ip: '9.9.9.9' }); if (r.status === 429) { limited = true; break; } }
ok(limited, 'guessing codes from one IP is rate-limited');
const list = await call('/api/admin/list', {}, { admin: A });
ok(Array.isArray(list.codes) && list.codes.length === 2, 'admin list shows all codes');
const page = await worker.fetch(new Request('https://lic.test/admin'), env);
const html = await page.text();
ok(page.status === 200 && html.includes('Quản lý mã') && !/innerHTML/.test(html), 'admin page served (no innerHTML with buyer text)');

// the one-file version for the Cloudflare dashboard must match src/ and work the same
{
  const fs = await import('node:fs');
  const d = new URL('../server/license-worker/', import.meta.url);
  const before = fs.readFileSync(new URL('worker.single.js', d), 'utf8');
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, [new URL('build-single.mjs', d).pathname], { stdio: 'ignore' });
  const after = fs.readFileSync(new URL('worker.single.js', d), 'utf8');
  ok(before === after, 'worker.single.js is up to date with src/ (run build-single.mjs after edits)');
  const single = (await import('../server/license-worker/worker.single.js')).default;
  const env2 = { LICENSES: new MemKV(), ADMIN_KEY: A };
  const h = { 'content-type': 'application/json', authorization: `Bearer ${A}` };
  const is2 = await (await single.fetch(new Request('https://x/api/admin/issue', { method: 'POST', headers: h, body: '{"count":1}' }), env2)).json();
  const ac2 = await single.fetch(new Request('https://x/api/activate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: is2.codes[0], name: 'A', email: 'a@b.cc', deviceId: devA, fp: fpA }) }), env2);
  ok(ac2.status === 200, 'one-file worker: issue + activate work');
}

if (fails) { console.error(`✗ license check: ${fails} failed`); process.exit(1); }
console.log('✓ license OK — bind person+device, device limit, other person, copied session, auto-lock, admin lock/unlock/reset');
