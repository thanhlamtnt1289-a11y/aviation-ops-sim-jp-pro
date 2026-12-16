// Bộ tính của bài xếp ULD (T18): vị trí tựa, khung biên dạng, tải sàn, trọng tâm, dây chằng, chấm điểm.
// Không import three/DOM/state để scripts/check_uld_build.mjs chạy thẳng bằng Node.
import {
  ULD_SIM_SPECS, BASE_PALLET_CATALOG, AIRCRAFT_FLOOR_LIMITS, SPREADER_TYPES, RESTRAINT_FACTORS,
  STRAP_TYPES, CARGO_TEMPLATES, ULD_MISSIONS
} from '../data/uldBuildData.js';

export const ULD_PASS_SCORE = 80;
export const HEAVY_KG = 150;          // IATA HEA: một kiện từ 150 kg
const TOUCH = 2.5;                    // chênh cao tối đa (cm) để vẫn coi là đang tựa lên nhau
const MIN_SUPPORT = 0.62;             // phần đáy tối thiểu phải được đỡ
const OVERLAP = 1;                    // hai kiện chờm nhau dưới 1 cm thì coi như đứng cạnh nhau

const specOf = id => ULD_SIM_SPECS[id] || ULD_SIM_SPECS.PMC_LD;
const round1 = v => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- Kích thước một khối hàng
export function getEffectiveFloorLimit(uld) {
  const deck = AIRCRAFT_FLOOR_LIMITS[uld.deckLimitId];
  return deck ? Math.min(uld.floorLimitKgM2, deck.limitKgM2) : uld.floorLimitKgM2;
}

// Chiều đặt ván: ưu tiên cùng chiều kiện hàng, không vừa thì xoay; trả null nếu cả hai chiều đều không lọt
export function spreaderFit(uld, spreaderId, rot90 = false) {
  const s = SPREADER_TYPES[spreaderId];
  if (!s || s.id === 'NONE') return { l: 0, w: 0, h: 0 };
  const fit = ([l, w]) => l <= uld.usableL && w <= uld.usableW;
  const a = rot90 ? [s.wCm, s.lCm] : [s.lCm, s.wCm], b = [a[1], a[0]];
  const pick = fit(a) ? a : fit(b) ? b : null;
  return pick && { l: pick[0], w: pick[1], h: s.hCm };
}

export function itemDims(uldId, tplId, { baseId = 'NONE', spreaderId = 'NONE', rot90 = false, laidDown = false } = {}) {
  const c = CARGO_TEMPLATES[tplId] || CARGO_TEMPLATES.BOX_STD_28;
  const b = BASE_PALLET_CATALOG[baseId] || BASE_PALLET_CATALOG.NONE;
  const s = SPREADER_TYPES[spreaderId] || SPREADER_TYPES.NONE;
  let [cl, cw, ch] = laidDown ? [c.lCm, c.hCm, c.wCm] : [c.lCm, c.wCm, c.hCm]; // đặt nằm: chiều cao đổi chỗ chiều rộng
  let [bl, bw] = [b.lCm, b.wCm];
  if (rot90) { [cl, cw] = [cw, cl]; [bl, bw] = [bw, bl]; }
  const sp = spreaderFit(specOf(uldId), s.id, rot90) || { l: 0, w: 0, h: 0 };
  return {
    cargo: { l: cl, w: cw, h: ch }, base: { l: bl, w: bw, h: b.hCm }, spreader: sp,
    lCm: Math.max(cl, bl), wCm: Math.max(cw, bw), hCm: ch + b.hCm + sp.h,
    wtKg: c.wtKg, baseWtKg: b.wtKg, spreaderWtKg: sp.h ? s.wtKg : 0,
    totalWtKg: c.wtKg + b.wtKg + (sp.h ? s.wtKg : 0)
  };
}

