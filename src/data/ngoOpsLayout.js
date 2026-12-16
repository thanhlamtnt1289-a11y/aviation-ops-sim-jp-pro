// =====================================================================================
// NGO / RJGG — OPERATIONS LAYOUT (Claude, T10–T12). Built ON TOP of ngoLayout.js (scene frame).
// Dolly / ULD pools, GSE quick-placement points and the vehicle road graph used by AI traffic.
// Pools follow the real Centrair pattern seen on the satellite: ULD/dolly rows in the centre strip of each
// remote block (between the two nose lines, beside the block centre road) and in front of Int'l Cargo Terminal 1.
// scripts/check_ngo_ops.mjs proves: no pool / point touches any stand ERA, building, taxiway or taxilane OFZ.
// =====================================================================================
import { NGO_ROADS, NGO_FRAME } from './ngoLayout.js';

// Axis-aligned rectangles. axis = direction a dolly train parks along ('x' or 'z'). cap = trains of 3 bulk carts that fit.
export const NGO_DOLLY_POOLS = [
  { id: 'P200W', label: { ja: '200番台 中央ドーリー置場(西)', vi: 'Bãi dolly khối 200 (Tây)', en: 'Block 200 dolly pool (W)' }, x1: 166, x2: 185, z1: -355, z2: -160, axis: 'z', cap: 6 },
  { id: 'P200E', label: { ja: '200番台 中央ドーリー置場(東)', vi: 'Bãi dolly khối 200 (Đông)', en: 'Block 200 dolly pool (E)' }, x1: 197, x2: 216, z1: -355, z2: -160, axis: 'z', cap: 6 },
  { id: 'P300W', label: { ja: '300番台 中央ドーリー置場(西)', vi: 'Bãi dolly khối 300 (Tây)', en: 'Block 300 dolly pool (W)' }, x1: -668, x2: -648, z1: -320, z2: -160, axis: 'z', cap: 6 },
  { id: 'P300E', label: { ja: '300番台 中央ドーリー置場(東)', vi: 'Bãi dolly khối 300 (Đông)', en: 'Block 300 dolly pool (E)' }, x1: -634, x2: -615, z1: -355, z2: -160, axis: 'z', cap: 6 },
  { id: 'P400W', label: { ja: '400番台 中央ドーリー置場(西)', vi: 'Bãi dolly khối 400 (Tây)', en: 'Block 400 dolly pool (W)' }, x1: -967, x2: -948, z1: -320, z2: -160, axis: 'z', cap: 6 },
  { id: 'P400E', label: { ja: '400番台 中央ドーリー置場(東)', vi: 'Bãi dolly khối 400 (Đông)', en: 'Block 400 dolly pool (E)' }, x1: -934, x2: -915, z1: -320, z2: -160, axis: 'z', cap: 6 },
  { id: 'PICT1', label: { ja: '第一国際貨物上屋前 ULD置場', vi: 'Bãi ULD trước ICT1', en: 'ICT1 front ULD pool' }, x1: 745, x2: 1260, z1: -179.5, z2: -171, axis: 'x', cap: 14 }
];

// GSE quick-placement points (T12): where the learner's vehicle can be dropped instantly. yaw = heading in radians (scene, 0 = +x).
// Every point sits in the LEFT lane for its heading (checked by scripts/check_drive_scenarios.mjs).
export const NGO_GSE_QUICK_POINTS = [
  { id: 'R1_W', label: { ja: 'R1 西端', vi: 'Đầu Tây đường R1', en: 'R1 west end' }, x: -1240, z: 47.4, yaw: 0 },
  { id: 'R1_PIER', label: { ja: 'R1 センターピア下トンネル前', vi: 'R1 trước hầm Pier', en: 'R1 at pier tunnel' }, x: -300, z: 47.4, yaw: 0 },
  { id: 'R1_E', label: { ja: 'R1 東端（R6合流）', vi: 'Đầu Đông R1 (nhập R6)', en: 'R1 east end (R6 merge)' }, x: 400, z: 52.6, yaw: Math.PI },
  { id: 'R3N', label: { ja: '北ウイング スポット後方通行帯', vi: 'Đường sau đuôi cánh Bắc', en: 'North spot-rear lane' }, x: 100, z: -65.8, yaw: Math.PI },
  { id: 'R3S', label: { ja: '南ウイング スポット後方通行帯', vi: 'Đường sau đuôi cánh Nam', en: 'South spot-rear lane' }, x: -700, z: -69.2, yaw: 0 },
  { id: 'B200', label: { ja: '200番台 中央道路', vi: 'Đường giữa khối 200', en: 'Block 200 centre road' }, x: 189.2, z: -170, yaw: -Math.PI / 2 },
  { id: 'B300', label: { ja: '300番台 中央道路', vi: 'Đường giữa khối 300', en: 'Block 300 centre road' }, x: -643, z: -170, yaw: -Math.PI / 2 },
  { id: 'CARGO', label: { ja: '貨物地区 GSE通路', vi: 'Đường GSE khu hàng hóa', en: 'Cargo GSE road' }, x: 760, z: -187.5, yaw: 0 },
  { id: 'T2', label: { ja: 'T2 エプロン道路', vi: 'Đường sân đỗ T2', en: 'T2 apron road' }, x: -1000, z: 89, yaw: Math.PI }
];

