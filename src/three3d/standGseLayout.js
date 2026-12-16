// Bố trí xe phục vụ quanh tàu bay ở trang Turnaround: ô chờ (ESA), đường vào, chỗ áp tàu, chỗ đứng của người.
// Không dùng three.js nên chạy thử được bằng Node: scripts/check_stand_gse.mjs cho xe chạy hết quy trình
// với mọi loại tàu và báo lỗi nếu hai xe chồng lên nhau hoặc xe đâm vào người.
// Hệ toạ độ của tàu bay: +z = hướng mũi, +x = bên trái (cửa khách), −x = bên phải (hàng hoá, suất ăn).

// Kích thước xe tính từ tâm: [dài phía trước, dài phía sau, nửa bề rộng] (đo từ gseLibrary3D.js)
export const GSE_SIZE = {
  gpu: [2.0, 1.7, 1.05], catering: [4.2, 4.55, 1.6], cabinClean: [4.2, 4.55, 1.6], belt: [5.2, 3.7, 1.35],
  highloader: [4.75, 4.75, 1.95], dolly_train: [5.5, 5.75, 1.25], fuel: [3.7, 3.7, 1.45], lav: [3.5, 3.4, 1.35],
  water: [3.5, 3.4, 1.35], tug: [7.6, 3.2, 1.65], stairs: [3.9, 3.9, 1.3]
};
const GAP = 0.4;

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const mix = (a, b, k) => a + wrap(b - a) * k;

export function pathLength(path) {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  return s;
}
function pointAt(path, s) {
  let left = Math.max(0, s);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= l || i === path.length - 1) { const k = l ? Math.min(1, left / l) : 1; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }; }
    left -= l;
  }
  return { ...path[path.length - 1] };
}
// Vị trí và hướng xe sau khi đi được s mét: hướng nhìn trước 3 m nên vào cua êm, 4 m cuối xoay dần về đúng hướng áp tàu
export function poseOnPath(v, s) {
  const L = v.length, p = pointAt(v.path, s), q = pointAt(v.path, Math.min(L, s + 3)), b = pointAt(v.path, Math.max(0, s - 1.5));
  let yaw = Math.hypot(q.x - b.x, q.z - b.z) < 0.05 ? v.finalYaw : Math.atan2(q.x - b.x, q.z - b.z);
  yaw = mix(v.stageYaw, yaw, Math.min(1, s / 3));
  yaw = mix(yaw, v.finalYaw, Math.max(0, 1 - (L - s) / 4));
  return { x: p.x, z: p.z, yaw };
}

// Hình chữ nhật xoay của một xe và phép thử chồng lên nhau (định lý trục phân cách)
export function vehicleBox(p, size, margin = 0) {
  const [f, r, w] = size, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), k = (f - r) / 2;
  return { x: p.x + sn * k, z: p.z + cs * k, sn, cs, h: (f + r) / 2 + margin, w: w + margin };
}
export function boxesHit(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, reach = a.h + a.w + b.h + b.w;
  if (Math.abs(dx) > reach || Math.abs(dz) > reach) return false;
  for (const [ux, uz] of [[a.sn, a.cs], [a.cs, -a.sn], [b.sn, b.cs], [b.cs, -b.sn]]) {
    const ra = Math.abs(a.sn * ux + a.cs * uz) * a.h + Math.abs(a.cs * ux - a.sn * uz) * a.w;
    const rb = Math.abs(b.sn * ux + b.cs * uz) * b.h + Math.abs(b.cs * ux - b.sn * uz) * b.w;
    if (Math.abs(dx * ux + dz * uz) >= ra + rb) return false;
  }
  return true;
}

// Tốc độ trong mô phỏng: nhanh hơn thực tế để không phải chờ, nhưng vẫn dừng hẳn cách tàu bay 5 m rồi mới bò vào
export const DOCK_STOP_M = 5, DOCK_HOLD_S = 0.75, DOCK_CREEP = 2.2;
function advance(v, dt) {
  const fast = v.fast, far = Math.max(6, v.length / 9) * (fast ? 1.6 : 1), gate = Math.max(0, v.length - DOCK_STOP_M);
  if (v.dir > 0) {
    if (v.s < gate) v.s = Math.min(gate, v.s + far * dt);
    else if (v.hold < DOCK_HOLD_S) v.hold += dt;
    else v.s = Math.min(v.length, v.s + DOCK_CREEP * dt);
    if (v.s >= v.length) v.dir = 0;
  } else if (v.dir < 0) {
    v.hold = 0;
    v.s = Math.max(0, v.s - (v.s > gate ? DOCK_CREEP * (fast ? 2.4 : 1.5) : far) * dt);
    if (v.s <= 0) v.dir = 0;
  }
}