// Các lớp đặc của một kiện, từ dưới lên: ván phân tải → đế kê → hàng
export function itemLayers(it, y0 = it.yBottomCm) {
  const out = [];
  let y = y0;
  for (const [kind, d] of [['spreader', it.spreader], ['base', it.base], ['cargo', it.cargo]]) {
    if (!d || !d.h) continue;
    out.push({ kind, x0: it.xCm - d.l / 2, x1: it.xCm + d.l / 2, z0: it.zCm - d.w / 2, z1: it.zCm + d.w / 2, y0: y, y1: y + d.h });
    y += d.h;
  }
  return out;
}

const spanOverlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
const overlaps = (a, b) => spanOverlap(a.x0, a.x1, b.x0, b.x1) > OVERLAP && spanOverlap(a.z0, a.z1, b.z0, b.z1) > OVERLAP;
const contactArea = (a, b) => Math.max(0, spanOverlap(a.x0, a.x1, b.x0, b.x1)) * Math.max(0, spanOverlap(a.z0, a.z1, b.z0, b.z1));

// Thả kiện từ trên xuống tại (x, z): mặt đáy dừng ở độ cao nào (cm)
export function restHeight(dims, xCm, zCm, placed) {
  const mine = itemLayers({ ...dims, xCm, zCm }, 0);
  let y = 0;
  for (const it of placed) for (const e of itemLayers(it)) for (const m of mine) if (overlaps(m, e)) y = Math.max(y, e.y1 - m.y0);
  return y;
}

// Những kiện đang đỡ `it` và phần đáy được đỡ (0–1)
export function supportOf(it, placed) {
  const mine = itemLayers(it), foot = mine[0];
  if (it.yBottomCm < 0.5) return { ratio: 1, by: [] };
  const by = [];
  let area = 0;
  for (const low of placed) {
    if (low === it || low.uid === it.uid) continue;
    let a = 0;
    for (const e of itemLayers(low)) for (const m of mine) if (Math.abs(e.y1 - m.y0) <= TOUCH) a += contactArea(m, e);
    if (a > 45) { by.push({ low, area: a }); area += a; }
  }
  return { ratio: Math.min(1, area / ((foot.x1 - foot.x0) * (foot.z1 - foot.z0))), by };
}

// Kiện có nằm gọn trong khung biên dạng không
export function contourCheck(uld, it) {
  let allowedY = uld.maxH;
  for (const l of itemLayers(it)) {
    const xm = (l.x0 + l.x1) / 2, zm = (l.z0 + l.z1) / 2;
    for (const [x, z] of [[l.x0, l.z0], [l.x1, l.z0], [l.x0, l.z1], [l.x1, l.z1], [xm, l.z0], [xm, l.z1], [l.x0, zm], [l.x1, zm]]) {
      if (!uld.inside(x, z)) return { overhang: true, why: 'side', allowedY: 0 };
      const top = uld.contourMaxY(x, z);
      if (l.y1 > top + 0.5) return { overhang: true, why: 'top', allowedY: Math.round(top) };
      if (l.y0 < uld.contourMinY(x, z) - 0.5) return { overhang: true, why: 'wall', allowedY: 0 };
      allowedY = Math.min(allowedY, top);
    }
  }
  return { overhang: false, why: '', allowedY: Math.round(allowedY) };
}

// ---------------------------------------------------------------- Tải sàn
// Áp lực = (hàng + đế + ván) / diện tích truyền lực xuống sàn. Có ván thì lực đi qua đúng mặt ván.
export function floorPressure({ loadKg, footM2, spreaderId = 'NONE' }) {
  const s = SPREADER_TYPES[spreaderId] || SPREADER_TYPES.NONE;
  const on = s.id !== 'NONE', area = Math.max(0.01, on ? s.areaM2 : footM2);
  return { kg: loadKg + (on ? s.wtKg : 0), areaM2: Math.round(area * 100) / 100, kgM2: Math.round((loadKg + (on ? s.wtKg : 0)) / area) };
}

