// T18 — Trang Turnaround: cho xe phục vụ chạy hết quy trình quanh từng loại tàu, theo nhiều thứ tự bấm hợp lệ.
// Lỗi khi: hai xe chồng lên nhau (lúc chờ, lúc chạy, lúc áp tàu), xe đè lên người đang đứng, xe đâm vào càng / động cơ / trụ ống lồng.
import { AIRCRAFT_3D_SPECS } from '../src/three3d/aircraft_3d_models.js';
import { TA_STEPS } from '../src/data/airports.js';
import { layoutStandGse, poseOnPath, stepStand, activeGse, vehicleBox, boxesHit } from '../src/three3d/standGseLayout.js';

const VERBOSE = process.argv.includes('-v'), errs = new Map();
const note = (k, m) => { const e = errs.get(k) || { n: 0, m }; e.n++; errs.set(k, e); };

const box = vehicleBox, hit = boxesHit;
const circle = (b, x, z, r) => { const dx = x - b.x, dz = z - b.z, u = Math.abs(dx * b.sn + dz * b.cs) - b.h, v = Math.abs(dx * b.cs - dz * b.sn) - b.w; return Math.hypot(Math.max(0, u), Math.max(0, v)) < r; };

// Các thứ tự bấm hợp lệ: tự nhiên + vài thứ tự trộn (có hạt giống cố định)
const orders = [];
for (let seed = 0; seed < 6; seed++) {
  let r = seed * 7919 + 13; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
  const done = [];
  while (done.length < TA_STEPS.length) { const ready = TA_STEPS.filter(s => !done.includes(s.id) && s.req.every(q => done.includes(q))); done.push(ready[seed ? Math.floor(rnd() * ready.length) : 0].id); }
  orders.push(done);
}

let sims = 0;
for (const [type, spec] of Object.entries(AIRCRAFT_3D_SPECS)) {
  if (spec.freighter) continue;
  for (const hasPbb of [true, false]) {
    const L = layoutStandGse(spec, { hasPbb }), vs = Object.values(L.gse), ids = vs.map(v => v.id), ap = spec.attachPoints;
    const body = spec.fuseRadius + 6.8;
    // Vật cố định: càng mũi, càng chính, hai động cơ, trụ xoay ống lồng
    const solid = [['càng mũi', 0, ap.noseGear.z, 0.5], ['càng phải', -spec.mainGearTrackX, spec.mainGearZOffset, 1], ['càng trái', spec.mainGearTrackX, spec.mainGearZOffset, 1],
      ['động cơ phải', -spec.engineSpanX, spec.engineZOffset, 1.6], ['động cơ trái', spec.engineSpanX, spec.engineZOffset, 1.6]];
    L.cones.forEach((c, i) => solid.push([`nón ${i + 1}`, c.x, c.z, 0.3]));
    if (hasPbb) solid.push(['trụ ống lồng', body + 14.2, ap.doorL1.z + 2.2, 1]);
    for (const pace of [26, 3]) orders.forEach((order, oi) => { // 26 giây một bước, và bấm nhanh 3 giây một bước
      sims++;
      vs.forEach(v => { v.s = 0; v.hold = 0; v.dir = 0; v.ask = 0; v.wait = 0; });
      const run = (done, sec) => {
        const on = activeGse(done, ids);
        for (let t = 0; t < sec; t += 0.1) {
          stepStand(L.gse, on, 0.1);
          const bs = vs.map(v => box(poseOnPath(v, v.s), v.size));
          for (let i = 0; i < vs.length; i++) {
            for (let j = i + 1; j < vs.length; j++) if (hit(bs[i], bs[j])) {
              const st = v => (v.s < 0.01 ? 'chờ' : v.s >= v.length - 0.01 ? 'áp tàu' : on.has(v.id) ? `vào ${Math.round(v.s / v.length * 100)}%` : `ra ${Math.round(v.s / v.length * 100)}%`);
              note(`${type}${hasPbb ? '' : ' (không ống lồng)'}: ${vs[i].id} × ${vs[j].id}`, `${st(vs[i])} / ${st(vs[j])} · sau ${done[done.length - 1]} · thứ tự ${oi}`);
            }
            for (const [nm, x, z, r] of solid) if (vs[i].id !== 'tug' && circle(bs[i], x, z, r)) note(`${type}: ${vs[i].id} × ${nm}`, `${Math.round(vs[i].s / vs[i].length * 100)}% · sau ${done[done.length - 1]}`);
            if (done.includes('chock') && !done.includes('pushback')) for (const [nm, p] of Object.entries(L.crew)) {
              if ((nm === 'guidemanFwd' && !on.has('cargoFwd')) || (nm === 'guidemanCat' && !on.has('cateringR1')) || (nm === 'fueler' && !on.has('fuel')) || (nm === 'loadmaster' && !on.has('cargoFwd'))) continue;
              if (circle(bs[i], p.x, p.z, 0.35)) note(`${type}${hasPbb ? '' : ' (không ống lồng)'}: ${vs[i].id} × người ${nm}`, `${Math.round(vs[i].s / vs[i].length * 100)}% · sau ${done[done.length - 1]} · thứ tự ${oi}`);
            }
          }
        }
      };
      run([], 0.2);
      for (let k = 1; k <= order.length; k++) {
        const done = order.slice(0, k), push = order[k - 1] === 'pushback';
        run(done, push ? 40 : pace);
        const on = activeGse(done, ids);
        if (!push && pace > 20) vs.forEach(v => { if (on.has(v.id) && v.s < v.length) note(`${type}: ${v.id} không tới được chỗ áp tàu`, `${Math.round(v.s / v.length * 100)}% · sau ${done[k - 1]} · thứ tự ${oi}`); });
      }
      // Đẩy lùi: bãi phải trống và xe kéo phải vào xong trong 40 giây
      if (L.gse.tug.s < L.gse.tug.length - 0.05) note(`${type}: xe kéo đẩy không vào được vị trí`, `s=${L.gse.tug.s.toFixed(1)}`);
    });
  }
}
if (errs.size) {
  console.log(`FAIL: ${errs.size} chỗ chồng nhau`);
  [...errs].sort((a, b) => b[1].n - a[1].n).slice(0, VERBOSE ? 200 : 40).forEach(([k, e]) => console.log(`  - ${k}  [${e.n}]  ${e.m}`));
  process.exit(1);
}
console.log(`✓ stand GSE OK — ${sims} lượt phục vụ, không xe nào chồng lên xe khác, người, càng hay động cơ`);
