// T18 — Bài xếp ULD: bản mẫu của 6 bài phải đạt 100 điểm, lỗi nào cũng phải bị bắt, lưới/dây không xuyên qua hàng.
import * as B from '../src/core/uldBuild.js';
import * as D from '../src/data/uldBuildData.js';
import { drape, strapPath } from '../src/three3d/uldDrape.js';

const log = (...a) => (typeof console !== 'undefined' ? console.log(...a) : print(a.join(' ')));
const errs = [], ok = (c, m) => { if (!c) errs.push(m); };
const VI = /[ăâđêôơưĂÂĐÊÔƠƯàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/;
const fresh = id => B.initUldMission(id, JSON.parse(JSON.stringify(B.uldSimState)));
const put = (s, tpl, x, z, o = {}) => { s.missionId = 'FREE'; s.freeTpl = tpl; Object.assign(s, { baseId: 'NONE', spreaderId: 'NONE', rot90: false, laidDown: false, ...o, cursorXCm: x, cursorZCm: z }); return B.placeItem(s); };
const codes = s => B.analyzeUldBuild(s).faults.map(f => f.code);

// 1. Chuỗi chữ: đủ 3 ngôn ngữ, tiếng Anh không lẫn tiếng Việt
(function walk(o, path) {
  if (!o || typeof o !== 'object') return;
  for (const [a, b, c] of [['ja', 'vi', 'en'], ['nameJa', 'nameVi', 'nameEn'], ['titleJa', 'titleVi', 'titleEn'], ['noteJa', 'noteVi', 'noteEn'], ['acJa', 'acVi', 'acEn']]) {
    if (a in o || b in o || c in o) { ok(o[a] && o[b] && o[c], `${path}: thiếu ngôn ngữ (${a}/${b}/${c})`); ok(!VI.test(o[c] || ''), `${path}.${c}: lẫn tiếng Việt`); }
  }
  for (const [k, v] of Object.entries(o)) if (typeof v === 'object') walk(v, `${path}.${k}`);
})({ ...D }, 'uldBuildData');

// 2. Bản mẫu
for (const m of D.ULD_MISSIONS) {
  const s = B.buildDemo(fresh(m.id)), r = s.gradeReport, u = D.ULD_SIM_SPECS[m.uldId];
  ok(r.score === 100 && r.passed, `${m.id}: bản mẫu chỉ ${r.score} điểm (${r.faults.map(f => f.code)})`);
  ok(s.isDemo === true, `${m.id}: bản mẫu phải gắn cờ isDemo`);
  ok(m.goals.length === 3, `${m.id}: cần đúng 3 yêu cầu`);
  const L = s.placedItems.map(it => B.itemLayers(it));
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) for (const a of L[i]) for (const b of L[j]) {
    const o = ['x', 'y', 'z'].map(k => Math.min(a[k + '1'], b[k + '1']) - Math.max(a[k + '0'], b[k + '0']));
    ok(Math.min(...o) < 1.05, `${m.id}: kiện ${i + 1} và ${j + 1} lồng vào nhau`);
  }
  // Làm tay không có lưới/cửa thì không bao giờ đạt
  ok(!B.analyzeUldBuild({ ...s, netOrDoor: false, isDemo: false }).passed, `${m.id}: thiếu lưới/cửa mà vẫn đạt`);
  if (u.kind !== 'pallet') continue;
  ok(!B.heavyKg(s) || !B.analyzeUldBuild({ ...s, tiedown: false }).passed, `${m.id}: thiếu dây chằng mà vẫn đạt`);
  const boxes = L.flat().map(l => Object.fromEntries(['x0', 'x1', 'y0', 'y1', 'z0', 'z1'].map(k => [k, l[k] / 100])));
  const inside = p => boxes.some(b => p[0] > b.x0 + 1e-6 && p[0] < b.x1 - 1e-6 && p[1] > b.y0 && p[1] < b.y1 - 1e-6 && p[2] > b.z0 + 1e-6 && p[2] < b.z1 - 1e-6);
  const net = drape({ boxes, halfL: u.baseL / 200 - 0.035, halfW: u.baseW / 200 - 0.035, gap: 0.035 });
  const bad = net.strands.flatMap(x => x.pts).filter(inside).length;
  ok(!bad, `${m.id}: ${bad} điểm lưới xuyên qua hàng`);
  for (const x of [-0.6, 0, 0.4, 1]) { const p = strapPath({ boxes, axis: 'z', at: x, from: -1.1, to: 1.1 }); ok(p[0][1] === 0 && p[p.length - 1][1] === 0 && !p.some(inside), `${m.id}: dây chằng tại x=${x} sai đường`); }
}