// Trước khi lăn bánh, xe "nhìn trước" cả quãng đường: chạy thử cùng các xe đang chạy, có chồng lên nhau thì đợi
function routeClear(v, dir, all, fast) {
  const me = { ...v, dir, fast, hold: 0 }, rest = [], moving = [];
  for (const o of all) if (o !== v) (o.dir ? moving : rest).push(o.dir ? { ...o } : vehicleBox(poseOnPath(o, o.s), o.size));
  const step = 0.1;
  for (let t = 0; t < 40 && (me.dir || moving.some(o => o.dir)); t += step) {
    if (me.dir) advance(me, step);
    const b = vehicleBox(poseOnPath(me, me.s), me.size, 0.12);
    if (rest.some(r => boxesHit(b, r))) return false;
    for (const o of moving) { if (o.dir) advance(o, step); if (boxesHit(b, vehicleBox(poseOnPath(o, o.s), o.size, o.dir ? 0.9 : 0))) return false; }
  }
  return true;
}

// Một nhịp cho cả bãi. on = các xe phải có mặt. Xe kéo đẩy chỉ vào khi mọi xe khác đã về ô chờ
export function stepStand(gse, on, dt) {
  const all = Object.values(gse), fast = on.has('tug');
  for (const v of all) {
    const want = on.has(v.id) ? 1 : -1, there = want > 0 ? v.s >= v.length : v.s <= 0;
    v.ask = (v.ask || 0) - dt;
    const behind = want < 0 && (v.outAfter || []).some(id => gse[id] && gse[id].s > 0 && gse[id].dir >= 0); // xe phía trong phải lùi ra trước
    if (!there && v.dir !== want && v.ask <= 0 && !behind && !(v.id === 'tug' && want > 0 && all.some(o => o !== v && o.s > 0))) {
      v.ask = 0.25;
      v.wait = (v.wait || 0) + 0.25;
      if (routeClear(v, want, all, fast) || v.wait > 90) { v.dir = want; v.fast = fast; v.wait = 0; } // 90 giây: van an toàn, không để xe kẹt mãi
    }
    if (v.dir) advance(v, dt);
  }
}

// Xe nào phải có mặt sau khi đã làm xong danh sách bước `done` (theo thứ tự bấm)
export function activeGse(done, ids) {
  const at = id => done.indexOf(id), has = id => at(id) >= 0, n = done.length;
  if (has('pushback')) return new Set(['tug'].filter(id => ids.includes(id)));
  const recent = (id, k) => has(id) && n - at(id) <= k;     // xong việc thì rút xe, không đứng chật bãi tới lúc đẩy lùi
  const on = new Set();
  const add = (...l) => l.forEach(id => { if (ids.includes(id)) on.add(id); });
  if (has('gpu')) add('gpu');
  if (has('unload')) { add('cargoFwd', 'dollyFwd', 'dollyBulk'); add(ids.includes('bulkBelt') ? 'bulkBelt' : 'cargoAft'); }
  if (has('load')) add('cargoFwd', 'cargoAft');
  if (recent('fuel', 4)) add('fuel');
  if (recent('lav', 3)) add('lav');
  if (recent('water', 3)) add('water');
  if (has('clean') && !has('board')) add('cateringR1', 'cabinCleanL4');
  if (has('unload') || has('clean') || has('board')) add('stairsL1');
  return on;
}

