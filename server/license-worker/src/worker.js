// Cloudflare Worker: license server for Aviation Ops Sim JP Pro.
// Bindings (wrangler.toml / dashboard):
//   LICENSES        KV namespace (codes, signing key, rate limits)
//   ADMIN_KEY       secret — long random password for the admin page
//   ALLOWED_ORIGINS plain text — comma list of app origins allowed to call /api (e.g. https://<user>.github.io)
// Routes:
//   GET  /api/pubkey                 → public key the app uses to verify session tokens offline
//   POST /api/activate               → { code, name, email, deviceId, fp } → { token } or { error }
//   POST /api/check                  → { token, fp } → { ok } or { error }   (app calls on start + every 30 min)
//   GET  /admin                      → admin page (enter ADMIN_KEY there)
//   POST /api/admin/{issue,list,get,lock,unlock,reset,set,remove_device}  (Authorization: Bearer ADMIN_KEY)
import {
  DEFAULTS, normCode, newCode, newRecord, addEvent, activate, checkSession, sessionClaims,
  getSigningKeys, signToken, verifyToken, publicView
} from './license.js';
import { ADMIN_HTML } from './adminPage.js';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

function corsHeaders(req, env) {
  const origin = req.headers.get('origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || origin === 'null';
  return ok ? {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization',
    'access-control-max-age': '86400',
    vary: 'origin'
  } : { vary: 'origin' };
}

function json(data, status, extra) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: { ...JSON_HEADERS, ...(extra || {}) } });
}

async function readJson(req) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > 8192) return null;
  try { return await req.json(); } catch { return null; }
}

function timingSafeEqual(a, b) {
  const x = String(a || ''), y = String(b || '');
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}

// at most `limit` hits per key per 10 minutes (KV TTL)
async function rateLimited(kv, key, limit) {
  const k = `rl:${key}`;
  const n = Number(await kv.get(k)) || 0;
  if (n >= limit) return true;
  await kv.put(k, String(n + 1), { expirationTtl: 600 });
  return false;
}

const loadRec = async (kv, code) => (code ? kv.get(`code:${code}`, 'json') : null);
const saveRec = (kv, rec) => kv.put(`code:${rec.code}`, JSON.stringify(rec));

async function handleActivate(req, env, cors) {
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  if (await rateLimited(env.LICENSES, `act:${ip}`, 20)) return json({ error: 'rate_limited' }, 429, cors);
  const body = await readJson(req);
  if (!body) return json({ error: 'bad_input' }, 400, cors);
  const code = normCode(body.code);
  const rec = await loadRec(env.LICENSES, code);
  if (!rec) return json({ error: 'unknown_code' }, 404, cors);
  const before = JSON.stringify(rec);
  const res = activate(rec, {
    name: body.name, email: body.email, deviceId: body.deviceId, fp: body.fp,
    ua: req.headers.get('user-agent'), country: (req.cf && req.cf.country) || ''
  });
  if (JSON.stringify(rec) !== before) await saveRec(env.LICENSES, rec);
  if (!res.ok) return json({ error: res.reason }, 403, cors);
  const keys = await getSigningKeys(env.LICENSES);
  const token = await signToken(keys, sessionClaims(rec, String(body.deviceId), String(body.fp)));
  return json({ token, name: rec.owner.name, pub: keys.pubJwk }, 200, cors);
}

async function handleCheck(req, env, cors) {
  const body = await readJson(req);
  if (!body) return json({ error: 'bad_input' }, 400, cors);
  const keys = await getSigningKeys(env.LICENSES);
  const claims = await verifyToken(keys.pubKey, body.token);
  if (!claims) return json({ error: 'bad_token' }, 403, cors);
  const rec = await loadRec(env.LICENSES, claims.c);
  const res = checkSession(rec, claims, { fp: body.fp, ua: req.headers.get('user-agent'), country: (req.cf && req.cf.country) || '' });
  if (!res.ok) {
    if (res.changed) await saveRec(env.LICENSES, rec);
    return json({ error: res.reason }, 403, cors);
  }
  // refresh lastSeen at most once per hour to save KV writes
  const dev = rec.devices.find(d => d.id === claims.d);
  if (dev && (!dev._savedAt || Date.now() - dev._savedAt > 3600e3)) { dev._savedAt = Date.now(); await saveRec(env.LICENSES, rec); }
  const fresh = (claims.exp - Date.now() / 1000) < 3 * 86400
    ? await signToken(keys, sessionClaims(rec, claims.d, claims.f))
    : null;
  return json({ ok: true, token: fresh }, 200, cors);
}