// ---------------------------------------------------------------- Dây chằng
export function calcStrapRestraint({ cargoKg = 0, strapId = 'WEB_5000', counts = {}, angleDeg = 45 } = {}) {
  const strap = STRAP_TYPES[strapId] || STRAP_TYPES.WEB_5000;
  const a = Math.max(15, Math.min(75, Number(angleDeg) || 45)) * Math.PI / 180;
  const horiz = strap.ratedKg * Math.cos(a), vert = strap.ratedKg * Math.sin(a);
  const dirs = {}, missingDirs = [];
  let total = 0;
  for (const dir of ['fwd', 'aft', 'lat', 'up']) {
    const n = Math.max(0, Math.floor(Number(counts[dir]) || 0)), per = dir === 'up' ? vert : horiz;
    const need = cargoKg * RESTRAINT_FACTORS[dir], ok = cargoKg <= 0 || n * per >= need;
    if (!ok) missingDirs.push(dir);
    total += n;
    dirs[dir] = { count: n, factor: RESTRAINT_FACTORS[dir], perKg: Math.round(per), needKg: Math.round(need), haveKg: Math.round(n * per), ok };
  }
  return { strap, cargoKg, dirs, missingDirs, totalStraps: total, pass: missingDirs.length === 0 };
}

// Số dây tối thiểu đủ giữ cho mỗi hướng (dùng cho bản mẫu và chế độ Người mới)
export function strapCountsFor(cargoKg, strapId = 'WEB_5000', angleDeg = 45) {
  const r = calcStrapRestraint({ cargoKg, strapId, angleDeg, counts: { fwd: 1, aft: 1, lat: 1, up: 1 } });
  return Object.fromEntries(Object.entries(r.dirs).map(([k, d]) => [k, Math.max(2, Math.ceil(d.needKg / Math.max(1, d.perKg)))]));
}

// ---------------------------------------------------------------- Trạng thái bài
export const uldSimState = {
  missionId: 'ULD_M1', uldId: 'PMC_LD',
  selectedQueueId: null, freeTpl: 'BOX_STD_28',
  baseId: 'NONE', spreaderId: 'NONE', rot90: false, laidDown: false,
  cursorXCm: 0, cursorZCm: 0, showContour: true,
  waterproof: false, tiedown: false, netOrDoor: false,
  strapId: 'WEB_5000', strapAngleDeg: 45, strapCounts: { fwd: 2, aft: 2, lat: 2, up: 2 },
  queue: [], placedItems: [],
  hints: 0, isDemo: false, gradeReport: null, alert: null, step: 'load'
};

let uidSeq = 1;

export const missionOf = (s = uldSimState) => ULD_MISSIONS.find(m => m.id === s.missionId) || null;

export function activeTemplateId(s = uldSimState) {
  if (s.missionId === 'FREE') return s.freeTpl;
  const q = s.queue.find(x => x.id === s.selectedQueueId && !x.placed);
  return q ? q.tpl : null;
}

function resetHandling(s) { s.baseId = 'NONE'; s.spreaderId = 'NONE'; s.rot90 = false; s.laidDown = false; }

export function initUldMission(missionId = 'ULD_M1', s = uldSimState) {
  const m = ULD_MISSIONS.find(x => x.id === missionId);
  Object.assign(s, {
    missionId: m ? m.id : 'FREE', uldId: m ? m.uldId : specOf(s.uldId).id,
    queue: m ? m.manifest.map(it => ({ id: it.id, tpl: it.tpl, placed: false })) : [], placedItems: [],
    waterproof: false, tiedown: false, netOrDoor: false,
    strapId: 'WEB_5000', strapAngleDeg: 45, strapCounts: { fwd: 2, aft: 2, lat: 2, up: 2 },
    cursorXCm: 0, cursorZCm: 0, hints: 0, isDemo: false, gradeReport: null, alert: null, step: 'load'
  });
  s.selectedQueueId = s.queue[0]?.id || null;
  if (!m && CARGO_TEMPLATES[s.freeTpl].mode === 'forklift' && specOf(s.uldId).kind === 'container') s.freeTpl = 'BOX_STD_28';
  resetHandling(s);
  return s;
}

// Mọi thay đổi trên mâm đều xoá kết quả chấm cũ, để điểm luôn khớp với thứ đang nhìn thấy
export function touchBuild(s = uldSimState) { s.gradeReport = null; }

export function selectQueueItem(id, s = uldSimState) {
  if (!s.queue.some(q => q.id === id && !q.placed)) return false;
  s.selectedQueueId = id;
  resetHandling(s);
  return true;
}

