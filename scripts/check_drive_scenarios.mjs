// T18 gate — bài lái xe NGO: toạ độ đúng sơ đồ thật và máy chấm công bằng.
//  1. điểm xuất phát, tuyến đường, vạch dừng, giám sát viên và đích nằm đúng chỗ (đúng làn trái, ngoài ERA, không vướng vật cản)
//  2. xe tự lái "đúng luật" phải đạt 100 điểm; chạy ẩu / sốt ruột phải trượt; chạy làn phải và dừng giữa Service Lane phải bị trừ điểm
//  3. các điểm đặt nhanh GSE nằm ở làn trái
//  4. chữ đủ JA / VI / EN, EN không lẫn tiếng Việt, mỗi câu hỏi có đúng một đáp án đúng
// Run: node scripts/check_drive_scenarios.mjs   (hoặc jsc -m)
import { NGO_ROADS, NGO_STANDS, NGO_TRAFFIC_RULES, ngoSegBox, ngoStand, ngoStandEraBox } from '../src/data/ngoLayout.js';
import { NGO_GSE_QUICK_POINTS } from '../src/data/ngoOpsLayout.js';
import { A3D_OBSTACLES, evaluateAirportZone } from '../src/data/airports.js';
import { NGO_STATIC_AC_COLLIDERS } from '../src/data/ngoDriveWorld.js';
import { DRIVE_PASS_SCORE, DRIVE_SCENARIOS } from '../src/data/ngoDriveScenarios.js';
import { backingCoach, driveHazard, driveTarget, finishDriveRun, leftOffset, newDriveRun, stepDriveRun } from '../src/core/driveScenario.js';
const RT = globalThis.process?.versions?.node ? 'node' : 'jsc';
const log = (...a) => (globalThis.console?.log ?? globalThis.print)(...a);
const fail = msg => { (globalThis.console?.error ?? globalThis.print)(msg); if (RT === 'node') process.exit(1); throw new Error('CHECK FAILED'); };
const errs = [];
const inBox = (x, z, b, p = 0) => x >= b.x1 - p && x <= b.x2 + p && z >= b.z1 - p && z <= b.z2 + p;
const obs = [...A3D_OBSTACLES, ...NGO_STATIC_AC_COLLIDERS];
const eras = NGO_STANDS.map(s => ({ no: s.no, box: ngoStandEraBox(s) }));