export function layoutStandGse(spec, { hasPbb = true } = {}) {
  const ap = spec.attachPoints, halfL = spec.lengthM / 2, halfSpan = spec.wingspanM / 2, R = spec.fuseRadius, body = R + 6.8;
  const loader = (ap.cargoFwd.gseKind || 'belt') === 'belt' ? 'belt' : 'highloader', hl = loader === 'highloader';
  const [lf, lr, lw] = GSE_SIZE[loader], [bf, br, bw] = GSE_SIZE.belt, [df, dr, dw] = GSE_SIZE.dolly_train, [ff, , fw] = GSE_SIZE.fuel;
  const P = (x, z) => ({ x, z }), PI = Math.PI;
  const out = {};
  const add = (id, kind, path, stageYaw, finalYaw, extra = {}) => {
    const pts = path.filter((p, i) => !i || Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) > 0.05);
    out[id] = { id, kind, size: GSE_SIZE[kind], path: pts, length: pathLength(pts), stageYaw, finalYaw, s: 0, dir: 0, hold: 0, ...extra };
  };

  // ---------- Bên phải: hai hàng ô chờ trước cánh. Hàng sau gọi lúc nào cũng được; xe hàng trước chỉ đi khi ô trước mặt đã trống ----------
  const B = halfL - 4.9, A = halfL + 6.6, ahead = B - 10.2;
  const c2 = -(body + 7.85), c3 = -(body + 12.2), c4 = -(body + 16.4), c5 = -(body + 20.75);
  const wingOut = -(halfSpan + 5.8);                                   // đi vòng ngoài đầu cánh
  const R1 = ap.doorR1, F = ap.cargoFwd, Aft = ap.cargoAft, fuel = ap.fuelPort;

  // Đoạn chạy dọc làn ngoài đầu cánh, từ z0 xuống z1 (bỏ điểm đầu khi hai điểm quá gần nhau)
  const along = (x, z0, z1) => (z0 > z1 + 3 ? [P(x, z0), P(x, z1)] : [P(x, z1)]);

  const fDist = hl ? 4.15 : 3.35, fwdX = F.x - fDist;
  add('cargoFwd', loader, [P(c2, B), P(F.x - 10.5, F.z + 3.5), P(F.x - 7.5, F.z + 0.6), P(fwdX, F.z)], PI, PI / 2, { uldCode: spec.uldCode });

  const tipZ = -halfSpan * 0.22 - 0.3 - GAP;                           // nón đầu cánh: xe vòng ra sau nón rồi mới vào
  const aftX = Aft.x - fDist, bulk = hl && ap.bulkDoor, fuelZ = fuel.z + 1.85;
  // Dolly đứng sát đuôi xe nâng. Tàu thân hẹp dùng băng chuyền chỉ đủ chỗ cho một xe hành lý giữa xe suất ăn và xe nhiên liệu
  const fwdTrain = hl ? GSE_SIZE.dolly_train : [df, 2.3, dw];
  const catRear = R1.x - 3.72 - GSE_SIZE.catering[1], catLow = R1.z - GSE_SIZE.catering[2] - GAP, fuelTop = fuelZ + ff + GAP;
  let dfx = fwdX - lr - GAP - dw, dfz = F.z + (hl ? -1.15 : -0.4);
  const besideFuel = fuel.x - fw - 0.8 - dw;
  if (dfx > besideFuel && dfz - df < fuelTop) {
    if (hl || (dfx + dw > catRear && fuelTop + df + fwdTrain[1] > catLow)) dfx = besideFuel;
    else dfz = fuelTop + df;
  }
  if (dfx + dw > catRear) dfz = Math.min(dfz, catLow - fwdTrain[1]);
  add('cateringR1', 'catering', [P(Math.min(c2, dfx - dw - 0.5 - GSE_SIZE.catering[2]), A), P(R1.x - 8.5, R1.z + 6), P(R1.x - 5.8, R1.z + 1.3), P(R1.x - 3.72, R1.z)], PI, PI / 2);
  add('dollyFwd', 'dolly_train', [P(dfx, A), P(dfx, dfz)], PI, PI, { size: fwdTrain, ...(hl ? { uldCode: spec.uldCode } : { carts: 1 }) });

  // Cửa bulk chỉ có ở tàu chở container; B737, E190 dùng hai băng chuyền cho hai hầm
  let baggageX, baggageZ;
  if (bulk) {
    const bz = Math.min(ap.bulkDoor.z, Aft.z - lw - GAP - bw), bx = ap.bulkDoor.x - 3.35;
    const laneB = Math.min(wingOut, c3);
    add('bulkBelt', 'belt', [P(c3, B), P(c3, ahead), ...along(laneB, ahead - 8, bz + 5), P(bx - 6, bz + 0.6), P(bx, bz)], PI, PI / 2);
    baggageX = bx - br - 0.8 - dw;
    baggageZ = Math.min(bz - 3.9, Aft.z - lw - GAP - dr);
  } else {
    baggageX = aftX - lr - 0.8 - dw;
    baggageZ = Aft.z - 5.3;
  }
  const laneA = Math.min(wingOut, c3);
  add('dollyBulk', 'dolly_train', [P(c3, A), P(c3, B - 14), ...along(laneA, B - 21, Math.min(baggageZ + 9, tipZ - dw - 2.5)), P(Math.min(baggageX - 4.5, laneA + 7), Math.min(baggageZ + 6, tipZ - dw - 3.5)), P(baggageX, baggageZ + 1), P(baggageX, baggageZ)], PI, PI);
  add('cargoAft', loader, bulk
    ? [P(c4, A), P(c3 - 0.4, B + 2), P(c3 - 0.4, B - 12.5), ...along(laneA, B - 20, Aft.z + 2.2), P(laneA + 2.6, Aft.z), P(aftX, Aft.z)]
    : [P(c3, B), P(c3, ahead), ...along(laneA, ahead - 8, Aft.z + 2.2), P(laneA + 2.6, Aft.z), P(aftX, Aft.z)], PI, PI / 2, { uldCode: spec.uldCode });
  if (bulk) { out.bulkBelt.outAfter = ['cargoAft', 'cargoFwd']; out.dollyBulk.outAfter = ['cargoAft']; }

  const laneF = Math.min(wingOut, c4);
  add('fuel', 'fuel', [P(c4, B - 2.4), P(c4, ahead), ...along(laneF, ahead - 8, tipZ - fw + 1.6), P(laneF + 3.4, tipZ - fw), P(-(halfSpan - 1), tipZ - fw + 0.3), hl ? P(fuel.x - 2.4, fuelZ - 5) : P(fuel.x - 2.8, fuelZ - 3), P(fuel.x, fuelZ)], PI, 0);

  // Xe hút vệ sinh vòng ra sau đuôi rồi tiến vào, không cắt ngang đoàn dolly
  const laneL = Math.min(wingOut, c5), lx = -(R + 1.9), lz = ap.lavPort.z - 3.9;
  add('lav', 'lav', [P(c5, B - 1.4), P(c5, ahead), ...along(laneL, ahead - 8, -halfL), P(lx - 5, lz - 9.5), P(lx, lz - 6), P(lx, lz)], PI, 0);

  // ---------- Bên trái: xe điện, xe nước, xe dọn khoang, xe kéo đẩy; ống lồng (hoặc xe thang) ----------
  const rotX = body + 14.2, px = Math.max(halfSpan + 5.8, rotX + 3.5);  // vòng ngoài trụ xoay của ống lồng
  const gx = ap.gpuPort.x - 2.5, gz = Math.max(ap.gpuPort.z + 3.1, R1.z + 4.2);
  add('gpu', 'gpu', [P(body + 2.6, halfL + 3.3), P(1.5, halfL + 4.8), P(-2.8, halfL + 4.4), P(gx - 0.2, gz + 2.6), P(gx, gz)], -PI / 2, Math.atan2(ap.gpuPort.x - gx, ap.gpuPort.z - gz));

  const L4 = ap.doorL4, W = ap.waterPort, wz = Math.max(W.z, L4.z + GSE_SIZE.cabinClean[2] + GAP + GSE_SIZE.water[2]);
  add('water', 'water', [P(body + 8.5, halfL + 3.2), P(rotX + 0.4, halfL + 3.0), P(px, halfL - 2), P(px, wz + 6), P(W.x + 9.5, wz + 0.8), P(W.x + 3.35, wz)], PI / 2, -PI / 2);
  add('cabinCleanL4', 'cabinClean', [P(body + 18, halfL + 9.4), P(body + 18, halfL - 2), P(px, halfL - 10), P(px, L4.z - 4), P(L4.x + 10, L4.z - 0.8), P(L4.x + 3.72, L4.z)], PI, -PI / 2);
  if (!hasPbb) add('stairsL1', 'stairs', [P(ap.doorL1.x + 14, ap.doorL1.z), P(ap.doorL1.x + 3.55, ap.doorL1.z)], -PI / 2, -PI / 2);
  add('tug', 'tug', [P(body + 6.5, halfL + 8.5), P(4, halfL + 9.4), P(0.6, halfL + 8.4), P(0, halfL + 5), P(0, ap.noseGear.z + 7.15)], -PI / 2, PI);

  // Cao độ cửa / cổng phục vụ để thang nâng dừng đúng tầm
  const Y = { cateringR1: R1.y, cabinCleanL4: L4.y, cargoFwd: F.y, cargoAft: Aft.y, bulkBelt: ap.bulkDoor.y, fuel: fuel.y, lav: ap.lavPort.y, water: W.y, gpu: ap.gpuPort.y, stairsL1: ap.doorL1.y, tug: 0.6, dollyFwd: 1, dollyBulk: 1 };
  Object.values(out).forEach(v => { v.y = Y[v.id]; });

  // Chỗ đứng của người khi tàu đã chèn bánh: ngoài đường xe chạy
  const crew = {
    marshaller: P(-6.4, halfL + 5.6),
    headset: P(2.6, ap.noseGear.z + 2.6),
    watchmanL: P(W.x + 3.4, wz + 3.6),
    watchmanR: P(-(R + 2.4), ((bulk ? Math.min(ap.bulkDoor.z, Aft.z - lw - GAP - bw) : Aft.z) - bw + lz + GSE_SIZE.lav[0]) / 2),
    guidemanFwd: P(-(R + 1), F.z + lw + 0.8),
    guidemanCat: P(R1.x - 2.2, R1.z - GSE_SIZE.catering[2] - 1.2),
    loadmaster: P(dfx - dw - 1.2, F.z - 5),
    fueler: P(fuel.x + fw + 0.7, fuelZ - 1)
  };
  // Nón an toàn quanh tàu: mũi, đuôi, hai đầu cánh, phía ngoài hai động cơ
  const ex = spec.engineSpanX + 2, ez = spec.engineZOffset + 0.8;
  const cones = [P(0, halfL + 2.2), P(0, -(halfL + 2.2)), P(halfSpan + 1.5, -halfSpan * 0.22), P(-(halfSpan + 1.5), -halfSpan * 0.22), P(ex, ez), P(-ex, ez)];
  return { gse: out, crew, cones };
}

