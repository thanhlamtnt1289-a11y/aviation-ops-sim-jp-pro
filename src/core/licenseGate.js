// T16 — Cổng mã đăng nhập: mỗi mã gắn với 1 người (tên + email) và tối đa N máy.
// Không bật (LICENSE_API trống) → mở app như cũ.
// Đã kích hoạt → kiểm chữ ký phiên ngay trên máy (chạy được offline), rồi hỏi máy chủ mỗi 30 phút:
// mã bị khoá / máy bị gỡ / phiên bị chép sang máy khác → đăng xuất và hiện lại cổng.
import { t } from './state.js';
import { LICENSE_API, LICENSE_RECHECK_MS } from './licenseConfig.js';

const STORE = 'aos_lic_v1';
const DEV_KEY = 'aos_dev_id';
let session = null; // { token, pub, name, code }
let recheckTimer = null;

function b64urlDecode(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

function deviceId() {
  let id = '';
  try { id = localStorage.getItem(DEV_KEY) || ''; } catch {}
  if (id.length < 16) {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    id = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(DEV_KEY, id); } catch {}
  }
  return id;
}

// Hardware fingerprint: traits that stay the same on one device (browser updates, zoom, second monitor, travel to
// another time zone) but differ between most devices: GPU model, CPU cores, memory, touch points, platform.
// Copying the browser data to another machine changes it.
let fpCache = null;
export async function deviceFingerprint() {
  if (fpCache) return fpCache;
  let gpu = '';
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = ext ? `${gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)}|${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)}` : String(gl.getParameter(gl.RENDERER));
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  } catch {}
  const parts = [
    navigator.platform || '', navigator.hardwareConcurrency || 0, navigator.deviceMemory || 0,
    navigator.maxTouchPoints || 0, gpu
  ].join('§');
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts));
  fpCache = [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 48);
  return fpCache;
}

async function verifyLocal(sess, fp) {
  try {
    const [h, b, sig] = String(sess.token).split('.');
    const key = await crypto.subtle.importKey('jwk', { ...sess.pub, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64urlDecode(sig), new TextEncoder().encode(`${h}.${b}`));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(b)));
    if (claims.d !== deviceId() || claims.f !== fp) return null;
    if (claims.exp * 1000 < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

function loadSession() {
  try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { return null; }
}
function saveSession(s) {
  try { if (s) localStorage.setItem(STORE, JSON.stringify(s)); else localStorage.removeItem(STORE); } catch {}
}

async function post(path, body) {
  const r = await fetch(LICENSE_API.replace(/\/+$/, '') + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store'
  });
  const j = await r.json().catch(() => ({ error: 'server_error' }));
  return { status: r.status, ...j };
}

const REASONS = {
  unknown_code: ['コードが見つかりません。入力を確認してください。', 'Không tìm thấy mã. Bạn kiểm tra lại mã nhé.', 'Code not found. Please check it.'],
  bad_input: ['氏名・メール・コードをすべて正しく入力してください。', 'Bạn điền đủ họ tên, email đúng dạng và mã.', 'Please fill in name, a valid email and the code.'],
  locked: ['このコードはロックされています。販売者に連絡してください。', 'Mã này đã bị khoá. Bạn liên hệ người bán mã.', 'This code is locked. Please contact the seller.'],
  other_person: ['このコードは別の方に登録済みです。共有はできません。', 'Mã này đã đăng ký cho người khác, không dùng chung được.', 'This code is registered to someone else and cannot be shared.'],
  too_many_devices: ['登録できる端末数の上限です。販売者に端末の解除を依頼してください。', 'Mã đã dùng đủ số máy cho phép. Bạn nhờ người bán gỡ máy cũ.', 'Device limit reached. Ask the seller to remove an old device.'],
  copied_session: ['ログイン情報が別の端末にコピーされました。安全のため再ログインが必要です。', 'Phiên đăng nhập bị chép sang máy khác. Bạn đăng nhập lại nhé.', 'This login was copied to another device. Please sign in again.'],
  device_removed: ['この端末の登録は解除されました。', 'Máy này đã bị gỡ khỏi mã.', 'This device was removed from the code.'],
  reset: ['コードが初期化されました。再登録してください。', 'Mã đã được đặt lại. Bạn đăng nhập lại nhé.', 'The code was reset. Please sign in again.'],
  bad_token: ['ログインの有効期限が切れました。', 'Phiên đăng nhập đã hết hạn.', 'Your session has expired.'],
  rate_limited: ['試行回数が多すぎます。10分後にお試しください。', 'Thử quá nhiều lần. Bạn đợi 10 phút rồi thử lại.', 'Too many tries. Please wait 10 minutes.'],
  offline: ['初回登録にはインターネット接続が必要です。', 'Lần đầu kích hoạt cần có mạng.', 'First activation needs an internet connection.'],
  server_error: ['サーバーエラーです。しばらくしてお試しください。', 'Máy chủ đang lỗi, bạn thử lại sau.', 'Server error. Please try again later.']
};
const reasonText = r => { const x = REASONS[r] || REASONS.server_error; return t(x[0], x[1], x[2]); };

function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  if (text != null) e.textContent = text;
  return e;
}

