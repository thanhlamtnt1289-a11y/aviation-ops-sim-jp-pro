// T14 R2/R3 (Claude): pure collider data for NGO sim traffic — no three.js, testable in Node / jsc.
// Long vehicles become a row of circles along their axis (capsule) so driving past a bus's side is not a false hit.
// T14 R3: incident names for sim vehicle types (JA / VI / EN)
export const SIM_VEH_NAMES = {
  bus: ['ランプバス', 'Xe buýt sân đỗ', 'Apron Bus'],
  tug: ['トーイングトラクター', 'Xe đầu kéo TT', 'Towing Tractor'],
  dolly: ['コンテナドーリー', 'Dolly hàng', 'Container Dolly'],
  fuel: ['給油車', 'Xe tiếp dầu', 'Fuel Truck'],
  catering: ['ケータリング車', 'Xe suất ăn', 'Catering Truck'],
  loader: ['ハイリフトローダー', 'Xe nâng High-Loader', 'High-Lift Loader'],
  belt: ['ベルトローダー', 'Xe băng chuyền', 'Belt Loader'],
  stairs: ['パッセンジャーステップ', 'Xe thang hành khách', 'Passenger Stairs'],
  water: ['給水車', 'Xe cấp nước', 'Water Truck'],
  lav: ['汚水車', 'Xe vệ sinh', 'Lavatory Truck'],
  patrol: ['パトロール車', 'Xe tuần tra', 'Patrol Car'],
  pushback: ['プッシュバック車', 'Xe đẩy máy bay', 'Pushback Tug'],
  cargo_truck: ['貨物トラック', 'Xe tải hàng', 'Cargo Truck'],
  fire: ['消防車', 'Xe cứu hỏa', 'Fire Truck'],
  _: ['構内車両', 'Phương tiện sân đỗ', 'Airside Vehicle']
};

/**
 * @param {Array} agents  ngoTraffic.agents()
 * @param {Array} dollyPos drawn towed-dolly positions [{id, x, z}] (optional)
 * @returns {Array<{id, kind, x, z, r, nameJa, nameVi, nameEn}>}
 */
export function simVehicleColliders(agents, dollyPos = []) {
  const out = [];
  for (const a of agents || []) {
    if (a.kind !== 'vehicle' || a.coupledTo) continue;
    const nm = SIM_VEH_NAMES[a.type] || SIM_VEH_NAMES._;
    const L = a.length || 4, W = a.width || 2;
    const r = W / 2 + 0.3;
    const n = Math.max(1, Math.ceil(L / W));
    const fx = Math.cos(a.yaw || 0), fz = Math.sin(a.yaw || 0);
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : -L / 2 + r + (L - 2 * r) * (i / (n - 1));
      out.push({ id: `sim_${a.id}`, kind: 'vehicle', x: a.x + fx * off, z: a.z + fz * off, r, nameJa: nm[0], nameVi: nm[1], nameEn: nm[2] });
    }
  }
  const nd = SIM_VEH_NAMES.dolly;
  for (const d of dollyPos || []) out.push({ id: `sim_${d.id}_dolly`, kind: 'vehicle', x: d.x, z: d.z, r: 1.2, nameJa: nd[0], nameVi: nd[1], nameEn: nd[2] });
  return out;
}