// ---------------------------------------------------------------- Bám mép và đặt hàng
const SNAP = 6;

// Phạm vi tâm kiện được phép di chuyển: cho lấn ra ngoài mép một chút để thấy lỗi nhô
export function clampCursor(uld, dims, x, z) {
  const o = uld.over || { left: 0, right: 0 }, slack = 14;
  const hx = dims.lCm / 2, hz = dims.wCm / 2;
  const lim = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  return {
    x: lim(x, -uld.usableL / 2 - o.left + hx - slack, uld.usableL / 2 + o.right - hx + slack),
    z: lim(z, -uld.usableW / 2 + hz - slack, uld.usableW / 2 - hz + slack)
  };
}

// Kéo nhẹ kiện vào mép mâm, đường giữa, mép kiện bên cạnh hoặc mạch nối giữa hai kiện (xếp gạch)
export function snapCursor(uld, dims, x, z, placed) {
  const layers = placed.flatMap(it => itemLayers(it));
  const axis = (v, half, lo, hi, other, otherHalf, a, b) => {
    const cand = [lo + half, hi - half, 0];
    for (const l of layers) {
      const near = spanOverlap(other - otherHalf, other + otherHalf, l[b + '0'], l[b + '1']) > -8;
      if (!near) continue;
      cand.push(l[a + '0'] - half, l[a + '1'] + half, l[a + '0'] + half, l[a + '1'] - half, l[a + '0'], l[a + '1']);
    }
    let best = v, gap = SNAP;
    for (const c of cand) { const d = Math.abs(c - v); if (d < gap) { gap = d; best = c; } }
    return best;
  };
  const c = clampCursor(uld, dims, x, z);
  const nx = axis(c.x, dims.lCm / 2, -uld.usableL / 2, uld.usableL / 2, c.z, dims.wCm / 2, 'x', 'z');
  const nz = axis(c.z, dims.wCm / 2, -uld.usableW / 2, uld.usableW / 2, nx, dims.lCm / 2, 'z', 'x');
  return { x: round1(nx), z: round1(nz) };
}

// Kiện sắp đặt tại con trỏ: kích thước, độ cao, có nhô khung hay chênh vênh không
export function previewItem(s = uldSimState, at = { x: s.cursorXCm, z: s.cursorZCm }) {
  const tplId = activeTemplateId(s);
  if (!tplId) return null;
  return buildItem(s, tplId, { baseId: s.baseId, spreaderId: s.spreaderId, rot90: s.rot90, laidDown: s.laidDown, xCm: at.x, zCm: at.z });
}

function buildItem(s, tplId, o) {
  const opts = { baseId: o.baseId || 'NONE', spreaderId: o.spreaderId || 'NONE', rot90: !!o.rot90, laidDown: !!o.laidDown };
  let dims = itemDims(s.uldId, tplId, opts);
  let y = restHeight(dims, o.xCm, o.zCm, s.placedItems);
  if (y > 0.5 && opts.spreaderId !== 'NONE') { // ván phân tải chỉ dùng ở tầng sàn
    opts.spreaderId = 'NONE';
    dims = itemDims(s.uldId, tplId, opts);
    y = restHeight(dims, o.xCm, o.zCm, s.placedItems);
  }
  const it = { uid: null, queueId: null, tpl: tplId, ...opts, xCm: o.xCm, zCm: o.zCm, yBottomCm: y, ...dims };
  it.contour = contourCheck(specOf(s.uldId), it);
  it.support = supportOf(it, s.placedItems).ratio;
  return it;
}

// Chỗ trống gần nhất trên sàn cho kiện tiếp theo, để kiện đang ngắm không che kiện vừa đặt (null = sàn đã kín)
export function freeSpot(s = uldSimState) {
  const id = activeTemplateId(s);
  if (!id) return null;
  const u = specOf(s.uldId), d = itemDims(s.uldId, id, s), hx = (u.usableL - d.lCm) / 2, hz = (u.usableW - d.wCm) / 2;
  if (hx < 0 || hz < 0) return null;
  let best = null, far = Infinity;
  for (let i = 0; i <= 24; i++) for (let k = 0; k <= 24; k++) {
    const x = -hx + hx * i / 12, z = -hz + hz * k / 12, r = Math.hypot(x - s.cursorXCm, z - s.cursorZCm) - z * 0.02; // bằng nhau thì chọn phía gần người xem
    if (r < far && restHeight(d, x, z, s.placedItems) < 0.5) { far = r; best = { x: round1(x), z: round1(z) }; }
  }
  return best;
}