function showGate(message) {
  return new Promise(resolve => {
    document.querySelectorAll('.lic-gate').forEach(n => n.remove());
    const wrap = el('div', { class: 'lic-gate', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'lic-title' });
    const card = el('form', { class: 'lic-card', novalidate: '' });
    card.append(el('div', { class: 'lic-brand' }, 'Aviation Ops Sim JP Pro'));
    card.append(el('h2', { id: 'lic-title' }, t('ライセンス登録', 'Kích hoạt mã đăng nhập', 'Activate your access code')));
    card.append(el('p', { class: 'lic-sub' }, t('コードは購入者本人と端末に紐づきます。', 'Mã gắn với tên, email của bạn và máy này.', 'The code is tied to your name, email and this device.')));
    const field = (id, label, type, ac, ph) => {
      const l = el('label', { for: id }, label);
      const i = el('input', { id, type, autocomplete: ac, placeholder: ph || '', required: '' });
      card.append(l, i);
      return i;
    };
    const name = field('lic-name', t('氏名', 'Họ và tên', 'Full name'), 'text', 'name');
    const email = field('lic-email', t('メールアドレス', 'Email', 'Email'), 'email', 'email', 'name@example.com');
    const code = field('lic-code', t('コード', 'Mã đăng nhập', 'Access code'), 'text', 'off', 'AOS-XXXX-XXXX-XXXX');
    code.setAttribute('autocapitalize', 'characters');
    code.setAttribute('spellcheck', 'false');
    const err = el('p', { class: 'lic-err', role: 'alert' }, message || '');
    const btn = el('button', { type: 'submit', class: 'lic-btn' }, t('登録して開始', 'Kích hoạt và vào app', 'Activate and start'));
    card.append(err, btn);
    card.append(el('p', { class: 'lic-note' }, t('同じコードを他人と共有すると自動でロックされます。', 'Dùng chung mã với người khác sẽ bị khoá tự động.', 'Sharing a code with others locks it automatically.')));
    card.addEventListener('submit', async ev => {
      ev.preventDefault();
      err.textContent = '';
      btn.disabled = true;
      try {
        const fp = await deviceFingerprint();
        const r = await post('/api/activate', { code: code.value, name: name.value, email: email.value, deviceId: deviceId(), fp });
        if (r.token && r.pub) {
          session = { token: r.token, pub: r.pub, name: r.name, code: String(code.value).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-4) };
          saveSession(session);
          wrap.remove();
          resolve(session);
          return;
        }
        err.textContent = reasonText(r.error);
      } catch {
        err.textContent = reasonText(navigator.onLine === false ? 'offline' : 'server_error');
      }
      btn.disabled = false;
    });
    wrap.append(card);
    document.body.append(wrap);
    setTimeout(() => name.focus(), 50);
  });
}

async function recheck() {
  if (!session || navigator.onLine === false) return;
  let r;
  try { r = await post('/api/check', { token: session.token, fp: await deviceFingerprint() }); } catch { return; } // offline → keep until expiry
  if (r.ok) {
    if (r.token) { session.token = r.token; saveSession(session); }
    return;
  }
  if (r.status === 403) {
    saveSession(null);
    session = null;
    await showGate(reasonText(r.error));
    window.dispatchEvent(new CustomEvent('aos-license-change'));
  }
}

/** Resolves once the user may use the app. */
export async function ensureLicense() {
  if (!LICENSE_API) return null;
  const fp = await deviceFingerprint();
  const stored = loadSession();
  if (stored && await verifyLocal(stored, fp)) {
    session = stored;
  } else {
    let why = '';
    if (stored) {
      saveSession(null);
      why = 'bad_token';
      // Let the server see it: a valid token from another machine is logged as "copied_session".
      try { const r = await post('/api/check', { token: stored.token, fp }); if (r.error) why = r.error === 'copied_session' ? 'copied_session' : why; } catch {}
    }
    session = await showGate(why ? reasonText(why) : '');
  }
  recheck();
  clearInterval(recheckTimer);
  recheckTimer = setInterval(recheck, LICENSE_RECHECK_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recheck(); });
  return session;
}

/** Short licensee label for the watermark, e.g. "Nguyen Van A · …K7Q2". */
export function licenseeLabel() {
  if (!session || !session.name) return '';
  return `${String(session.name).slice(0, 28)} · …${session.code || ''}`;
}