async function listAll(kv) {
  const out = [];
  let cursor;
  do {
    const page = await kv.list({ prefix: 'code:', cursor });
    for (const k of page.keys) {
      const rec = await kv.get(k.name, 'json');
      if (rec) out.push(publicView(rec));
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor && out.length < 2000);
  out.sort((a, b) => b.createdAt - a.createdAt);
  return out;
}

async function handleAdmin(req, env, action) {
  const auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  if (!env.ADMIN_KEY || String(env.ADMIN_KEY).length < 16) return json({ error: 'admin_key_not_set' }, 503);
  if (!timingSafeEqual(auth, env.ADMIN_KEY)) {
    if (await rateLimited(env.LICENSES, `admfail:${ip}`, 10)) return json({ error: 'rate_limited' }, 429);
    return json({ error: 'unauthorized' }, 401);
  }
  const kv = env.LICENSES;
  const body = (await readJson(req)) || {};
  if (action === 'issue') {
    const n = Math.max(1, Math.min(50, Number(body.count) || 1));
    const codes = [];
    for (let i = 0; i < n; i++) {
      let code;
      do { code = newCode(); } while (await kv.get(`code:${code}`));
      const rec = newRecord(code, { label: body.label, maxDevices: body.maxDevices });
      addEvent(rec, 'issued', { label: rec.label });
      await saveRec(kv, rec);
      codes.push(code);
    }
    return json({ codes });
  }
  if (action === 'list') return json({ codes: await listAll(kv) });
  const code = normCode(body.code);
  const rec = await loadRec(kv, code);
  if (!rec) return json({ error: 'unknown_code' }, 404);
  if (action === 'get') return json({ code: publicView(rec) });
  if (action === 'lock') { rec.status = 'locked'; rec.lockReason = String(body.reason || 'admin').slice(0, 120); addEvent(rec, 'admin_locked', { reason: rec.lockReason }); }
  else if (action === 'unlock') { rec.status = 'active'; rec.lockReason = ''; rec.alerts = 0; addEvent(rec, 'admin_unlocked'); }
  else if (action === 'reset') { rec.owner = null; rec.devices = []; rec.alerts = 0; rec.status = 'active'; rec.lockReason = ''; addEvent(rec, 'admin_reset'); }
  else if (action === 'set') {
    if (body.maxDevices != null) rec.maxDevices = Math.max(1, Math.min(10, Number(body.maxDevices) || DEFAULTS.maxDevices));
    if (body.label != null) rec.label = String(body.label).slice(0, 80);
    addEvent(rec, 'admin_set', { maxDevices: rec.maxDevices });
  } else if (action === 'remove_device') {
    const pre = String(body.device || '');
    rec.devices = rec.devices.filter(d => !(pre && d.id.startsWith(pre)));
    addEvent(rec, 'admin_removed_device', { device: pre.slice(0, 8) });
  } else return json({ error: 'unknown_action' }, 404);
  await saveRec(kv, rec);
  return json({ code: publicView(rec) });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (url.pathname === '/admin' && req.method === 'GET') {
        return new Response(ADMIN_HTML, {
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'x-robots-tag': 'noindex, nofollow',
            'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"
          }
        });
      }
      if (url.pathname === '/api/pubkey' && req.method === 'GET') {
        const keys = await getSigningKeys(env.LICENSES);
        return json({ pub: keys.pubJwk }, 200, cors);
      }
      if (url.pathname === '/api/activate' && req.method === 'POST') return await handleActivate(req, env, cors);
      if (url.pathname === '/api/check' && req.method === 'POST') return await handleCheck(req, env, cors);
      const m = url.pathname.match(/^\/api\/admin\/([a-z_]+)$/);
      if (m && req.method === 'POST') return await handleAdmin(req, env, m[1]);
      return json({ error: 'not_found' }, 404, cors);
    } catch (e) {
      return json({ error: 'server_error' }, 500, cors);
    }
  }
};