// Lý do không đặt được (null = đặt được). Nhô khung hay chênh vênh vẫn cho đặt, để người học thấy lỗi.
export function blockReason(s = uldSimState) {
  const id = activeTemplateId(s), uld = specOf(s.uldId);
  if (!id) return 'done';
  const c = CARGO_TEMPLATES[id];
  if (uld.kind === 'container' && c.mode === 'forklift') return 'container';
  if (c.mode === 'forklift' && s.spreaderId !== 'NONE' && !spreaderFit(uld, s.spreaderId, s.rot90)) return 'spreader';
  return null;
}

export function placeItem(s = uldSimState) {
  if (blockReason(s)) return null;
  const c = clampCursor(specOf(s.uldId), itemDims(s.uldId, activeTemplateId(s), s), s.cursorXCm, s.cursorZCm);
  const it = previewItem(s, c);
  it.uid = 'u' + (uidSeq++);
  it.queueId = s.missionId === 'FREE' ? null : s.selectedQueueId;
  s.placedItems.push(it);
  if (it.queueId) {
    s.queue.find(q => q.id === it.queueId).placed = true;
    s.selectedQueueId = s.queue.find(q => !q.placed)?.id || null;
    resetHandling(s);
  }
  touchBuild(s);
  return it;
}

export function undoLast(s = uldSimState) {
  const it = s.placedItems.pop();
  if (!it) return null;
  if (it.queueId) {
    const q = s.queue.find(x => x.id === it.queueId);
    if (q) q.placed = false;
    s.selectedQueueId = it.queueId;
    Object.assign(s, { baseId: it.baseId, spreaderId: it.spreaderId, rot90: it.rot90, laidDown: it.laidDown });
  }
  Object.assign(s, { cursorXCm: it.xCm, cursorZCm: it.zCm, isDemo: s.placedItems.length ? s.isDemo : false });
  touchBuild(s);
  return it;
}

// Gợi ý cho kiện đang chọn: đế kê, ván và vị trí của bản mẫu
export function applyHint(s = uldSimState) {
  const ideal = missionOf(s)?.manifest.find(x => x.id === s.selectedQueueId)?.ideal;
  if (!ideal) return false;
  Object.assign(s, {
    baseId: ideal.baseId || 'NONE', spreaderId: ideal.spreaderId || 'NONE', rot90: !!ideal.rot90, laidDown: false,
    cursorXCm: ideal.xCm, cursorZCm: ideal.zCm, hints: s.hints + 1
  });
  touchBuild(s);
  return true;
}

// Dựng sẵn bản mẫu để xem. isDemo = true nên không bao giờ tính là đã đạt.
export function buildDemo(s = uldSimState) {
  const m = missionOf(s) || ULD_MISSIONS[0];
  initUldMission(m.id, s);
  for (const e of m.manifest) {
    s.selectedQueueId = e.id;
    Object.assign(s, { baseId: e.ideal.baseId || 'NONE', spreaderId: e.ideal.spreaderId || 'NONE', rot90: !!e.ideal.rot90, laidDown: false, cursorXCm: e.ideal.xCm, cursorZCm: e.ideal.zCm });
    placeItem(s);
  }
  Object.assign(s, m.finish, { isDemo: true, step: 'check' });
  const heavy = heavyKg(s);
  if (heavy) s.strapCounts = strapCountsFor(heavy, s.strapId, s.strapAngleDeg);
  s.gradeReport = analyzeUldBuild(s);
  return s;
}

export const heavyKg = (s = uldSimState) => s.placedItems.reduce((n, it) => n + (it.wtKg >= HEAVY_KG ? it.wtKg : 0), 0);

