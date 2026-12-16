// Mô hình hàng hoá cho bài xếp ULD (T18): thùng carton, thùng xốp, vali, kiện gỗ, tua-bin, mô tô, khuôn thép,
// cùng các loại đế kê và ván phân tải. Mọi mô hình nằm gọn trong đúng kích thước của bộ tính (core/uldBuild.js).
// Ký hiệu in trên thùng theo ISO 780 (mũi tên, cái ô, ly rượu…). Không dùng nhãn hiệu thật.
import * as THREE from 'three';
import { MeshBatch } from './meshBatch.js';
import { CARGO_TEMPLATES, SPREADER_TYPES } from '../data/uldBuildData.js';

const cm = v => v * 0.01;
const FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic UI",system-ui,sans-serif';

// ---------------------------------------------------------------- Vật liệu dùng chung
const mats = new Map();
function mat(key, make) { if (!mats.has(key)) mats.set(key, make()); return mats.get(key); }
const std = (rough, metal = 0) => mat(`vc_${rough}_${metal}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }));
const paint = () => mat('paint', () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.12 }));

// ---------------------------------------------------------------- Vẽ mặt thùng
const hex = c => '#' + c.toString(16).padStart(6, '0');
// Nhiễu giả ngẫu nhiên, luôn ra cùng một hình để ảnh không nhấp nháy giữa các lần dựng
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

const texCache = new Map();
// Một ảnh chứa 3 mặt: cạnh dài, cạnh ngắn, mặt trên. draw(ctx, face, w, h) vẽ theo đơn vị cm.
function boxSkin(key, l, w, h, px, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const W = l + w, H = h + w, k = px / Math.max(W, H);
  const c = document.createElement('canvas');
  c.width = Math.ceil(W * k); c.height = Math.ceil(H * k);
  const x = c.getContext('2d');
  const faces = { side: [0, 0, l, h], end: [l, 0, w, h], top: [0, h, l, w] };
  for (const [f, [fx, fy, fw, fh]] of Object.entries(faces)) {
    x.save(); x.scale(k, k); x.translate(fx, fy);
    x.beginPath(); x.rect(0, 0, fw, fh); x.clip();
    draw(x, f, fw, fh);
    x.restore();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const uvOf = ([fx, fy, fw, fh]) => (u, v) => [(fx + u * fw) / W, 1 - (fy + (1 - v) * fh) / H];
  const skin = { map, uv: Object.fromEntries(Object.entries(faces).map(([f, r]) => [f, uvOf(r)])) };
  texCache.set(key, skin);
  return skin;
}

function skinnedBox(skin, l, h, w, material) {
  const g = new THREE.BoxGeometry(cm(l), cm(h), cm(w)), uv = g.attributes.uv;
  ['end', 'end', 'top', 'top', 'side', 'side'].forEach((f, i) => {
    for (let v = i * 4; v < i * 4 + 4; v++) { const [a, b] = skin.uv[f](uv.getX(v), uv.getY(v)); uv.setXY(v, a, b); }
  });
  const m = new THREE.Mesh(g, material);
  m.castShadow = m.receiveShadow = true;
  m.position.y = cm(h) / 2;
  return m;
}

// Viền tối nhẹ quanh mép, để thùng trông có khối ngay cả khi xếp sát nhau
function edgeShade(x, w, h, a = 0.26, d = 2.6) {
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, 0, d, 0, 0, 0, d, h], [w, 0, w - d, 0, w - d, 0, d, h], [0, 0, 0, d, 0, 0, w, d], [0, h, 0, h - d, 0, h - d, w, d]]) {
    const g = x.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(40,24,8,${a})`); g.addColorStop(1, 'rgba(40,24,8,0)');
    x.fillStyle = g; x.fillRect(rx, ry, rw, rh);
  }
}