// Vùng sơn nét đứt trắng cho xe chờ (ESA), bao trọn các ô chờ ở trên: [x1, z1, x2, z2]
export function standEsaRects(halfL, fuseR) {
  const body = fuseR + 6.8;
  return [[-(body + 22.9), halfL - 11.2, -(body + 1), halfL + 12.6], [body - 1.4, halfL + 1.3, body + 12.4, halfL + 10.8]];
}

// Đường đẩy lùi: lùi thẳng khỏi vị trí đỗ rồi quặt 90°, càng chính nằm đúng tim đường lăn phía sau.
// depth = khoảng cách từ tâm tàu bay tới tim đường lăn. Mũi quay để nhà ga nằm bên trái cơ trưởng (phía người giơ chốt bypass).
export function pushbackPose(spec, depth, pb) {
  const gear = spec.mainGearZOffset, r = spec.lengthM > 50 ? 36 : 25, straight = Math.max(10, depth + gear - r), total = straight + r * Math.PI / 2;
  const k = Math.max(0, Math.min(1, pb)), s = (k * k * (3 - 2 * k)) * total;                       // khởi động và dừng êm
  const a = Math.max(0, (s - straight) / r), gx = r * (1 - Math.cos(a)), gz = gear - Math.min(s, straight) - r * Math.sin(a);
  const yaw = -a, sn = Math.sin(yaw), cs = Math.cos(yaw), nose = spec.attachPoints.noseGear.z;
  const x = gx - gear * sn, z = gz - gear * cs;
  // Xe kéo lệch góc khi bẻ lái: cần kéo nằm theo hướng chạy của càng mũi; xong thì tách ra về phía bên trái tàu
  const steer = a > 0 ? Math.min(1, a / 0.25, (Math.PI / 2 - a) / 0.25 + 0.0001) * 0.5 : 0, part = Math.max(0, (pb - 0.9) / 0.1);
  const lx = Math.sin(steer) * 7.15 + part * part * 15, lz = nose + Math.cos(steer) * 7.15 + Math.sin(part * Math.PI / 2) * 8;
  return { x, z, yaw, tug: { x: x + lx * cs + lz * sn, z: z - lx * sn + lz * cs, yaw: yaw + Math.PI + steer + part * 0.9 } };
}
