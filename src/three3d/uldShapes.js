// Hình thật của thùng ULD (mét), dùng chung cho dolly, xe nâng và bài xếp ULD.
// Gốc toạ độ = tâm đáy thùng, y = 0 ở mặt dưới. Trục x = bề ngang (phía vát), trục z = chiều sâu 1,53 m.
//   AKE (LD-3)    : đáy 1,56 m, phần trên rộng 2,01 m — vát MỘT bên (+x), cao 1,63 m
//   AKH (LD-3-45) : đáy 1,56 m, phần trên rộng 2,44 m — vát HAI bên, cao 1,14 m
import * as THREE from 'three';

export const ULD_DIMS = {
  AKE: { base: 1.562, depth: 1.534, height: 1.626, knee: 0.47, left: 0, right: 0.445 },
  AKH: { base: 1.562, depth: 1.534, height: 1.143, knee: 0.43, left: 0.438, right: 0.438 }
};

// Mặt cắt ngang khép kín [x, y] theo chiều kim đồng hồ ngược. `inset` > 0: thu vào trong (để vẽ mặt trong).
export function uldProfile(code, inset = 0) {
  const d = ULD_DIMS[code] || ULD_DIMS.AKE, b = d.base / 2 - inset, top = d.height - inset, y0 = inset;
  const pts = [[-b, y0], [b, y0]];
  if (d.right) pts.push([b + d.right, d.knee]);
  pts.push([b + d.right, top], [-b - d.left, top]);
  if (d.left) pts.push([-b - d.left, d.knee]);
  return pts;
}

export function uldShape(code, inset = 0) {
  const s = new THREE.Shape();
  uldProfile(code, inset).forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}

const _cache = new Map();
// Khối thùng kín, cạnh vát nhẹ; nằm giữa theo trục z
export function uldShellGeometry(code) {
  const key = ULD_DIMS[code] ? code : 'AKE';
  if (!_cache.has(key)) {
    const d = ULD_DIMS[key], bv = 0.018;
    const g = new THREE.ExtrudeGeometry(uldShape(key, bv), { depth: d.depth - bv * 2, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -(d.depth - bv * 2) / 2);
    _cache.set(key, g);
  }
  return _cache.get(key);
}

// Bề ngang và tâm của phần trên (phía trên chỗ vát), để dán sọc và nhãn
export function uldUpper(code) {
  const d = ULD_DIMS[code] || ULD_DIMS.AKE;
  return { width: d.base + d.left + d.right, cx: (d.right - d.left) / 2, depth: d.depth, height: d.height, knee: d.knee };
}