const ICON = {
  THIS_SIDE_UP(x, s) {
    x.fillRect(s * 0.08, s * 0.88, s * 0.84, s * 0.08);
    for (const c of [0.28, 0.72]) {
      x.fillRect(s * (c - 0.055), s * 0.34, s * 0.11, s * 0.46);
      x.beginPath(); x.moveTo(s * c, s * 0.04); x.lineTo(s * (c + 0.17), s * 0.38); x.lineTo(s * (c - 0.17), s * 0.38); x.closePath(); x.fill();
    }
  },
  KEEP_DRY(x, s) {
    x.beginPath(); x.arc(s * 0.5, s * 0.52, s * 0.38, Math.PI, 0); x.closePath(); x.fill();
    x.lineWidth = s * 0.06; x.beginPath(); x.moveTo(s * 0.5, s * 0.5); x.lineTo(s * 0.5, s * 0.84); x.arc(s * 0.42, s * 0.84, s * 0.08, 0, Math.PI); x.stroke();
    x.lineWidth = s * 0.045;
    for (const [a, b] of [[0.16, 0.02], [0.4, -0.02], [0.64, -0.02], [0.88, 0.02]]) { x.beginPath(); x.moveTo(s * a, s * (b + 0.02)); x.lineTo(s * (a - 0.05), s * (b + 0.12)); x.stroke(); }
  },
  FRAGILE(x, s) {
    x.beginPath(); x.moveTo(s * 0.24, s * 0.04); x.lineTo(s * 0.76, s * 0.04); x.quadraticCurveTo(s * 0.78, s * 0.5, s * 0.5, s * 0.56); x.quadraticCurveTo(s * 0.22, s * 0.5, s * 0.24, s * 0.04); x.fill();
    x.fillRect(s * 0.46, s * 0.52, s * 0.08, s * 0.34); x.fillRect(s * 0.28, s * 0.86, s * 0.44, s * 0.08);
    x.save(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = s * 0.045; x.beginPath(); x.moveTo(s * 0.56, s * 0.04); x.lineTo(s * 0.48, s * 0.18); x.lineTo(s * 0.58, s * 0.25); x.lineTo(s * 0.5, s * 0.4); x.stroke(); x.restore();
  },
  NO_TOP(x, s) {
    x.lineWidth = s * 0.06; x.strokeRect(s * 0.22, s * 0.56, s * 0.56, s * 0.36); x.fillRect(s * 0.28, s * 0.1, s * 0.44, s * 0.3);
    x.lineWidth = s * 0.08; x.beginPath(); x.moveTo(s * 0.1, s * 0.06); x.lineTo(s * 0.9, s * 0.48); x.moveTo(s * 0.9, s * 0.06); x.lineTo(s * 0.1, s * 0.48); x.stroke();
  },
  STACK_MAX_2(x, s) {
    x.lineWidth = s * 0.06; x.strokeRect(s * 0.22, s * 0.62, s * 0.56, s * 0.3); x.strokeRect(s * 0.22, s * 0.28, s * 0.56, s * 0.3);
    x.font = `800 ${s * 0.26}px ${FONT}`; x.textAlign = 'center'; x.fillText('2', s * 0.5, s * 0.52); x.textAlign = 'left';
  }
};
// Vẽ biểu tượng ra ảnh riêng rồi dán vào, để nét khoét (vết nứt của ly) không xoá mất nền thùng
function icon(x, id, px, py, s, color) {
  if (!ICON[id]) return;
  const c = document.createElement('canvas'), R = 96;
  c.width = R; c.height = R * 1.1;
  const q = c.getContext('2d');
  q.translate(0, R * 0.06); q.fillStyle = q.strokeStyle = color; q.lineCap = 'round';
  ICON[id](q, R);
  x.drawImage(c, px, py - s * 0.06, s, s * 1.1);
}
const text = (x, s, px, py, size, color, weight = 700, align = 'left', max) => { x.fillStyle = color; x.font = `${weight} ${size}px ${FONT}`; x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillText(s, px, py, max); x.textAlign = 'left'; };

function shippingLabel(x, px, py, w = 15, h = 10, kg = '') {
  x.fillStyle = '#fbfcfd'; x.fillRect(px, py, w, h);
  x.fillStyle = '#15202e'; x.fillRect(px, py, w, h * 0.2);
  text(x, 'NGO', px + w * 0.06, py + h * 0.48, h * 0.24, '#15202e', 800);
  text(x, kg, px + w * 0.94, py + h * 0.46, h * 0.18, '#15202e', 700, 'right');
  const r = rng(Math.round(px * 7 + w * 13));
  for (let i = px + w * 0.06; i < px + w * 0.93;) { const t = w * (0.008 + r() * 0.02); x.fillRect(i, py + h * 0.58, t, h * 0.32); i += t + w * (0.008 + r() * 0.016); }
}
function shockLabel(x, px, py, s = 7) {
  x.fillStyle = '#fff'; x.fillRect(px, py, s * 1.5, s);
  x.fillStyle = '#d21f26'; x.fillRect(px, py, s * 1.5, s * 0.34);
  x.fillStyle = '#e8ecf1'; x.beginPath(); x.ellipse(px + s * 0.75, py + s * 0.67, s * 0.46, s * 0.2, 0, 0, 7); x.fill();
  x.fillStyle = '#d21f26'; x.fillRect(px + s * 0.68, py + s * 0.5, s * 0.14, s * 0.34);
}
function marksRow(x, marks, px, py, s, color) {
  let i = 0;
  for (const m of marks) if (ICON[m]) icon(x, m, px + (i++) * s * 1.28, py, s, m === 'FRAGILE' || m === 'NO_TOP' ? '#b3141c' : color);
  return i;
}

// ---------------------------------------------------------------- Thùng carton
const CARTON_TEXT = { BOX_STD_28: ['自動車部品', 'AUTO PARTS'], BOX_APPAREL_14: ['衣料品', 'APPAREL'], BOX_PHARMA_18: ['医薬品', 'PHARMACEUTICALS'], BOX_FRAGILE_10: ['光学レンズ', 'OPTICAL LENS'] };
function carton(c) {
  const white = c.color > 0xe8e8e8, ink = white ? '#14557b' : '#4a2f14', base = hex(c.color);
  const skin = boxSkin('carton_' + c.tpl, c.lCm, c.wCm, c.hCm, 640, (x, f, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    const r = rng(c.lCm * 91 + c.hCm * 17 + f.length);
    for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '70,44,16'},${r() * 0.05})`; x.fillRect(r() * w, 0, 0.3 + r() * 1.4, h); }
    const tape = white ? 'rgba(214,224,232,.9)' : 'rgba(226,202,158,.82)';
    if (f === 'top') {
      x.fillStyle = 'rgba(40,24,8,.35)'; x.fillRect(0, h / 2 - 0.12, w, 0.24);
      x.fillStyle = tape; x.fillRect(0, h / 2 - 2.6, w, 5.2);
      x.fillStyle = 'rgba(255,255,255,.28)'; x.fillRect(0, h / 2 - 2.6, w, 0.5);
      if (c.marks.includes('FRAGILE')) { x.fillStyle = '#c4161f'; x.fillRect(w * 0.06, h * 0.1, w * 0.36, h * 0.22); text(x, 'FRAGILE', w * 0.24, h * 0.265, h * 0.15, '#fff', 800, 'center'); }
    } else {
      if (f === 'end') { x.fillStyle = tape; x.fillRect(w / 2 - 2.6, 0, 5.2, 7); }
      if (white) { x.fillStyle = '#1c7fb0'; x.fillRect(0, h * 0.3, w, h * 0.03); }
      const [ja, en] = CARTON_TEXT[c.tpl] || ['', ''], narrow = f === 'end';
      text(x, ja, 3.4, h * 0.24, h * 0.15, ink, 800, 'left', w * (narrow ? 0.4 : 0.5));
      if (!narrow) text(x, en, 3.4, h * 0.4, h * 0.085, ink, 700, 'left', w * 0.5);
      marksRow(x, c.marks, 3.4, h * 0.6, h * 0.28, ink);
      if (!narrow) { shippingLabel(x, w - 20, h * 0.1, 17, 11, c.wtKg + ' kg'); if (c.marks.includes('SHOCKWATCH')) shockLabel(x, w - 14.5, h * 0.66, 7.4); }
    }
    edgeShade(x, w, h);
  });
  return skinnedBox(skin, c.lCm, c.hCm, c.wCm, mat('carton_' + c.tpl, () => new THREE.MeshStandardMaterial({ map: skin.map, roughness: 0.82 })));
}

// ---------------------------------------------------------------- Thùng xốp hải sản
function foamBox(c) {
  const g = new THREE.Group(), lidH = 6;
  const draw = lid => (x, f, w, h) => {
    x.fillStyle = '#f3f7fa'; x.fillRect(0, 0, w, h);
    const r = rng(w * 31 + h); for (let i = 0; i < 420; i++) { x.fillStyle = `rgba(150,175,195,${r() * 0.16})`; x.beginPath(); x.arc(r() * w, r() * h, 0.25 + r() * 0.5, 0, 7); x.fill(); }
    if (!lid && f !== 'top') {
      x.fillStyle = '#1767a6'; x.fillRect(0, h * 0.16, w, h * 0.44);
      text(x, '鮮魚', 4, h * 0.5, h * 0.32, '#fff', 800);
      if (f === 'side') { text(x, 'FRESH FISH', 25, h * 0.37, h * 0.14, '#fff', 800); text(x, '要冷蔵 0–5℃', 25, h * 0.54, h * 0.12, '#d9ecfa', 600); }
      marksRow(x, ['THIS_SIDE_UP'], w - 11, h * 0.66, h * 0.28, '#1767a6');
    }
    if (lid && f === 'top') { x.strokeStyle = 'rgba(120,150,175,.4)'; x.lineWidth = 0.7; x.strokeRect(3, 3, w - 6, h - 6); x.fillStyle = 'rgba(190,214,232,.9)'; x.fillRect(w * 0.47, 0, 5, h); }
    edgeShade(x, w, h, 0.14, 2);
  };
  const b = boxSkin('foam_body', c.lCm - 2, c.wCm - 2, c.hCm - lidH, 512, draw(false)), t = boxSkin('foam_lid', c.lCm, c.wCm, lidH, 512, draw(true));
  const body = skinnedBox(b, c.lCm - 2, c.hCm - lidH, c.wCm - 2, mat('foam_b', () => new THREE.MeshStandardMaterial({ map: b.map, roughness: 0.9 })));
  const lid = skinnedBox(t, c.lCm, lidH, c.wCm, mat('foam_l', () => new THREE.MeshStandardMaterial({ map: t.map, roughness: 0.9 })));
  lid.position.y += cm(c.hCm - lidH);
  g.add(body, lid);
  return g;
}

// ---------------------------------------------------------------- Khối bo tròn (vali, hộp nhạc cụ)
const rounded = new Map();
function roundedSlab(l, h, w, r, bevel) {
  const key = [l, h, w, r, bevel].join();
  if (!rounded.has(key)) {
    const L = cm(l) / 2 - cm(bevel), W = cm(w) / 2 - cm(bevel), R = cm(r), s = new THREE.Shape();
    s.moveTo(-L + R, -W); s.lineTo(L - R, -W); s.quadraticCurveTo(L, -W, L, -W + R); s.lineTo(L, W - R); s.quadraticCurveTo(L, W, L - R, W);
    s.lineTo(-L + R, W); s.quadraticCurveTo(-L, W, -L, W - R); s.lineTo(-L, -W + R); s.quadraticCurveTo(-L, -W, -L + R, -W);
    const g = new THREE.ExtrudeGeometry(s, { depth: cm(h - bevel * 2), bevelEnabled: true, bevelThickness: cm(bevel), bevelSize: cm(bevel), bevelSegments: 3, curveSegments: 5 });
    g.rotateX(-Math.PI / 2); g.translate(0, cm(bevel), 0);
    rounded.set(key, g);
  }
  return rounded.get(key);
}

function suitcase(c, seed) {
  const colors = [0x2f6f9f, 0x7d2f3c, 0x3c4650, 0x2c6b58], b = new MeshBatch(), col = colors[seed % colors.length];
  const L = c.lCm, W = c.wCm, H = c.hCm, shellL = L - 5;
  b.add(roundedSlab(shellL, H, W, 7, 3), { x: cm(-2.5), color: col });
  for (let i = -3; i <= 3; i++) for (const y of [H + 0.1, -0.1 + 0.2]) if (y > 1) b.box(cm(shellL - 16), cm(0.7), cm(2.2), cm(-2.5), cm(y - 0.35), cm(i * W / 8.4), col); // gân trên vỏ
  b.add(roundedSlab(shellL + 0.5, 1.6, W + 0.4, 7, 0.5), { x: cm(-2.5), y: cm(H / 2 - 0.8), color: 0x20242b }); // khoá kéo
  for (const z of [-W / 2 + 6, W / 2 - 6]) for (const y of [6, H - 6]) { b.box(cm(3), cm(4), cm(4), cm(shellL / 2 - 1.5), cm(y), cm(z), 0x20242b); b.cyl(cm(2.4), cm(2.2), cm(L / 2 - 2.4), cm(y), cm(z), 0x14171b, 'z', 12); }
  b.box(cm(2), cm(2.4), cm(15), cm(-shellL / 2 - 2.6), cm(H / 2), 0, 0x20242b);
  b.box(cm(0.5), cm(6), cm(3.4), cm(-shellL / 2 - 3), cm(H / 2 - 4), cm(10), 0xf4f6f8); // thẻ hành lý
  return b.mesh(mat('shell', () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.05, clearcoat: 0.35, clearcoatRoughness: 0.35 })));
}

function instrumentCase(c) {
  const b = new MeshBatch(), L = c.lCm, W = c.wCm, H = c.hCm;
  b.add(roundedSlab(L, H, W - 1.6, 9, 3), { color: 0x31363f });
  b.add(roundedSlab(L + 0.1, 1.4, W - 1.2, 9, 0.5), { y: cm(H * 0.56), color: 0xb9c0c9 });
  for (const x of [-16, 16]) b.box(cm(5), cm(5), cm(0.8), cm(x), cm(H * 0.56), cm(W / 2 - 0.5), 0xd5dae0);
  b.box(cm(13), cm(2), cm(0.9), 0, cm(H * 0.4), cm(W / 2 - 0.5), 0x15181c);
  b.box(cm(22), cm(0.4), cm(13), cm(8), cm(H), cm(2), 0xf06a1d);
  b.box(cm(18), cm(0.45), cm(3), cm(8), cm(H), cm(-1.5), 0xffffff);
  b.box(cm(12), cm(0.45), cm(1.8), cm(5), cm(H), cm(3.5), 0xffffff);
  return b.mesh(std(0.62, 0.08));
}

// ---------------------------------------------------------------- Gỗ
const WOOD = [0xc89f6a, 0xbd925c, 0xd2ad7a, 0xb78a55, 0xc49a68];
const wood = i => WOOD[((Math.round(i) * 7) % 5 + 5) % 5];
const woodMat = () => std(0.86);

function plankSkin(key, l, w, h, tone, print) {
  return boxSkin(key, l, w, h, 768, (x, f, fw, fh) => {
    const r = rng(fw * 13 + fh * 7), n = Math.max(3, Math.round(fw / 13)), bw = fw / n;
    for (let i = 0; i < n; i++) {
      const s = 0.9 + r() * 0.16, [R, G, B] = tone.map(v => Math.min(255, v * s));
      x.fillStyle = `rgb(${R},${G},${B})`; x.fillRect(i * bw, 0, bw + 0.1, fh);
      for (let k = 0; k < 9; k++) { x.strokeStyle = `rgba(88,54,20,${0.05 + r() * 0.12})`; x.lineWidth = 0.15 + r() * 0.35; const u = i * bw + r() * bw; x.beginPath(); x.moveTo(u, 0); x.bezierCurveTo(u + r() * 2 - 1, fh * 0.3, u + r() * 2 - 1, fh * 0.7, u + r() - 0.5, fh); x.stroke(); }
      x.fillStyle = 'rgba(40,24,8,.45)'; x.fillRect(i * bw, 0, 0.35, fh);
    }
    print(x, f, fw, fh);
    edgeShade(x, fw, fh, 0.3, 4);
  });
}

// Kiện gỗ kín có nẹp khung
function crate(c) {
  const g = new THREE.Group(), t = 2.4, l = c.lCm - t * 2, w = c.wCm - t * 2, h = c.hCm - t, ink = '#2b1a0a';
  const skin = plankSkin('crate_' + c.tpl, l, w, h, [206, 164, 110], (x, f, fw, fh) => {
    if (f === 'top') return;
    text(x, '工作機械', 16, fh * 0.34, 10.5, ink, 800, 'left', fw - 30);
    text(x, 'CNC MACHINE', 16, fh * 0.45, 6, ink, 700, 'left', fw - 30);
    text(x, 'G.W. 680 KG', 16, fh * 0.55, 6, ink, 700, 'left', fw - 30);
    marksRow(x, ['THIS_SIDE_UP', 'FRAGILE'], 16, fh * 0.63, 15, ink);
  });
  g.add(skinnedBox(skin, l, h, w, mat('crate_' + c.tpl, () => new THREE.MeshStandardMaterial({ map: skin.map, roughness: 0.85 }))));
  const b = new MeshBatch(), L = c.lCm, W = c.wCm, H = c.hCm, B = 9;
  for (const s of [-1, 1]) {
    for (const y of [B / 2, H - B / 2 - 0.1]) { b.box(cm(L), cm(B), cm(t), 0, cm(y), cm(s * (W / 2 - t / 2)), wood(y + s)); b.box(cm(t), cm(B), cm(W - t * 2), cm(s * (L / 2 - t / 2)), cm(y), 0, wood(y * 2 + s)); }
    for (const q of [-1, 1]) { b.box(cm(B), cm(H - B * 2), cm(t), cm(q * (L / 2 - B / 2)), cm(H / 2), cm(s * (W / 2 - t / 2)), wood(q + 3)); b.box(cm(t), cm(H - B * 2), cm(B), cm(s * (L / 2 - t / 2)), cm(H / 2), cm(q * (W / 2 - B / 2 - t)), wood(q + 5)); }
    b.box(cm(L), cm(t), cm(B), 0, cm(H - t / 2), cm(s * (W / 2 - B / 2)), wood(s + 2));
  }
  b.box(cm(B), cm(t), cm(W), 0, cm(H - t / 2), 0, wood(1));
  g.add(b.mesh(woodMat()));
  return g;
}

// Thùng ván ép viền thép cho máy chính xác
function plyCrate(c) {
  const g = new THREE.Group(), l = c.lCm - 1.6, w = c.wCm - 1.6, h = c.hCm - 0.8, ink = '#1c2733';
  const skin = boxSkin('ply_' + c.tpl, l, w, h, 768, (x, f, fw, fh) => {
    x.fillStyle = '#e2cfa6'; x.fillRect(0, 0, fw, fh);
    const r = rng(fw * 5 + fh); for (let i = 0; i < 70; i++) { x.strokeStyle = `rgba(150,112,60,${0.05 + r() * 0.13})`; x.lineWidth = 0.2 + r() * 0.5; const y = r() * fh; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(fw * 0.3, y + r() * 9 - 4.5, fw * 0.7, y + r() * 9 - 4.5, fw, y + r() * 4 - 2); x.stroke(); }
    if (f === 'top') { x.fillStyle = '#c4161f'; x.fillRect(fw * 0.2, fh * 0.38, fw * 0.6, fh * 0.24); text(x, '上積み厳禁', fw / 2, fh * 0.545, fh * 0.13, '#fff', 800, 'center'); return; }
    text(x, '精密機器', 10, fh * 0.24, 12, ink, 800); text(x, 'PRECISION EQUIPMENT', 10, fh * 0.34, 5.6, ink, 700, 'left', fw - 20);
    text(x, 'G.W. 820 KG', 10, fh * 0.43, 5.6, ink, 700);
    marksRow(x, ['THIS_SIDE_UP', 'FRAGILE', 'KEEP_DRY', 'NO_TOP'], 10, fh * 0.52, Math.min(16, (fw - 20) / 5.3), ink);
    shockLabel(x, 10, fh * 0.8, 11);
    edgeShade(x, fw, fh, 0.2, 3);
  });
  const body = skinnedBox(skin, l, h, w, mat('ply_' + c.tpl, () => new THREE.MeshStandardMaterial({ map: skin.map, roughness: 0.7 })));
  g.add(body);
  const b = new MeshBatch(), L = c.lCm, W = c.wCm, H = c.hCm, S = 0x9aa5b1, e = 4.5;
  for (const s of [-1, 1]) for (const q of [-1, 1]) {
    b.box(cm(e), cm(H - 0.4), cm(0.5), cm(s * (L / 2 - e / 2)), cm(H / 2), cm(q * (W / 2 - 0.35)), S); b.box(cm(0.5), cm(H - 0.4), cm(e), cm(s * (L / 2 - 0.35)), cm(H / 2), cm(q * (W / 2 - e / 2)), S);
    b.box(cm(L), cm(e), cm(0.5), 0, cm(s > 0 ? H - e / 2 : e / 2), cm(q * (W / 2 - 0.35)), S); b.box(cm(0.5), cm(e), cm(W), cm(q * (L / 2 - 0.35)), cm(s > 0 ? H - e / 2 : e / 2), 0, S);
    b.box(cm(L), cm(0.5), cm(e), 0, cm(H - 0.25), cm(q * (W / 2 - e / 2)), S); b.box(cm(e), cm(0.5), cm(W), cm(q * (L / 2 - e / 2)), cm(H - 0.25), 0, S);
  }
  for (const y of [H * 0.3, H * 0.72]) for (const q of [-1, 1]) b.box(cm(L + 0.1), cm(1.6), cm(0.4), 0, cm(y), cm(q * (W / 2 + 0.02)), 0x3f4a56);
  g.add(b.mesh(std(0.38, 0.75)));
  return g;
}

// Khung gỗ thưa, nhìn thấy cụm tua-bin bên trong
function turbineCrate(c) {
  const g = new THREE.Group(), L = c.lCm, W = c.wCm, H = c.hCm, b = new MeshBatch(), P = 10, t = 2.4;
  for (const s of [-1, 1]) for (const q of [-1, 1]) b.box(cm(P), cm(H), cm(P), cm(s * (L / 2 - P / 2)), cm(H / 2), cm(q * (W / 2 - P / 2)), wood(s * 2 + q + 4));
  for (const q of [-1, 1]) {
    b.box(cm(P), cm(H), cm(P * 0.8), 0, cm(H / 2), cm(q * (W / 2 - P * 0.4)), wood(q + 6));
    for (const y of [P / 2, H - P / 2 - t]) { b.box(cm(L - P * 2), cm(P), cm(P * 0.7), 0, cm(y), cm(q * (W / 2 - P * 0.45)), wood(y + q)); b.box(cm(P * 0.7), cm(P), cm(W - P * 2), cm(q * (L / 2 - P * 0.45)), cm(y), 0, wood(y * 3 + q)); }
    b.bar([cm(-L / 2 + P), cm(P), cm(q * (W / 2 - 4))], [cm(-P / 2), cm(H - P - t), cm(q * (W / 2 - 4))], cm(8), cm(3), wood(3), [1, 1, 0]);
    b.bar([cm(L / 2 - P), cm(P), cm(q * (W / 2 - 4))], [cm(P / 2), cm(H - P - t), cm(q * (W / 2 - 4))], cm(8), cm(3), wood(8), [-1, 1, 0]);
  }
  const n = Math.floor(L / 14); for (let i = 0; i < n; i++) b.box(cm(11.6), cm(t), cm(W), cm(-L / 2 + (i + 0.5) * L / n), cm(H - t / 2), 0, wood(i * 3 + 1)); // ván nắp, chịu được thùng nhẹ
  b.box(cm(L - P * 2), cm(4), cm(W - P * 2), 0, cm(P - 2), 0, wood(2));
  g.add(b.mesh(woodMat()));

  const m = new MeshBatch(), cy = P + (H - P * 2) / 2 + 1, R = Math.min(W - P * 2.4, H - P * 2.6) / 2;
  m.cyl(cm(5.5), cm(L - P * 2 - 4), 0, cm(cy), 0, 0xc9d1da, 'x', 18);
  [[-46, 0.62, 5], [-36, 0.74, 5], [-26, 0.86, 5], [-15, 0.97, 6], [-3, 1, 6], [9, 0.96, 6], [20, 0.82, 5], [30, 0.68, 5]].forEach(([px, k, d], i) => {
    m.cyl(cm(R * k), cm(d), cm(px), cm(cy), 0, i % 2 ? 0x9aa4b0 : 0xb7c0ca, 'x', 40);
    m.cyl(cm(R * k * 0.72), cm(d + 4.5), cm(px), cm(cy), 0, 0x6f7a87, 'x', 28);
  });
  m.cyl(cm(13), cm(15), cm(44), cm(cy), 0, 0x8a95a2, 'x', 28);
  for (const px of [-54, 53]) { m.box(cm(9), cm(cy - P), cm(26), cm(px * (L - P * 2 - 8) / 112), cm(P + (cy - P) / 2), 0, 0x2f6fa8); m.box(cm(11), cm(4), cm(36), cm(px * (L - P * 2 - 8) / 112), cm(P + 2), 0, 0x2f6fa8); }
  g.add(m.mesh(std(0.3, 0.85)));

  const tag = boxSkin('turb_tag', 42, 2, 26, 384, (x, f, fw, fh) => { x.fillStyle = '#fbfcfd'; x.fillRect(0, 0, fw, fh); if (f !== 'side') return; text(x, 'タービン部品', 3, 8, 5.4, '#15202e', 800); text(x, 'G.W. 1,180 KG', 3, 14, 4.4, '#15202e', 700); marksRow(x, ['THIS_SIDE_UP'], 3, 16.4, 8, '#15202e'); x.fillStyle = '#c4161f'; x.fillRect(14, 17, 25, 7); text(x, '重量物 HEAVY', 26.5, 21.8, 3.5, '#fff', 800, 'center'); });
  for (const q of [-1, 1]) { const p = skinnedBox(tag, 42, 26, 0.6, mat('turb_tag', () => new THREE.MeshStandardMaterial({ map: tag.map, roughness: 0.6 }))); p.position.set(cm(q * 34), cm(H * 0.5), cm(q * (W / 2 - 0.4))); g.add(p); }
  return g;
}

// Thùng nhựa xoay vòng cho động cơ điện
function motorBin(c) {
  const g = new THREE.Group(), L = c.lCm, W = c.wCm, H = c.hCm, b = new MeshBatch(), T = 0x1f8580, D = 0x176762;
  b.box(cm(L - 5), cm(H - 9), cm(W - 5), 0, cm((H - 9) / 2), 0, T);
  for (const q of [-1, 1]) {
    for (let i = 0; i <= 8; i++) b.box(cm(2), cm(H - 20), cm(2), cm(-L / 2 + 5 + i * (L - 10) / 8), cm((H - 20) / 2 + 4), cm(q * (W / 2 - 1.5)), D);
    for (let i = 0; i <= 5; i++) b.box(cm(2), cm(H - 20), cm(2), cm(q * (L / 2 - 1.5)), cm((H - 20) / 2 + 4), cm(-W / 2 + 5 + i * (W - 10) / 5), D);
    b.box(cm(L), cm(5), cm(3), 0, cm(H - 13), cm(q * (W / 2 - 1.5)), T); b.box(cm(3), cm(5), cm(W), cm(q * (L / 2 - 1.5)), cm(H - 13), 0, T);
    b.box(cm(L), cm(5), cm(3), 0, cm(2.5), cm(q * (W / 2 - 1.5)), T); b.box(cm(3), cm(5), cm(W), cm(q * (L / 2 - 1.5)), cm(2.5), 0, T);
  }
  b.add(roundedSlab(L, 8, W, 3, 1.5), { y: cm(H - 8), color: 0x2a3a44 });
  for (let i = -2; i <= 2; i++) b.box(cm(L - 14), cm(1), cm(3), 0, cm(H - 0.5), cm(i * W / 6), 0x22303a);
  g.add(b.mesh(std(0.55)));
  const tag = boxSkin('ev_tag', 44, 2, 24, 384, (x, f, fw, fh) => {
    x.fillStyle = '#fbfcfd'; x.fillRect(0, 0, fw, fh); if (f !== 'side') return;
    text(x, 'EVモーター', 3, 7.6, 5.6, '#15202e', 800); text(x, 'EV DRIVE MOTOR', 3, 12.4, 3.4, '#15202e', 700); text(x, 'G.W. 260 KG', 3, 16.8, 3.4, '#15202e', 700);
    x.fillStyle = '#f5b301'; x.beginPath(); x.moveTo(36, 4); x.lineTo(42, 15); x.lineTo(30, 15); x.closePath(); x.fill();
    x.fillStyle = '#15202e'; x.beginPath(); x.moveTo(36.8, 6.6); x.lineTo(34.4, 11); x.lineTo(36, 11); x.lineTo(35, 14.2); x.lineTo(38.2, 9.6); x.lineTo(36.5, 9.6); x.closePath(); x.fill();
    marksRow(x, ['THIS_SIDE_UP'], 3, 17.6, 5.6, '#15202e');
  });
  for (const q of [-1, 1]) { const p = skinnedBox(tag, 44, 24, 0.6, mat('ev_tag', () => new THREE.MeshStandardMaterial({ map: tag.map, roughness: 0.6 }))); p.position.set(0, cm(H * 0.42), cm(q * (W / 2 - 0.2))); if (q < 0) p.rotation.y = Math.PI; g.add(p); }
  return g;
}

// Thùng cá ngừ ướp đá. `sink`: phần chìm vào lòng khay ツナパン
function tunaBox(c, sink) {
  const g = new THREE.Group(), L = c.lCm, W = c.wCm, lid = 10, H = c.hCm + sink;
  const skin = boxSkin('tuna' + sink, L, W, H - lid, 768, (x, f, fw, fh) => {
    x.fillStyle = '#eef4f8'; x.fillRect(0, 0, fw, fh); if (f === 'top') return;
    x.fillStyle = '#0f5b94'; x.fillRect(0, fh * 0.14, fw, fh * 0.48);
    text(x, '本マグロ', 18, fh * 0.48, fh * 0.28, '#fff', 800); text(x, 'FRESH BLUEFIN TUNA', 18 + fh * 1.25, fh * 0.36, fh * 0.12, '#fff', 800, 'left', fw - 36 - fh * 1.25); text(x, 'KEEP CHILLED 0–5℃   G.W. 380 KG', 18 + fh * 1.25, fh * 0.53, fh * 0.085, '#cfe6f7', 600, 'left', fw - 36 - fh * 1.25);
    marksRow(x, ['THIS_SIDE_UP', 'KEEP_DRY'], fw - 46, fh * 0.68, fh * 0.24, '#0f5b94');
    edgeShade(x, fw, fh, 0.16, 3);
  });
  const body = skinnedBox(skin, L - 3, H - lid, W - 3, mat('tuna' + sink, () => new THREE.MeshStandardMaterial({ map: skin.map, roughness: 0.6 })));
  g.add(body);
  const b = new MeshBatch();
  b.add(roundedSlab(L, lid, W, 5, 2.4), { y: cm(H - lid), color: 0xf2f6f9 });
  for (const x of [-L * 0.44, L * 0.44]) { b.box(cm(4), cm(0.5), cm(W + 0.4), cm(x), cm(H + 0.1), 0, 0x1a75b8); for (const q of [-1, 1]) b.box(cm(4), cm(H - 1), cm(0.5), cm(x), cm(H / 2), cm(q * (W / 2 + 0.1)), 0x1a75b8); }
  g.add(b.mesh(std(0.5)));
  return g;
}

// Mô tô phân khối lớn (kiểu chung, không theo hãng nào). Đầu xe hướng +X.
function motorcycle(c) {
  const g = new THREE.Group(), m = new MeshBatch(), p = new MeshBatch(), k = new MeshBatch();
  const K = 0x17191d, S = 0xb9c2cc, R = c.color, AX = 0.71, RR = 0.315;
  const tyre = new THREE.TorusGeometry(RR - 0.062, 0.062, 10, 30);
  for (const s of [-1, 1]) {
    k.add(tyre, { x: s * AX, y: RR, sz: s < 0 ? 1.45 : 1, color: K });
    m.cyl(0.2, 0.012, s * AX, RR, 0, 0x2b3037, 'z', 26); m.cyl(0.045, 0.2, s * AX, RR, 0, S, 'z', 16);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; m.bar([s * AX, RR, 0], [s * AX + Math.cos(a) * 0.205, RR + Math.sin(a) * 0.205, 0], 0.035, 0.035, 0x3a414a, [0, 0, 1]); }
    for (const z of s > 0 ? [-0.085, 0.085] : [0.1]) m.cyl(s > 0 ? 0.135 : 0.1, 0.006, s * AX, RR, z, 0xd4dae1, 'z', 24);
  }
  for (const z of [-0.1, 0.1]) { m.rod([AX, RR, z], [0.47, 0.9, z * 0.9], 0.024, S); k.rod([0.56, 0.68, z], [0.465, 0.91, z * 0.9], 0.032, K); }
  k.box(0.1, 0.05, 0.26, 0.47, 0.91, 0, K);
  m.rod([0.43, 0.97, -0.33], [0.43, 0.97, 0.33], 0.013, S); for (const z of [-0.29, 0.29]) { k.rod([0.43, 0.97, z - 0.05], [0.43, 0.97, z + 0.05], 0.019, K); k.rod([0.45, 0.97, z * 0.75], [0.42, 1.07, z * 0.95], 0.006, K, 6); k.box(0.02, 0.06, 0.11, 0.415, 1.07, z * 1.0, K, { ry: 0.1 }); }
  k.box(0.3, 0.26, 0.26, 0.06, 0.4, 0, 0x2a2f36); m.box(0.2, 0.22, 0.22, 0.12, 0.58, 0, 0x555e69, { rz: -0.35 });   // động cơ
  for (let i = 0; i < 4; i++) m.box(0.21, 0.012, 0.25, 0.1 + i * 0.016, 0.51 + i * 0.045, 0, 0x8b95a1, { rz: -0.35 });
  for (const z of [-0.14, 0.14]) { m.cyl(0.085, 0.03, -0.02, 0.4, z, 0x6d7783, 'z', 22); m.rod([0.4, 0.86, z * 0.55], [-0.12, 0.52, z * 0.85], 0.018, 0x3a414a); m.rod([0.38, 0.8, z * 0.6], [0.2, 0.34, z * 0.8], 0.016, 0x3a414a); m.bar([-0.1, 0.38, z * 0.8], [-AX, RR, z * 0.85], 0.03, 0.055, 0x8d97a3); }
  p.add(new THREE.SphereGeometry(0.5, 22, 14), { x: 0.17, y: 0.83, sx: 0.5, sy: 0.25, sz: 0.3, rz: 0.1, color: R });      // bình xăng
  p.add(new THREE.SphereGeometry(0.5, 18, 12), { x: -0.56, y: 0.88, sx: 0.46, sy: 0.11, sz: 0.2, rz: -0.2, color: R });   // đuôi xe
  p.add(new THREE.SphereGeometry(0.5, 20, 14), { x: 0.55, y: 0.86, sx: 0.24, sy: 0.25, sz: 0.27, rz: -0.25, color: R }); // mặt nạ đèn
  for (const z of [-1, 1]) p.add(new THREE.SphereGeometry(0.5, 16, 12), { x: 0.36, y: 0.69, z: z * 0.125, sx: 0.36, sy: 0.17, sz: 0.06, rz: -0.75, ry: z * 0.12, color: R });
  p.add(new THREE.TorusGeometry(0.345, 0.05, 8, 14, 1.5), { x: AX, y: RR, rz: 1.1, sz: 1.3, color: R });
  k.add(new THREE.SphereGeometry(0.5, 18, 10), { x: -0.25, y: 0.835, sx: 0.62, sy: 0.11, sz: 0.25, rz: 0.06, color: 0x22262c });
  k.box(0.18, 0.012, 0.16, -0.82, 0.62, 0, K, { rz: 0.5 }); k.rod([-0.66, 0.86, 0], [-0.87, 0.62, 0], 0.012, K, 6);
  m.rod([0.18, 0.28, 0.1], [-0.2, 0.28, 0.14], 0.026, 0xa7b1bc); m.rod([-0.22, 0.29, 0.15], [-0.66, 0.46, 0.17], 0.05, 0xc5cdd6, 18); k.rod([-0.655, 0.458, 0.17], [-0.68, 0.468, 0.17], 0.052, K, 18);
  g.add(k.mesh(std(0.75, 0.05)), m.mesh(std(0.28, 0.85)), p.mesh(paint()));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 10), mat('lamp', () => new THREE.MeshPhysicalMaterial({ color: 0xf3f7fb, roughness: 0.06, clearcoat: 1 })));
  lamp.position.set(0.655, 0.83, 0); lamp.scale.set(0.5, 1, 1.35); g.add(lamp);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.12), mat('tail', () => new THREE.MeshStandardMaterial({ color: 0xb3141c, emissive: 0x500508, roughness: 0.3 })));
  tail.position.set(-0.775, 0.918, 0); g.add(tail);
  return g;
}

// Khuôn dập: hai tấm đế dày, bốn trụ dẫn hướng, hai thanh kê để càng xe nâng rút ra được
function pressDie(c) {
  const g = new THREE.Group(), b = new MeshBatch(), L = c.lCm, W = c.wCm, H = c.hCm, A = 0x5b6571, D = 0x444d58;
  for (const s of [-1, 1]) b.box(cm(11), cm(7), cm(W), cm(s * (L / 2 - 8)), cm(3.5), 0, 0x2f363f);
  b.box(cm(L), cm(13), cm(W), 0, cm(13.5), 0, A); b.box(cm(L), cm(13), cm(W), 0, cm(H - 6.5), 0, A);
  b.box(cm(L - 22), cm(12), cm(W - 20), 0, cm(26), 0, D); b.box(cm(L - 26), cm(12), cm(W - 24), 0, cm(H - 19), 0, D);
  b.box(cm(L - 34), cm(4), cm(W - 32), 0, cm((26 + H - 19) / 2), 0, 0xa7b0ba);
  for (const s of [-1, 1]) for (const q of [-1, 1]) { b.cyl(cm(4.2), cm(H - 30), cm(s * (L / 2 - 7)), cm(H / 2 + 1), cm(q * (W / 2 - 7)), 0xd3dae1, 'y', 18); b.cyl(cm(5.8), cm(6), cm(s * (L / 2 - 7)), cm(H - 15), cm(q * (W / 2 - 7)), 0xb08a3c, 'y', 18); b.cyl(cm(2.2), cm(3), cm(s * (L / 2 - 14)), cm(H + 0.2), cm(q * (W / 2 - 14)), 0x23282f, 'y', 10); }
  g.add(b.mesh(std(0.42, 0.78)));
  const o = new MeshBatch(); for (const s of [-1, 1]) o.add(new THREE.TorusGeometry(cm(4.6), cm(1.3), 8, 18), { x: cm(s * (L / 2 - 20)), y: cm(H - 0.6), color: 0xf08a1d });
  g.add(o.mesh(std(0.45, 0.2)));
  const tag = boxSkin('die_tag', 40, 2, 11, 384, (x, f, fw, fh) => { x.fillStyle = '#f5b301'; x.fillRect(0, 0, fw, fh); if (f === 'side') text(x, '金型 1,150 kg', fw / 2, fh * 0.7, 6.2, '#15202e', 800, 'center'); });
  for (const q of [-1, 1]) { const p = skinnedBox(tag, 40, 11, 0.4, mat('die_tag', () => new THREE.MeshStandardMaterial({ map: tag.map, roughness: 0.5 }))); p.position.set(0, cm(13.5), cm(q * (W / 2 + 0.1))); if (q < 0) p.rotation.y = Math.PI; g.add(p); }
  return g;
}

// ---------------------------------------------------------------- Đế kê và ván
function woodPallet(l, w, h, blocks) {
  const b = new MeshBatch(), top = 2.2, n = Math.round(l / 13), bw = l / n;
  for (let i = 0; i < n; i++) b.box(cm(bw - 2.2), cm(top), cm(w), cm(-l / 2 + (i + 0.5) * bw), cm(h - top / 2), 0, wood(i * 2 + 1));
  const zs = [-w / 2 + 5, 0, w / 2 - 5];
  for (const [i, z] of zs.entries()) { b.box(cm(l), cm(2), cm(10), 0, cm(h - top - 1), cm(z), wood(i + 2)); b.box(cm(l), cm(1.8), cm(10), 0, cm(0.9), cm(z), wood(i + 4)); for (const x of blocks) b.box(cm(13), cm(h - top - 3.8), cm(10), cm(x * (l / 2 - 6.5)), cm(1.8 + (h - top - 3.8) / 2), cm(z), wood(i * 3 + x + 5)); }
  return b.mesh(woodMat());
}
function skid(l, w, h) {
  const b = new MeshBatch(), n = 5, pw = w / n;
  for (let i = 0; i < n; i++) b.box(cm(l), cm(3), cm(pw - 1.2), 0, cm(h - 1.5), cm(-w / 2 + (i + 0.5) * pw), wood(i * 2));
  for (const x of [-l / 2 + 9, 0, l / 2 - 9]) b.box(cm(13), cm(h - 3), cm(w), cm(x), cm((h - 3) / 2), 0, wood(x + 7));
  return b.mesh(woodMat());
}
function tunaPan(l, w, h) {
  const b = new MeshBatch(), S = 0xcfd7df, f = 9;
  b.box(cm(l - 1), cm(1.2), cm(w - 1), 0, cm(f), 0, S);
  for (const q of [-1, 1]) { b.box(cm(l), cm(h - f + 0.6), cm(1.4), 0, cm((h + f) / 2 - 0.3), cm(q * (w / 2 - 0.7)), S); b.box(cm(1.4), cm(h - f + 0.6), cm(w), cm(q * (l / 2 - 0.7)), cm((h + f) / 2 - 0.3), 0, S); b.box(cm(l + 0.2), cm(1), cm(2.6), 0, cm(h - 0.5), cm(q * (w / 2 - 1.2)), 0xe3e9ee); b.box(cm(2.6), cm(1), cm(w), cm(q * (l / 2 - 1.2)), cm(h - 0.5), 0, 0xe3e9ee); }
  for (const x of [-l / 2 + 12, 0, l / 2 - 12]) b.box(cm(14), cm(f - 0.6), cm(w - 4), cm(x), cm((f - 0.6) / 2), 0, 0x98a3af);
  return b.mesh(std(0.34, 0.7));
}
function bikeSkid(l, w, h) {
  const b = new MeshBatch(), S = 0x6e7986;
  for (const q of [-1, 1]) { b.box(cm(l), cm(6), cm(6), 0, cm(h - 4), cm(q * (w / 2 - 3)), S); for (const x of [-l / 2 + 12, l / 2 - 12]) b.add(new THREE.TorusGeometry(cm(2.6), cm(0.7), 6, 12), { x: cm(x), y: cm(h - 2), z: cm(q * (w / 2 - 3)), ry: Math.PI / 2, color: 0xd9dfe5 }); }
  for (const x of [-l / 2 + 10, -l / 6, l / 6, l / 2 - 10]) b.box(cm(12), cm(h - 1), cm(w), cm(x), cm((h - 1) / 2), 0, 0x55606c);
  b.box(cm(l - 2), cm(1), cm(26), 0, cm(h - 0.5), 0, 0xa4aeb9);                                     // máng đỡ bánh
  for (const q of [-1, 1]) { b.box(cm(l - 2), cm(3), cm(1.4), 0, cm(h + 0.6), cm(q * 13), 0xf5b301); b.bar([cm(70), cm(h), cm(q * 10)], [cm(94), cm(h + 38), cm(q * 10)], cm(4), cm(2.4), 0xf5b301, [0, 0, 1]); }
  b.box(cm(4), cm(4), cm(24), cm(94), cm(h + 37), 0, 0xf5b301);
  return b.mesh(std(0.5, 0.45));
}
function spreaderBoards(id, l, w, h, turned) {
  const b = new MeshBatch(), n = SPREADER_TYPES[id].planks;
  if (n) { // ván dọc theo cạnh dài
    const span = turned ? l : w, pw = span / n;
    for (let i = 0; i < n; i++) { const o = cm(-span / 2 + (i + 0.5) * pw), k = cm(n > 1 ? pw - 1.5 : pw); if (turned) b.box(k, cm(h), cm(w), o, cm(h / 2), 0, wood(i * 2 + 3)); else b.box(cm(l), cm(h), k, 0, cm(h / 2), o, wood(i * 2 + 3)); }
  } else {
    for (let i = 0; i < 4; i++) b.box(cm(l - (i % 2) * 0.3), cm(h / 4 - 0.06), cm(w - (i % 2) * 0.3), 0, cm((i + 0.5) * h / 4), 0, i % 2 ? 0xb98f57 : 0xe0c08c);
    for (const s of [-1, 1]) for (const q of [-1, 1]) b.box(cm(6), cm(0.3), cm(6), cm(s * (l / 2 - 5)), cm(h), cm(q * (w / 2 - 5)), 0xf5b301);
  }
  return b.mesh(woodMat());
}

const LOOK = { carton, foam: foamBox, suitcase, case: instrumentCase, crate, ply: plyCrate, turbine: turbineCrate, bin: motorBin, tuna: tunaBox, bike: motorcycle, die: pressDie };

// ---------------------------------------------------------------- Dựng trọn một kiện (ván + đế + hàng), gốc toạ độ ở giữa đáy
export function buildCargoUnit(it, seed = 0) {
  const g = new THREE.Group(), c = CARGO_TEMPLATES[it.tpl];
  let y = 0;
  if (it.spreader?.h) { const turned = it.spreader.w > it.spreader.l; g.add(spreaderBoards(it.spreaderId, it.spreader.l, it.spreader.w, it.spreader.h, turned)); y += cm(it.spreader.h); }
  let sink = 0;
  if (it.base?.h) {
    const [l, w] = it.rot90 ? [it.base.w, it.base.l] : [it.base.l, it.base.w], h = it.base.h;
    const base = it.baseId === 'SKID_SPREADER' ? skid(l, w, h) : it.baseId === 'TUNA_PAN' ? tunaPan(l, w, h) : it.baseId === 'BIKE_SKID' ? bikeSkid(l, w, h) : woodPallet(l, w, h, it.baseId === 'EURO_120x80' || it.baseId === 'ISO_120x100' ? [-1, 0, 1] : [-1, 0, 1]);
    if (it.rot90) base.rotation.y = Math.PI / 2;
    base.position.y = y; g.add(base); y += cm(h);
    if (it.baseId === 'TUNA_PAN' && it.tpl === 'HEAVY_TUNA_380') sink = 5;
  }
  const model = LOOK[c.look](c, c.look === 'tuna' ? sink : seed), turn = new THREE.Group();
  if (it.laidDown) { const inner = new THREE.Group(); model.position.y -= cm(c.hCm) / 2; inner.add(model); inner.rotation.x = Math.PI / 2; inner.position.y = cm(c.wCm) / 2; turn.add(inner); } else turn.add(model);
  if (it.rot90) turn.rotation.y = Math.PI / 2;
  turn.position.y = y - cm(sink);
  g.add(turn);
  return g;
}

// Bản mờ dùng cho kiện đang ngắm vị trí
const ghostMats = new Map();
export function ghostify(group, opacity = 0.8) {
  group.traverse(o => {
    if (!o.isMesh) return;
    if (!ghostMats.has(o.material)) { const m = o.material.clone(); m.transparent = true; m.opacity = opacity; ghostMats.set(o.material, m); }
    o.material = ghostMats.get(o.material);
    o.castShadow = true;
  });
  return group;
}

// Geometry gộp được tạo riêng cho từng kiện: giải phóng khi bỏ kiện (khối bo tròn dùng chung thì giữ lại)
export function disposeUnit(group) {
  const shared = new Set(rounded.values());
  group.traverse(o => { if (o.isMesh && !shared.has(o.geometry)) o.geometry.dispose(); });
}
