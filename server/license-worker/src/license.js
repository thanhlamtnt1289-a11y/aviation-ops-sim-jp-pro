// License core for Aviation Ops Sim JP Pro — pure logic, no Cloudflare APIs (tested in Node by scripts/check_license.mjs).
//
// One access code = one person. On first use the code is bound to the name + email typed by the buyer and to the
// device (random device id + hardware fingerprint). Afterwards:
//   • another name/email tries the code            → refused + alert "other_person"
//   • a new device beyond the code's device limit   → refused + alert "too_many_devices"
//   • a session token copied to another device      → refused + alert "copied_session"
//   • after AUTO_LOCK_ALERTS alerts the code locks itself; the owner (admin) can also lock / unlock / reset.
// Sessions are short ES256 tokens signed by the server; the app re-checks online so a lock takes effect quickly.

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
export const DEFAULTS = { maxDevices: 2, autoLockAlerts: 3, sessionDays: 7, maxEvents: 60 };

const enc = new TextEncoder();

export function normCode(code) {
  const raw = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = raw.startsWith('AOS') ? raw.slice(3) : raw;
  if (body.length !== 12) return null;
  for (const ch of body) if (!CODE_ALPHABET.includes(ch)) return null;
  return `AOS-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

export function newCode(cryptoObj = globalThis.crypto) {
  const b = new Uint8Array(12);
  cryptoObj.getRandomValues(b);
  let s = '';
  for (const x of b) s += CODE_ALPHABET[x % CODE_ALPHABET.length];
  return `AOS-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

// Name match ignores case, extra spaces and Vietnamese accents ("Nguyễn Văn A" = "nguyen van a").
export function normName(n) {
  return String(n || '').normalize('NFKC').toLowerCase().replace(/đ/g, 'd')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .trim().replace(/\s+/g, ' ').slice(0, 80);
}
export function normEmail(e) {
  return String(e || '').normalize('NFKC').trim().toLowerCase().slice(0, 120);
}
export function validEmail(e) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

function b64url(bytes) {
  let s = '';
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

export async function sha256Hex(text) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(String(text)));
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// ---------------- signing key (generated once, kept in KV) ----------------
export async function getSigningKeys(kv) {
  let stored = await kv.get('meta:signingKey', 'json');
  if (!stored) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    stored = {
      priv: await crypto.subtle.exportKey('jwk', pair.privateKey),
      pub: await crypto.subtle.exportKey('jwk', pair.publicKey),
      createdAt: Date.now()
    };
    await kv.put('meta:signingKey', JSON.stringify(stored));
  }
  const priv = await crypto.subtle.importKey('jwk', stored.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const pubKey = await crypto.subtle.importKey('jwk', stored.pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const pubJwk = { kty: stored.pub.kty, crv: stored.pub.crv, x: stored.pub.x, y: stored.pub.y };
  return { priv, pubKey, pubJwk };
}

export async function signToken(keys, payload) {
  const head = b64url(enc.encode(JSON.stringify({ alg: 'ES256', typ: 'JWT' })));
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.priv, enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

export async function verifyToken(pubKey, token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  try {
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, b64urlDecode(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    return JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
  } catch {
    return null;
  }
}

// ---------------- records ----------------
export function newRecord(code, opts = {}) {
  return {
    code,
    label: String(opts.label || '').slice(0, 80),
    status: 'active',
    maxDevices: Math.max(1, Math.min(10, Number(opts.maxDevices) || DEFAULTS.maxDevices)),
    createdAt: Date.now(),
    owner: null, // { name, email, nameKey, emailKey, boundAt }
    devices: [], // { id, fp, ua, firstSeen, lastSeen, country }
    alerts: 0,
    lockReason: '',
    events: []
  };
}

export function addEvent(rec, type, detail = {}) {
  rec.events.unshift({ t: Date.now(), type, ...detail });
  if (rec.events.length > DEFAULTS.maxEvents) rec.events.length = DEFAULTS.maxEvents;
}

function raiseAlert(rec, type, detail, cfg) {
  rec.alerts += 1;
  addEvent(rec, type, detail);
  if (rec.status === 'active' && rec.alerts >= cfg.autoLockAlerts) {
    rec.status = 'locked';
    rec.lockReason = 'auto';
    addEvent(rec, 'auto_locked', { alerts: rec.alerts });
  }
}

/**
 * Activation: bind or match person + device.
 * input: { name, email, deviceId, fp, ua, country, ip }
 * returns { ok, reason?, rec } — rec is mutated and must be saved.
 */
export function activate(rec, input, cfg = DEFAULTS) {
  const nameKey = normName(input.name);
  const emailKey = normEmail(input.email);
  const deviceId = String(input.deviceId || '').slice(0, 64);
  const fp = String(input.fp || '').slice(0, 64);
  const where = { country: input.country || '', ua: String(input.ua || '').slice(0, 160), device: deviceId.slice(0, 8) };
  if (!nameKey || !validEmail(emailKey) || deviceId.length < 16 || fp.length < 16) return { ok: false, reason: 'bad_input', rec };
  if (rec.status !== 'active') {
    addEvent(rec, 'refused_locked', where);
    return { ok: false, reason: 'locked', rec };
  }
  if (!rec.owner) {
    rec.owner = { name: String(input.name).trim().slice(0, 80), email: emailKey, nameKey, emailKey, boundAt: Date.now() };
    addEvent(rec, 'bound', { ...where, name: rec.owner.name });
  } else if (rec.owner.emailKey !== emailKey || rec.owner.nameKey !== nameKey) {
    raiseAlert(rec, 'other_person', { ...where, triedName: String(input.name).trim().slice(0, 80), triedEmail: emailKey }, cfg);
    return { ok: false, reason: 'other_person', rec };
  }
  const now = Date.now();
  let dev = rec.devices.find(d => d.id === deviceId);
  if (dev && dev.fp !== fp) {
    // same device id but different hardware → the browser data was copied to another machine
    raiseAlert(rec, 'copied_session', { ...where }, cfg);
    return { ok: false, reason: 'copied_session', rec };
  }
  if (!dev) {
    if (rec.devices.length >= rec.maxDevices) {
      raiseAlert(rec, 'too_many_devices', { ...where, limit: rec.maxDevices }, cfg);
      return { ok: false, reason: 'too_many_devices', rec };
    }
    dev = { id: deviceId, fp, ua: where.ua, firstSeen: now, lastSeen: now, country: where.country };
    rec.devices.push(dev);
    addEvent(rec, 'new_device', where);
  }
  dev.lastSeen = now;
  dev.ua = where.ua || dev.ua;
  dev.country = where.country || dev.country;
  return { ok: true, rec };
}

/** Periodic check of a session token (already signature-verified) against the record. */
export function checkSession(rec, claims, input, cfg = DEFAULTS) {
  if (!rec) return { ok: false, reason: 'unknown_code' };
  if (rec.status !== 'active') return { ok: false, reason: 'locked' };
  const dev = rec.devices.find(d => d.id === claims.d);
  if (!dev) return { ok: false, reason: 'device_removed' };
  if (!rec.owner || rec.owner.emailKey !== claims.e) return { ok: false, reason: 'reset' };
  const fp = String(input.fp || '');
  if (dev.fp !== fp || claims.f !== fp) {
    raiseAlert(rec, 'copied_session', { device: String(claims.d).slice(0, 8), country: input.country || '', ua: String(input.ua || '').slice(0, 160) }, cfg);
    return { ok: false, reason: 'copied_session', changed: true };
  }
  dev.lastSeen = Date.now();
  return { ok: true };
}

export function sessionClaims(rec, deviceId, fp, cfg = DEFAULTS) {
  const now = Math.floor(Date.now() / 1000);
  return { c: rec.code, n: rec.owner.name, e: rec.owner.emailKey, d: deviceId, f: fp, iat: now, exp: now + cfg.sessionDays * 86400 };
}

/** What the admin page shows (email kept, fingerprints shortened). */
export function publicView(rec) {
  return {
    code: rec.code,
    label: rec.label,
    status: rec.status,
    lockReason: rec.lockReason,
    maxDevices: rec.maxDevices,
    createdAt: rec.createdAt,
    owner: rec.owner ? { name: rec.owner.name, email: rec.owner.email, boundAt: rec.owner.boundAt } : null,
    devices: rec.devices.map(d => ({ id: d.id.slice(0, 8), ua: d.ua, firstSeen: d.firstSeen, lastSeen: d.lastSeen, country: d.country })),
    alerts: rec.alerts,
    events: rec.events.slice(0, 30)
  };
}