// 3. Tải sàn (kg/m²) — khuôn 1.150 kg, đáy 90×80 cm
const P = (kg, m2, sp) => B.floorPressure({ loadKg: kg, footM2: m2, spreaderId: sp }).kgM2;
ok(P(1150, 0.72) === 1597, 'đặt thẳng phải là 1.597 kg/m²');
ok(P(1150, 0.72, 'BOARD_150x120') === 654, 'ván 150×120 phải là 654 kg/m²');
ok(P(1150, 0.72, 'PLANK_1') > 1597, 'một thanh gỗ hẹp phải làm tải sàn tăng, không phải giảm');
ok(B.getEffectiveFloorLimit(D.ULD_SIM_SPECS.AKH) === 732, 'AKH lấy giới hạn khoang A320: 732');

// 4. Trọng tâm: PGA dọc 5%, còn lại 10%
for (const u of Object.values(D.ULD_SIM_SPECS)) ok(u.cgLimitPct.z === 10 && u.cgLimitPct.x === (u.id === 'PGA' ? 5 : 10), `${u.id}: sai giới hạn lệch tâm`);
{ const s = fresh('FREE'); s.uldId = 'PGA'; put(s, 'HEAVY_ENGINE_1180', 120, 0, { baseId: 'SKID_SPREADER' }); ok(codes(s).includes('CG_X'), 'PGA lệch dọc nhiều mà không báo'); }