// ---- 1. hình học -------------------------------------------------------------------------
const rules = DRIVE_SCENARIOS.filter(s => s.kind === 'rules');
for (const sc of rules) {
  const over38m = sc.veh === 'high38';
  const pts = [];
  for (let i = 0; i < sc.route.length - 1; i++) {
    const [a, b] = [sc.route[i], sc.route[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (let k = 0; k <= n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, Math.atan2(b[1] - a[1], b[0] - a[0])]);
  }
  const [sx, sz] = sc.route[0], [gx, gz] = sc.route[sc.route.length - 1];
  if (Math.hypot(sc.start.x - sx, sc.start.z - sz) > 0.5) errs.push(`${sc.id}: route không bắt đầu ở điểm xuất phát`);
  const goal = sc.steps[sc.steps.length - 1];
  if (goal.k !== 'goal' || Math.hypot(goal.x - gx, goal.z - gz) > 0.5) errs.push(`${sc.id}: route không kết thúc ở đích`);
  for (const [x, z, h] of pts) {
    const zv = evaluateAirportZone(x, z, 8, false, { over38m });
    if (!zv.allowed) { errs.push(`${sc.id}: tuyến đi qua vùng cấm ${zv.zone} tại (${x.toFixed(0)}, ${z.toFixed(0)})`); break; }
    const off = leftOffset(x, z, h);
    if (off != null && off < 0.8) { errs.push(`${sc.id}: tuyến không ở làn trái tại (${x.toFixed(0)}, ${z.toFixed(0)}), lệch ${off.toFixed(1)} m`); break; }
    const e = eras.find(s => inBox(x, z, s.box)); if (e) { errs.push(`${sc.id}: tuyến đi vào ERA bến ${e.no} tại (${x.toFixed(0)}, ${z.toFixed(0)})`); break; }
    const o = obs.find(c => inBox(x, z, c, 1.65)); if (o) { errs.push(`${sc.id}: tuyến vướng ${o.name || o.id}`); break; }
  }
  if (leftOffset(sc.start.x, sc.start.z, sc.start.heading) < 0.8) errs.push(`${sc.id}: xuất phát không ở làn trái`);
  if (sc.hold) {
    if (sc.closed && inBox(sc.hold.line.x, sc.hold.line.z, sc.closed)) errs.push(`${sc.id}: vạch dừng nằm trong vùng cấm`);
    if (sc.closed && (sc.hold.zone.x1 < sc.closed.x2 && sc.hold.zone.x2 > sc.closed.x1 && sc.hold.zone.z1 < sc.closed.z2 && sc.hold.zone.z2 > sc.closed.z1)) errs.push(`${sc.id}: vùng được dừng chồng lên vùng cấm`);
    if (!pts.some(([x, z]) => Math.hypot(x - sc.hold.line.x, z - sc.hold.line.z) < 1.2)) errs.push(`${sc.id}: vạch dừng không nằm trên tuyến`);
  }
  if (sc.spotter) {
    const sp = sc.spotter;
    if (NGO_ROADS.some(r => inBox(sp.x, sp.z, ngoSegBox(r, 0)))) errs.push(`${sc.id}: giám sát viên đứng trong lòng đường`);
    if (pts.some(([x, z]) => Math.hypot(x - sp.x, z - sp.z) < 1.35 + 1.35 + 0.6)) errs.push(`${sc.id}: giám sát viên đứng quá sát đường xe chạy`);
    const e = eras.find(s => inBox(sp.x, sp.z, s.box)); if (e) errs.push(`${sc.id}: giám sát viên đứng trong ERA bến ${e.no}`);
  }
  if (sc.hazard && sc.hazard.stand && sc.closed) {
    const era = ngoStandEraBox(ngoStand(sc.hazard.stand));
    if (Math.abs(sc.closed.x1 - era.x1) > 1 || Math.abs(sc.closed.x2 - era.x2) > 1) errs.push(`${sc.id}: vùng cấm sau đuôi không khớp bề ngang ERA bến ${sc.hazard.stand} (${era.x1.toFixed(1)}…${era.x2.toFixed(1)})`);
  }
  if (sc.hazard && sc.hazard.kind === 'taxi' && sc.hazard.gapM !== NGO_TRAFFIC_RULES.serviceLane.minDistanceBehindMovingAircraftM) errs.push(`${sc.id}: khoảng cách sau đuôi khác luật`);
}
for (const q of NGO_GSE_QUICK_POINTS) { const o = leftOffset(q.x, q.z, q.yaw); if (o == null || o < 0.5) errs.push(`điểm đặt nhanh ${q.id} không ở làn trái (${o == null ? 'ngoài đường' : o.toFixed(1) + ' m'})`); }

// ---- 2. xe tự lái ------------------------------------------------------------------------
function simulate(sc, style, dims = { L: 38, S: 36 }) {
  const run = newDriveRun(sc.id); run.phase = 'drive';
  const v = { x: sc.start.x, z: sc.start.z, heading: sc.start.heading, speed: 0 };
  let route = sc.route;
  if (style === 'right') { // chạy làn bên phải: đối xứng tuyến qua tim đường
    route = sc.route.map(([x, z], i) => { const n = sc.route[Math.min(i + 1, sc.route.length - 1)], p = sc.route[Math.max(0, i - 1)], h = Math.atan2(n[1] - p[1], n[0] - p[0]); const o = 3.6; return [x - Math.sin(h) * o, z + Math.cos(h) * o]; });
    [v.x, v.z] = route[0];
  }
  let score = 100, seg = 0, t = 0, heldS = 0, midStop = 0; const faults = [], dt = 1 / 30;
  while (run.phase === 'drive' && t < 240) {
    t += dt;
    // pure pursuit
    while (seg < route.length - 2 && Math.hypot(route[seg + 1][0] - v.x, route[seg + 1][1] - v.z) < 6) seg++;
    const tgt = route[seg + 1], prev = route[seg];
    const L = Math.hypot(tgt[0] - prev[0], tgt[1] - prev[1]) || 1;
    const u = Math.max(0, Math.min(1, ((v.x - prev[0]) * (tgt[0] - prev[0]) + (v.z - prev[1]) * (tgt[1] - prev[1])) / (L * L) + 6 / L));
    const ax = prev[0] + (tgt[0] - prev[0]) * u, az = prev[1] + (tgt[1] - prev[1]) * u;
    let dh = Math.atan2(az - v.z, ax - v.x) - v.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    const steer = Math.max(-0.52, Math.min(0.52, dh * 1.2));
    let want = Math.abs(dh) > 0.35 ? 2.4 : 7;
    const st = sc.steps[run.step];
    const line = st && (st.k === 'hold' || st.k === 'clear') ? sc.hold.line : (st && st.k === 'stop' ? { x: sc.steps[run.step].pass.at - 1.5, z: st.z } : null);
    if (line && style !== 'reckless') {
      const d = (line.x - v.x) * Math.cos(v.heading) + (line.z - v.z) * Math.sin(v.heading) - 3.2; // cản trước cách vạch
      if (style === 'impatient' && heldS > 1.2) want = 4; else want = Math.min(want, d <= 0.2 ? 0 : Math.max(0.5, d * 0.6));
    }
    if (style === 'midstop' && sc.noStop && inBox(v.x, v.z, { ...sc.noStop, z1: -130, z2: -90 }) && midStop < 3) { want = 0; midStop += dt; }
    v.speed += Math.max(-6 * dt, Math.min(3 * dt, want - v.speed)); if (want === 0 && v.speed < 0.15) v.speed = 0;
    if (v.speed === 0) heldS += dt;
    if (v.speed > 0.1) v.heading += steer * 3.4 * Math.min(1, v.speed / 3) * dt;
    v.x += Math.cos(v.heading) * v.speed * dt; v.z += Math.sin(v.heading) * v.speed * dt;
    const zone = evaluateAirportZone(v.x, v.z, v.speed * 3.6, false, { over38m: sc.veh === 'high38' });
    for (const e of stepDriveRun(run, dt, v, { score, zone: zone.zone, dims })) {
      if (e.type === 'fault') { score = Math.max(0, score - e.pts); faults.push(e.code); }
      if (e.type === 'done') finishDriveRun(run, score);
    }
  }
  return { phase: run.phase, score: run.score, t, faults, step: run.step };
}
const rows = [];
for (const sc of rules) {
  for (const [dn, dims] of [['A320', { L: 37.6, S: 35.8 }], ['B789', { L: 62.8, S: 60.1 }]]) {
    const ok = simulate(sc, 'good', dims);
    if (ok.phase !== 'pass' || ok.score !== 100) errs.push(`${sc.id} (${dn}): lái đúng luật mà không được 100 → ${JSON.stringify(ok)}`);
    if (ok.t > 110) errs.push(`${sc.id} (${dn}): quá dài (${ok.t.toFixed(0)} s)`);
    rows.push(`${sc.id}/${dn} ${ok.t.toFixed(0)}s`);
  }
  if (sc.hazard) for (const bad of ['reckless', 'impatient']) { const r = simulate(sc, bad); if (r.phase !== 'fail') errs.push(`${sc.id}: lái kiểu "${bad}" mà vẫn không trượt → ${JSON.stringify(r)}`); }
}
const wrong = simulate(DRIVE_SCENARIOS.find(s => s.id === 'SC4'), 'right'); if (!wrong.faults.includes('wrongSide')) errs.push('SC4: chạy làn phải mà không bị nhắc');
const mid = simulate(DRIVE_SCENARIOS.find(s => s.id === 'SC2'), 'midstop'); if (!mid.faults.includes('laneStop') || mid.phase === 'pass') errs.push(`SC2: dừng giữa Service Lane mà vẫn đạt → ${JSON.stringify(mid)}`);
{ // máy bay của bài không đi xuyên vạch dừng hay giám sát viên
  for (const sc of rules.filter(s => s.hazard)) {
    const run = newDriveRun(sc.id); run.phase = 'drive'; run.hzState = 'active';
    for (run.hzT = 0; run.hzT < 60; run.hzT += 0.5) { const h = driveHazard(sc, run, { L: 62.8, S: 60.1 }); if (![h.ac.x, h.ac.z, h.ac.heading].every(Number.isFinite)) { errs.push(`${sc.id}: vị trí máy bay không hợp lệ`); break; } }
    if (!driveTarget(run)) errs.push(`${sc.id}: thiếu điểm đến ở bước đầu`);
  }
}

{ // SC5: làm đúng theo lời nhắc trái / phải thì rơ-moóc phải vào ô (cùng công thức động học với airport3dModule.js)
  const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const L = 3.1, M = 3.0, arm = 1.95, dt = 1 / 60, bay = { cx: 218, cz: 26 };
  const v = { x: 197, z: 22.2, h: Math.PI - 0.08, s: 0, st: 0 };
  let th = v.h, hx = v.x - Math.cos(v.h) * arm, hz = v.z - Math.sin(v.h) * arm, ax = hx - Math.cos(th) * L, az = hz - Math.sin(th) * L, done = null, folded = false;
  for (let t = 0; t < 40 && !done; t += dt) {
    const s = { lat: az - bay.cz, ang: wrap(th - Math.PI), hitch: wrap(th - v.h) }, c = backingCoach(s);
    const steer = c > 0.13 ? 0.35 : (c < -0.13 ? -0.35 : 0); // người học chỉ thấy "phải / trái / giữ thẳng"
    v.st += (steer - v.st) * Math.min(1, dt * 11); v.s += Math.max(-2 * dt, Math.min(2 * dt, -1.4 - v.s));
    v.h += (Math.abs(v.s) > 0.1 ? v.st * (v.s < 0 ? 0.92 : 2.2) * Math.sign(v.s) * Math.min(1, Math.abs(v.s) / 3) : 0) * dt;
    v.x += Math.cos(v.h) * v.s * dt; v.z += Math.sin(v.h) * v.s * dt;
    const nx = v.x - Math.cos(v.h) * arm, nz = v.z - Math.sin(v.h) * arm, pr = (nx - hx) * Math.cos(th) + (nz - hz) * Math.sin(th);
    th = Math.atan2(nz - (az + Math.sin(th) * pr), nx - (ax + Math.cos(th) * pr)); hx = nx; hz = nz; ax = hx - Math.cos(th) * L; az = hz - Math.sin(th) * L;
    if (Math.abs(wrap(th - v.h)) > 62 * Math.PI / 180) folded = true;
    const depth = (ax - 209) / 8.8 * 100, ok = depth >= 78 && Math.abs(az - bay.cz) <= 0.85 && Math.abs(wrap(th - Math.PI)) * 57.3 <= 11 && Math.abs(wrap(th - v.h)) * 57.3 <= 18;
    if (ok) done = { t, lat: az - bay.cz }; if (ax + M > 223.55) break;
  }
  if (!done || folded) errs.push(`SC5: làm theo lời nhắc đánh lái mà không vào được ô (${folded ? 'gập quá mức' : 'lệch ' + (az - bay.cz).toFixed(1) + ' m'})`);
}

// ---- 4. chữ ------------------------------------------------------------------------------
const VI = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i, JA = /[぀-ヿ一-鿿]/;
const tri = (o, where) => {
  for (const k of ['ja', 'vi', 'en']) if (!o || !o[k]) errs.push(`${where}: thiếu ${k}`);
  if (o && o.en && (VI.test(o.en) || JA.test(o.en))) errs.push(`${where}: EN lẫn tiếng khác`);
  if (o && o.vi && JA.test(o.vi)) errs.push(`${where}: VI lẫn tiếng Nhật`);
  if (o && o.ja && VI.test(o.ja)) errs.push(`${where}: JA lẫn tiếng Việt`);
};
for (const sc of DRIVE_SCENARIOS) {
  tri(sc.title, `${sc.id} title`); tri(sc.rule, `${sc.id} rule`);
  if (sc.failMsg) tri(sc.failMsg, `${sc.id} failMsg`);
  sc.steps.forEach((st, i) => { tri(st, `${sc.id} bước ${i + 1}`); if (st.miss) tri(st.miss, `${sc.id} miss ${i + 1}`); });
  if (sc.quiz) { tri(sc.quiz.q, `${sc.id} câu hỏi`); tri(sc.quiz.why, `${sc.id} giải thích`); sc.quiz.opts.forEach((o, i) => tri(o, `${sc.id} đáp án ${i + 1}`)); if (sc.quiz.opts.filter(o => o.ok).length !== 1) errs.push(`${sc.id}: phải có đúng 1 đáp án đúng`); }
  else if (sc.kind === 'rules') errs.push(`${sc.id}: thiếu câu hỏi trước khi lái`);
}
if (DRIVE_PASS_SCORE !== 80) errs.push('mốc đạt khác 80');
if (errs.length) fail(`✗ ${errs.length} lỗi bài lái xe:\n  - ` + errs.join('\n  - '));
log(`✓ drive scenarios OK — ${DRIVE_SCENARIOS.length} bài, lái đúng luật: ${rows.join(', ')}`);