// ---------------------------------------------------------------- Chấm điểm
const DIR = { fwd: ['前', 'trước', 'forward'], aft: ['後', 'sau', 'aft'], lat: ['左右', 'ngang', 'sideways'], up: ['上', 'lên trên', 'upward'] };
const nm = it => CARGO_TEMPLATES[it.tpl];
const num = (n, lang) => Math.round(n).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US');

// Thể tích lòng ULD (cm³), có trừ phần bị cắt theo biên dạng
function usableVolume(u) {
  if (u.kind === 'pallet') {
    const t = u.taper, run = t.axis === 'x' ? u.usableW : u.usableL;
    return u.usableL * u.usableW * u.maxH - (t.to - t.from) * (u.maxH - t.low) * run;
  }
  const over = u.over.left + u.over.right;
  return (u.usableL * u.maxH + over * (u.maxH - u.knee / 2)) * u.usableW;
}

export function analyzeUldBuild(s = uldSimState) {
  const uld = specOf(s.uldId), items = s.placedItems, limit = getEffectiveFloorLimit(uld);
  const faults = [], flags = new Map();
  const flag = (it, k) => flags.set(it.uid, { ...(flags.get(it.uid) || {}), [k]: true });
  const fault = (code, pts, critical, ja, vi, en) => faults.push({ code, pts, critical, ja, vi, en });

  let cargoKg = 0, auxKg = 0, mx = 0, mz = 0, vol = 0, brick = 0, over = 0, loose = 0;
  const support = new Map(items.map(it => [it.uid, supportOf(it, items)]));
  for (const it of items) {
    cargoKg += it.wtKg; auxKg += it.baseWtKg + it.spreaderWtKg;
    mx += it.totalWtKg * it.xCm; mz += it.totalWtKg * it.zCm;
    vol += it.cargo.l * it.cargo.w * it.cargo.h;
    if (contourCheck(uld, it).overhang) { over++; flag(it, 'overhang'); }
    const sup = support.get(it.uid);
    if (sup.by.length >= 2) brick++;
    if (sup.ratio < MIN_SUPPORT) { loose++; flag(it, 'unstable'); }
  }

  // Trọng lượng dồn từ trên xuống, chia theo phần diện tích đỡ
  const carried = new Map(items.map(it => [it.uid, 0])), above = new Map(items.map(it => [it.uid, 0]));
  for (const it of [...items].sort((a, b) => b.yBottomCm - a.yBottomCm)) {
    const sup = support.get(it.uid), sum = sup.by.reduce((n, x) => n + x.area, 0) || 1;
    for (const { low, area } of sup.by) {
      carried.set(low.uid, carried.get(low.uid) + (it.totalWtKg + carried.get(it.uid)) * area / sum);
      above.set(low.uid, Math.max(above.get(low.uid), above.get(it.uid) + 1));
    }
  }
  let peak = 0, peakItem = null;
  for (const it of items) {
    if (it.yBottomCm > 0.5) continue;
    const p = floorPressure({ loadKg: it.wtKg + it.baseWtKg + carried.get(it.uid), footM2: it.lCm * it.wCm / 1e4, spreaderId: it.spreaderId });
    if (p.kgM2 > peak) { peak = p.kgM2; peakItem = it; }
  }

  // --- Trừ điểm ---
  if (!items.length) fault('EMPTY', 100, true, 'まだ何も積んでいません', 'Chưa xếp kiện nào', 'Nothing is loaded yet');
  const left = s.missionId === 'FREE' ? 0 : s.queue.filter(q => !q.placed).length;
  if (left && items.length) fault('UNPLACED', left * 12, true, `まだ${left}個残っています`, `Còn ${left} kiện chưa xếp`, `${left} item${left > 1 ? 's' : ''} not loaded yet`);
  const grossKg = uld.tareKg + cargoKg + auxKg;
  if (grossKg > uld.maxGrossKg) fault('GROSS', 30, true,
    `総重量 ${num(grossKg)} kg が上限 ${num(uld.maxGrossKg)} kg を超えています`,
    `Tổng trọng lượng ${num(grossKg, 'vi')} kg vượt giới hạn ${num(uld.maxGrossKg, 'vi')} kg`,
    `Gross weight ${num(grossKg)} kg is over the ${num(uld.maxGrossKg)} kg limit`);
  if (over) fault('OVERHANG', over * 22, true, `${over}個がコンター（許容枠）からはみ出しています`, `${over} kiện nhô ra ngoài khung cho phép`, `${over} item${over > 1 ? 's stick' : ' sticks'} out of the contour`);

  const bare = items.filter(it => nm(it).mode === 'forklift' && it.yBottomCm <= 0.5 && it.baseId === 'NONE' && it.spreaderId === 'NONE');
  if (bare.length) {
    bare.forEach(it => flag(it, 'noBase'));
    fault('NO_BASE', 25, true, `「${nm(bare[0]).ja}」が直置きです。パレットか補強板が必要です`, `"${nm(bare[0]).vi}" đặt thẳng lên mâm, phải có đế kê hoặc ván phân tải`, `"${nm(bare[0]).en}" sits straight on the deck; it needs a pallet, skid or spreader`);
  }
  const floorExceeded = peak > limit;
  if (floorExceeded) {
    flag(peakItem, 'floor');
    fault('FLOOR', 25, true, `床荷重 ${num(peak)} kg/m² が上限 ${num(limit)} kg/m² を超えています`, `Tải sàn ${num(peak, 'vi')} kg/m² vượt giới hạn ${num(limit, 'vi')} kg/m²`, `Floor load ${num(peak)} kg/m² is over the ${num(limit)} kg/m² limit`);
  }
  // Độ lệch tâm tính theo % chiều dài/rộng đáy (ISO 21785), vỏ ULD nằm ở tâm
  const cgX = items.length ? mx / grossKg : 0, cgZ = items.length ? mz / grossKg : 0;
  const pct = { x: round1(Math.abs(cgX) / uld.baseL * 100), z: round1(Math.abs(cgZ) / uld.baseW * 100) };
  const cgBad = ['x', 'z'].filter(k => pct[k] > uld.cgLimitPct[k]);
  for (const k of cgBad) fault('CG_' + k.toUpperCase(), 16, true,
    `重心が${k === 'x' ? '長さ' : '幅'}方向に ${pct[k]}% ずれています（${uld.cgLimitPct[k]}%以内）`,
    `Trọng tâm lệch ${String(pct[k]).replace('.', ',')}% theo chiều ${k === 'x' ? 'dài' : 'rộng'} (cho phép ${uld.cgLimitPct[k]}%)`,
    `Centre of gravity is ${pct[k]}% off ${k === 'x' ? 'lengthwise' : 'sideways'} (limit ${uld.cgLimitPct[k]}%)`);
  if (loose) fault('UNSTABLE', loose * 12, true, `${loose}個の足場が足りず、崩れるおそれがあります`, `${loose} kiện kê chênh vênh, dễ sập`, `${loose} item${loose > 1 ? 's are' : ' is'} poorly supported and may fall`);

  for (const it of items) {
    const c = nm(it), sup = support.get(it.uid), base = BASE_PALLET_CATALOG[it.baseId];
    if (it.laidDown && c.marks.includes('THIS_SIDE_UP')) { flag(it, 'care'); fault('SIDE_UP', 15, true, `「${c.ja}」は天地無用です。横倒しにできません`, `"${c.vi}" có nhãn 天地無用, không được đặt nằm`, `"${c.en}" is marked This Side Up and cannot lie on its side`); }
    if (it.tpl === 'HEAVY_TUNA_380' && !base.waterproofPan) { flag(it, 'care'); fault('TUNA_PAN', 15, true, 'マグロはツナパンに載せます（塩水で機体が腐食します）', 'Cá ngừ phải kê trên khay ツナパン, nước muối rò ra làm rỉ tàu bay', 'Tuna needs a tuna pan: leaking salt water corrodes the aircraft'); }
    if (it.tpl === 'HEAVY_BIKE_260' && !base.bikeSkid) { flag(it, 'care'); fault('BIKE_SKID', 15, true, 'バイクは専用のバイクスキッドに載せます', 'Mô tô phải kê trên khung バイクスキッド', 'The motorcycle needs its bike skid'); }
    if (above.get(it.uid) && c.marks.includes('NO_TOP')) { flag(it, 'crushed'); fault('NO_TOP', 15, true, `「${c.ja}」の上に荷物が載っています`, `Có kiện chồng lên "${c.vi}"`, `Something is stacked on "${c.en}"`); }
    if (above.get(it.uid) > 1 && c.marks.includes('STACK_MAX_2')) { flag(it, 'crushed'); fault('STACK_2', 15, true, `「${c.ja}」は2段までです`, `"${c.vi}" chỉ được chồng 2 tầng`, `"${c.en}" may only be stacked 2 high`); }
    const light = sup.by.find(({ low }) => it.totalWtKg > low.totalWtKg + 4);
    if (light) { flag(light.low, 'crushed'); fault('HEAVY_TOP', 15, true, `${it.wtKg}kgの荷物が${light.low.wtKg}kgの荷物の上にあります（重い物は下）`, `Kiện ${it.wtKg} kg đè lên kiện ${light.low.wtKg} kg (hàng nặng phải ở dưới)`, `A ${it.wtKg} kg item sits on a ${light.low.wtKg} kg one (heavy goes below)`); }
  }

  const wet = items.some(it => nm(it).marks.includes('WET')), dry = items.some(it => nm(it).marks.includes('KEEP_DRY'));
  if (!s.waterproof && (wet || (dry && uld.kind === 'pallet'))) fault('SHEET', 10, false, '防水シートがありません（水物・水濡れ厳禁の荷物あり）', 'Chưa có bạt chống nước (có hàng ướt hoặc hàng kỵ nước)', 'No plastic sheet (there is wet or keep-dry cargo)');

  const heavy = heavyKg(s), strapReport = calcStrapRestraint({ cargoKg: heavy, strapId: s.strapId, counts: s.strapCounts, angleDeg: s.strapAngleDeg });
  if (uld.kind === 'pallet' && heavy && !s.tiedown) fault('NO_STRAP', 20, true, '重量物にベルトが掛かっていません（ネットだけでは足りません）', 'Hàng nặng chưa chằng dây (chỉ có lưới là chưa đủ)', 'The heavy cargo is not strapped (the net alone is not enough)');
  else if (uld.kind === 'pallet' && heavy && !strapReport.pass) {
    const d = i => strapReport.missingDirs.map(k => DIR[k][i]);
    fault('STRAP_SHORT', 20, true, `${d(0).join('・')}方向のベルトが足りません`, `Dây chằng hướng ${d(1).join(', ')} chưa đủ`, `Not enough straps: ${d(2).join(', ')}`);
  }
  if (!s.netOrDoor && items.length) {
    if (uld.kind === 'pallet') fault('NO_NET', 15, true, 'ネットが掛かっていません', 'Chưa phủ lưới', 'The net is not on');
    else fault('NO_DOOR', 15, true, '扉が閉まっていません（クローズ・アンド・ロック）', 'Chưa đóng và khoá cửa thùng', 'The door is not closed and locked');
  }
  if (s.hints) fault('HINT', s.hints * 5, false, `ヒントを${s.hints}回使いました`, `Đã dùng gợi ý ${s.hints} lần`, `Hint used ${s.hints} time${s.hints > 1 ? 's' : ''}`);

  const score = Math.max(0, 100 - faults.reduce((n, f) => n + f.pts, 0));
  return {
    uld, grossKg, cargoKg, auxKg, cgXCm: round1(cgX), cgZCm: round1(cgZ), cgPct: pct, cgOk: !cgBad.length,
    volPct: Math.min(100, Math.round(vol / usableVolume(uld) * 100)), peakFloorKgM2: peak, floorLimitKgM2: limit, floorExceeded,
    overhangCount: over, unstableCount: loose, brickPairs: brick, heavyKg: heavy, strapReport,
    faults, flags, score, passed: score >= ULD_PASS_SCORE && !faults.some(f => f.critical)
  };
}

initUldMission('ULD_M1');