// Road graph for AI vehicles (T11): nodes are road centre-line ends and crossings of NGO_ROADS; edges follow one road.
// Left-hand traffic (Japan): lane offset = width/4 to the LEFT of travel direction.
export function buildNgoRoadGraph() {
  const segs = NGO_ROADS.map(r => ({ id: r.id, kind: r.kind, a: r.cl[0], b: r.cl[1], width: r.width, through: r.throughStands || null }));
  const key = p => `${Math.round(p[0] * 10) / 10},${Math.round(p[1] * 10) / 10}`;
  const nodes = new Map();
  const addNode = p => { const k = key(p); if (!nodes.has(k)) nodes.set(k, { k, x: p[0], z: p[1], edges: [] }); return nodes.get(k); };
  // split every segment at the points where another segment's centre line meets it (T / X junctions)
  const pts = segs.map(() => []);
  const links = [];                                       // short connectors: a road end ↔ its projection on the crossing road
  segs.forEach((s, i) => {
    pts[i].push(s.a, s.b);
    segs.forEach((o, j) => {
      if (i === j) return;
      for (const q of [o.a, o.b]) {                       // o's end lies on s (T junction)
        const onS = s.a[0] === s.b[0]
          ? Math.abs(q[0] - s.a[0]) <= s.width / 2 + o.width / 2 && q[1] >= Math.min(s.a[1], s.b[1]) - 0.5 && q[1] <= Math.max(s.a[1], s.b[1]) + 0.5
          : Math.abs(q[1] - s.a[1]) <= s.width / 2 + o.width / 2 && q[0] >= Math.min(s.a[0], s.b[0]) - 0.5 && q[0] <= Math.max(s.a[0], s.b[0]) + 0.5;
        if (onS) { const pr = s.a[0] === s.b[0] ? [s.a[0], q[1]] : [q[0], s.a[1]]; pts[i].push(pr); links.push([q, pr, o.id]); }
      }
    });
  });
  segs.forEach((s, i) => {
    const vert = s.a[0] === s.b[0];
    const sorted = pts[i].slice().sort((p, q) => vert ? p[1] - q[1] : p[0] - q[0]);
    for (let k = 0; k < sorted.length - 1; k++) {
      const p = sorted[k], q = sorted[k + 1];
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5) continue;
      const A = addNode(p), Bn = addNode(q);
      const e = { road: s.id, kind: s.kind, through: s.through, len: Math.hypot(q[0] - p[0], q[1] - p[1]) };
      A.edges.push({ ...e, to: Bn.k }); Bn.edges.push({ ...e, to: A.k });
    }
  });
  for (const [q, pr, id] of links) {
    const A = addNode(q), Bn = addNode(pr); const len = Math.hypot(pr[0] - q[0], pr[1] - q[1]);
    if (len < 0.05 || A === Bn) continue;
    A.edges.push({ road: id, kind: 'junction', through: null, len, to: Bn.k }); Bn.edges.push({ road: id, kind: 'junction', through: null, len, to: A.k });
  }
  return nodes;
}

// Rapid-exit taxiways (diagonal, from the runway centre line to TWY A) and parallel-taxiway crossovers.
// Same numbers the 3D scene draws (AirportScene3D A1–A10 list, T09) — now shared data. Approx: not in AIP text.
const _twyAZ = x => (x >= 400 ? -525 : -560);
export const NGO_RAPID_EXITS = [
  ['A1', -1720, -1720, 32], ['A2', -1380, -1290, 34], ['A3', -960, -860, 34], ['A4', -520, -430, 34], ['A5', -160, -160, 34],
  ['A6', 180, 255, 34], ['A7', 560, 470, 34], ['A8', 980, 890, 34], ['A9', 1380, 1300, 34], ['A10', 1720, 1720, 32]
].map(([id, r, a, w]) => {
  const ax = NGO_FRAME.RWY_X + a;
  return { id, width: w, a: [NGO_FRAME.RWY_X + r, NGO_FRAME.RWY_Z], b: [ax, _twyAZ(ax)] };
});
export const NGO_CROSSOVERS = [-1480, -1091, -791, -492, -405, -46, 42, 352, 560, 960, 1380, 1590]
  .map(x => ({ id: `X${x}`, width: 34, a: [x, _twyAZ(x)], b: [x, x >= 400 ? -352 : -408] }));
// distance from point to a (possibly diagonal) segment
export const distToSeg = (x, z, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
  return Math.hypot(x - (a[0] + t * dx), z - (a[1] + t * dz));
};