// 5. Từng lỗi phải bị bắt
const expect = (code, uld, build) => { const s = fresh('FREE'); s.uldId = uld; build(s); ok(codes(s).includes(code), `không bắt được lỗi ${code}: ${codes(s)}`); };
expect('OVERHANG', 'PMC_LD', s => put(s, 'BOX_STD_28', 140, 0));
expect('NO_BASE', 'PMC_LD', s => put(s, 'HEAVY_EV_480', 0, 0));
expect('FLOOR', 'PMC_LD', s => put(s, 'HEAVY_DIE_1150', 0, 0, { baseId: 'ISO_120x100' }));
expect('UNSTABLE', 'PMC_LD', s => { put(s, 'BOX_STD_28', 0, 0); put(s, 'BOX_APPAREL_14', 40, 0); });
expect('HEAVY_TOP', 'PMC_LD', s => { put(s, 'BOX_APPAREL_14', 0, 0); put(s, 'BOX_STD_28', 0, 0); });
expect('NO_TOP', 'PMC_LD', s => { put(s, 'BOX_FRAGILE_10', 0, 0); put(s, 'BOX_APPAREL_14', 0, 0); });
expect('STACK_2', 'PMC_LD', s => { put(s, 'BOX_PHARMA_18', 0, 0); put(s, 'BOX_PHARMA_18', 0, 0); put(s, 'BOX_PHARMA_18', 0, 0); });
expect('SIDE_UP', 'PMC_LD', s => put(s, 'BOX_STD_28', 0, 0, { laidDown: true }));
expect('TUNA_PAN', 'PMC_LD', s => put(s, 'HEAVY_TUNA_380', 0, 0, { baseId: 'SKID_SPREADER' }));
expect('BIKE_SKID', 'PMC_LD', s => put(s, 'HEAVY_BIKE_260', 0, 0, { baseId: 'SKID_SPREADER' }));
expect('SHEET', 'AKE', s => put(s, 'BOX_SEAFOOD_20', 0, 0));
expect('STRAP_SHORT', 'PMC_LD', s => { put(s, 'HEAVY_CNC_680', 0, 0, { baseId: 'T11_110' }); s.tiedown = true; s.strapCounts = { fwd: 0, aft: 2, lat: 2, up: 2 }; });
{ // Dồn tải: kiện trên đè xuống phải cộng vào tải sàn của kiện dưới
  const s = fresh('FREE'); s.uldId = 'PMC_LD'; put(s, 'BOX_STD_28', 0, 0); const a = B.analyzeUldBuild(s).peakFloorKgM2; put(s, 'BOX_STD_28', 0, 0); ok(B.analyzeUldBuild(s).peakFloorKgM2 === a * 2 || Math.abs(B.analyzeUldBuild(s).peakFloorKgM2 - a * 2) <= 1, 'tải sàn chưa cộng kiện xếp chồng'); }
{ // Khoảng nhô của AKE: tầng hai dùng được, sát sàn thì không
  const u = D.ULD_SIM_SPECS.AKE, box = (x, y) => ({ ...B.itemDims('AKE', 'BOX_STD_28'), xCm: x, zCm: 0, yBottomCm: y });
  ok(B.contourCheck(u, box(80, 0)).why === 'wall', 'AKE: kiện sát sàn lấn vào thành vát phải bị chặn');
  ok(!B.contourCheck(u, box(80, 50)).overhang, 'AKE: tầng trên phải xếp được vào phần nhô');
  ok(B.contourCheck(u, box(-60, 50)).overhang, 'AKE: bên trái không có phần nhô'); }
{ // Gợi ý trừ điểm, đặt thẳng xuống thùng bằng xe nâng thì bị chặn
  const s = fresh('ULD_M2'); B.applyHint(s); ok(B.analyzeUldBuild(s).faults.some(f => f.code === 'HINT' && f.pts === 5), 'gợi ý phải trừ 5 điểm');
  const c = fresh('FREE'); c.uldId = 'AKE'; c.freeTpl = 'HEAVY_CNC_680'; ok(B.blockReason(c) === 'container' && !B.placeItem(c), 'hàng nặng không được vào thùng'); }

// 6. Bám mép: sát mép mâm vẫn trong khung, sát kiện bên cạnh thì không chồng lên nhau
{ const s = fresh('FREE'); s.uldId = 'PMC_LD'; const u = D.ULD_SIM_SPECS.PMC_LD, d = B.itemDims('PMC_LD', 'BOX_STD_28');
  const e = B.snapCursor(u, d, 125, 92, []); ok(!B.contourCheck(u, { ...d, xCm: e.x, zCm: e.z, yBottomCm: 0 }).overhang, 'bám mép mâm bị nhô');
  put(s, 'BOX_STD_28', 0, 0); const n = B.snapCursor(u, d, 63, 3, s.placedItems); ok(n.x === 60 && n.z === 0 && B.restHeight(d, n.x, n.z, s.placedItems) === 0, `bám kiện bên cạnh sai: ${n.x},${n.z}`);
  s.cursorXCm = 0; s.cursorZCm = 0; const f = B.freeSpot(s); ok(f && B.restHeight(d, f.x, f.z, s.placedItems) === 0, 'freeSpot phải là chỗ trống'); }

if (errs.length) { log('FAIL:\n  ' + errs.join('\n  ')); if (typeof process !== 'undefined') process.exit(1); throw new Error('check_uld_build FAILED'); }
log(`✓ ULD build OK — ${D.ULD_MISSIONS.length} bản mẫu 100 điểm, ${Object.keys(D.CARGO_TEMPLATES).length} loại hàng, 12 loại lỗi đều bị bắt, lưới và dây không xuyên hàng`);
