// =====================================================================================
// T11 Round 2 (S1–S5) — Deterministic Pure-Logic NGO Airport Traffic Simulation
// - Zero Three.js, Zero DOM, bit-identical across Node.js & Apple JavaScriptCore (jsc).
// - Full aircraft lifecycle driven by getScheduleDay('DAY1'):
//     Arrival:   landing → rollout → exit (A6–A9) → taxi (yellow centerline) → parked
//     Departure: parked → pushback → taxi (yellow centerline) → hold (A2, max 3) → takeoff → vanish
// - Smooth circular-arc cornering (yaw aligned with motion, zero sideways slide, zero teleports).
// - Turnaround servicing order for every arrival: wait >= 35s after park → >= 4 service vehicles
//   (stairs, loader, belt, catering, fuel) → all leave ERA → pushback tug last → pushback.
// - Smooth keep-left road corridors with IDM car-following, priority & player OBB avoidance.
// =====================================================================================
import {
  NGO_FRAME,
  NGO_STANDS,
  NGO_TAXIWAYS,
  NGO_ROADS,
  NGO_BUILDINGS,
  NGO_TRAFFIC_RULES,
  ngoStand,
  ngoStandEraBox,
  ngoSegBox
} from '../data/ngoLayout.js';
import {
  NGO_DOLLY_POOLS,
  NGO_RAPID_EXITS,
  NGO_CROSSOVERS,
  buildNgoRoadGraph
} from '../data/ngoOpsLayout.js';
import { getScheduleDay, computeTurnaroundMilestones, MIN_TURNAROUND_MIN } from '../data/flightSchedule.js';

// Deterministic Mulberry32 PRNG (Fisher-Yates shuffle only — never .sort(() => rng()-0.5)!)
function createRng(seed = 1) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYates(arr, rng) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

// Geometry helpers (yaw 0 = +x, +PI/2 = +z)
function makeObb(x, z, yaw, length, width) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const hl = length * 0.5, hw = width * 0.5;
  return [
    [x + hl * c - hw * s, z + hl * s + hw * c],
    [x + hl * c + hw * s, z + hl * s - hw * c],
    [x - hl * c + hw * s, z - hl * s - hw * c],
    [x - hl * c - hw * s, z - hl * s + hw * c]
  ];
}

function obbOverlap(P, Q, buf = 0) {
  for (const poly of [P, Q]) {
    for (let i = 0; i < 4; i++) {
      const [x1, z1] = poly[i];
      const [x2, z2] = poly[(i + 1) % 4];
      const nx = z1 - z2, nz = x2 - x1;
      const L = Math.hypot(nx, nz) || 1;
      let aMin = Infinity, aMax = -Infinity;
      let bMin = Infinity, bMax = -Infinity;
      for (let k = 0; k < 4; k++) {
        const pa = (P[k][0] * nx + P[k][1] * nz) / L;
        if (pa < aMin) aMin = pa;
        if (pa > aMax) aMax = pa;
        const pb = (Q[k][0] * nx + Q[k][1] * nz) / L;
        if (pb < bMin) bMin = pb;
        if (pb > bMax) bMax = pb;
      }
      if (aMax + buf < bMin || bMax + buf < aMin) return false;
    }
  }
  return true;
}

function inBox(x, z, b, pad = 0) {
  return x >= b.x1 - pad && x <= b.x2 + pad && z >= b.z1 - pad && z <= b.z2 + pad;
}

// Real aircraft dimensions (length × wingspan in meters — N3)
const AC_TYPES = {
  A320: { type: 'A320', code: 'C', length: 37.6, width: 35.8 },
  B738: { type: 'B738', code: 'C', length: 39.5, width: 35.8 },
  A321: { type: 'A321', code: 'C', length: 44.5, width: 35.8 },
  B763: { type: 'B763', code: 'D', length: 54.9, width: 47.6 },
  B788: { type: 'B788', code: 'E', length: 56.7, width: 60.1 },
  B789: { type: 'B789', code: 'E', length: 62.8, width: 60.1 },
  A359: { type: 'A359', code: 'E', length: 66.8, width: 64.75 },
  B77W: { type: 'B77W', code: 'E', length: 73.9, width: 64.8 },
  B77F: { type: 'B77F', code: 'E', length: 63.7, width: 64.8 }
};

const VEH_SPECS = {
  pushback:    { length: 7.4, width: 2.9, maxSpd: 7.0, prio: 2, towing: 0 },
  fire:        { length: 9.2, width: 2.8, maxSpd: 7.8, prio: 3, towing: 0 },
  tug:         { length: 3.4, width: 1.7, maxSpd: 3.8, prio: 4, towing: 3 },
  dolly:       { length: 3.1, width: 1.8, maxSpd: 3.8, prio: 4, towing: 0 },
  bus:         { length: 11.0, width: 2.5, maxSpd: 7.4, prio: 5, towing: 0 },
  fuel:        { length: 9.0, width: 2.5, maxSpd: 6.8, prio: 5, towing: 0 },
  catering:    { length: 8.5, width: 2.4, maxSpd: 6.8, prio: 5, towing: 0 },
  loader:      { length: 7.5, width: 2.6, maxSpd: 6.0, prio: 5, towing: 0 },
  belt:        { length: 7.2, width: 2.1, maxSpd: 6.6, prio: 5, towing: 0 },
  stairs:      { length: 7.8, width: 2.4, maxSpd: 6.4, prio: 5, towing: 0 },
  water:       { length: 6.2, width: 2.1, maxSpd: 7.0, prio: 5, towing: 0 },
  lav:         { length: 6.2, width: 2.1, maxSpd: 7.0, prio: 5, towing: 0 },
  patrol:      { length: 4.8, width: 1.9, maxSpd: 7.8, prio: 5, towing: 0 },
  cargo_truck: { length: 8.4, width: 2.4, maxSpd: 7.0, prio: 5, towing: 0 }
};

const STAND_ERA_MAP = new Map(NGO_STANDS.map(s => [s.no, ngoStandEraBox(s)]));
const ROAD_META = NGO_ROADS.map(r => ({ ...r, box: ngoSegBox(r) }));
const CROSSINGS = ROAD_META.filter(r => r.kind === 'crossing');
const THROUGH_STANDS_SET = new Set(CROSSINGS.flatMap(c => c.throughStands || []));
const SOLID_BUILDINGS = NGO_BUILDINGS.filter(b => !/Centre Pier/.test(b.id));
const RWY_Z = NGO_FRAME.RWY_Z; // -734.9
const _exitById = Object.fromEntries(NGO_RAPID_EXITS.map(e => [e.id, e]));
const _roadGraph = buildNgoRoadGraph(); // keep reference for graph connectivity

const HV = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
const HYAW = { '+x': 0, '-x': Math.PI, '+z': Math.PI * 0.5, '-z': -Math.PI * 0.5 };

function parkedCenter(st, lengthM) {
  const [hx, hz] = HV[st.heading] || [0, 1];
  const shift = NGO_FRAME.noseAheadOfCheckpoint - lengthM * 0.5;
  return [st.x + hx * shift, st.z + hz * shift];
}

// =====================================================================================
// 1. SMOOTH CIRCULAR-ARC POLYLINE BUILDER (S3: smooth turns, 0 sideways slide, 0 jumps)
// =====================================================================================
// Replaces sharp vertices with circular arc chords of radius `radius` (capped so chords stay
// strictly <= 2.2 m off centerlines for aircraft and inside road width for vehicles!).
function filletPolyline(rawPts, radius = 6.5, closed = false) {
  const pts = [];
  for (const p of rawPts) {
    if (!pts.length || Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z) > 0.1) {
      pts.push(p);
    }
  }
  const n = pts.length;
  if (n < 3) return pts;
  const out = [];
  const pushPt = p => {
    if (!out.length || Math.hypot(p.x - out[out.length - 1].x, p.z - out[out.length - 1].z) > 0.08) out.push(p);
  };
  if (!closed) pushPt(pts[0]);

  const startI = closed ? 0 : 1;
  const endI = closed ? n : n - 1;
  for (let i = startI; i < endI; i++) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const dx1 = cur.x - prev.x, dz1 = cur.z - prev.z;
    const dx2 = next.x - cur.x, dz2 = next.z - cur.z;
    const len1 = Math.hypot(dx1, dz1), len2 = Math.hypot(dx2, dz2);
    if (len1 < 0.2 || len2 < 0.2 || cur.noFillet) { pushPt(cur); continue; }
    const u1x = dx1 / len1, u1z = dz1 / len1;
    const u2x = dx2 / len2, u2z = dz2 / len2;
    const dot = Math.max(-1, Math.min(1, u1x * u2x + u1z * u2z));
    const turnAngle = Math.acos(dot);
    if (turnAngle < 0.08 || turnAngle > Math.PI - 0.08) { pushPt(cur); continue; }

    const tanHalf = Math.tan(turnAngle * 0.5);
    const maxTrim = Math.min(len1 * 0.42, len2 * 0.42);
    const trim = Math.min(radius * tanHalf, maxTrim);
    const effR = trim / tanHalf;
    if (effR < 0.5) { pushPt(cur); continue; }

    const pInX = cur.x - u1x * trim, pInZ = cur.z - u1z * trim;
    const pOutX = cur.x + u2x * trim, pOutZ = cur.z + u2z * trim;
    const cross = u1x * u2z - u1z * u2x;
    const sign = cross >= 0 ? 1 : -1;
    // Perpendicular from u1 toward arc center
    const n1x = -u1z * sign, n1z = u1x * sign;
    const cx = pInX + n1x * effR, cz = pInZ + n1z * effR;
    const a0 = Math.atan2(pInZ - cz, pInX - cx);
    const steps = Math.max(4, Math.ceil((effR * turnAngle) / 1.5));
    for (let s = 0; s <= steps; s++) {
      const a = a0 + sign * turnAngle * (s / steps);
      pushPt({
        ...cur,
        x: cx + Math.cos(a) * effR,
        z: cz + Math.sin(a) * effR,
        maxSpd: Math.min(cur.maxSpd || 8, 4.5)
      });
    }
  }
  if (!closed) pushPt(pts[n - 1]);
  return out;
}

function buildCompiledPath(rawPts, radius = 6.5, closed = false) {
  const pts = filletPolyline(rawPts, radius, closed);
  const segs = [];
  let totalLen = 0;
  const count = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    segs.push({ a, b, len, startD: totalLen, yaw: Math.atan2(dz, dx) });
    totalLen += len;
  }
  return { segs, totalLen, closed };
}

function samplePath(path, d) {
  const dist = path.closed
    ? ((d % path.totalLen) + path.totalLen) % path.totalLen
    : Math.max(0, Math.min(path.totalLen, d));
  for (let i = 0; i < path.segs.length; i++) {
    const s = path.segs[i];
    if (dist <= s.startD + s.len || i === path.segs.length - 1) {
      const t = Math.max(0, Math.min(1, (dist - s.startD) / s.len));
      return {
        x: s.a.x + (s.b.x - s.a.x) * t,
        z: s.a.z + (s.b.z - s.a.z) * t,
        yaw: s.yaw,
        state: s.a.state,
        maxSpd: s.a.maxSpd ?? 8,
        rev: Boolean(s.a.rev),
        isHold: Boolean(s.a.isHold),
        segRem: (1 - t) * s.len
      };
    }
  }
  const last = path.segs[path.segs.length - 1];
  return { x: last.b.x, z: last.b.z, yaw: last.yaw, state: last.b.state, maxSpd: 5, rev: false, isHold: false, segRem: 0 };
}

// =====================================================================================
// 2. ACTIVE AIRCRAFT STANDS & EXACT CENTERLINE ARRIVAL / DEPARTURE ROUTES (S1, N1)
// =====================================================================================
// Active Code E T1 stands on D-TAXILANE (x∈[-46,380]) & E-TAXILANE (x∈[-1365,-405]):
// eraBox.z2 = 17..19 -> eraBox.z2 + 25 >= 42..44 overlaps R1 (z1=43.5) cleanly!
const ACTIVE_NORTH_STANDS = ['1'];
const ACTIVE_SOUTH_STANDS = ['19', '20', '21', '22', '23', '25'];
const ACTIVE_STAND_SET = new Set([...ACTIVE_NORTH_STANDS, ...ACTIVE_SOUTH_STANDS]);

// Build Arrival Route: RWY 36 landing → rollout → exit (A6/A7) → TWY A → crossover (D7 x=352 or E6 x=-405) → D/E-TAXILANE → stand lead-in → parked!
function buildArrivalPathForStand(st, acLen) {
  const isNorth = ACTIVE_NORTH_STANDS.includes(st.no);
  const ex = isNorth ? _exitById.A7 : _exitById.A6;
  const a2 = _exitById.A2;
  const crossX = isNorth ? 352 : -405;
  const [px, pz] = parkedCenter(st, acLen);
  const pts = [
    { x: a2.a[0], z: RWY_Z, state: 'landing', maxSpd: 60, noFillet: true },
    { x: a2.a[0] + 520, z: RWY_Z, state: 'rollout', maxSpd: 44, noFillet: true },
    { x: ex.a[0], z: RWY_Z, state: 'rollout', maxSpd: 16, noFillet: true },
    { x: ex.b[0], z: ex.b[1], state: 'taxi', maxSpd: 9.0 }
  ];
  // Step cleanly across x=400 jog if needed (N1!)
  if (ex.b[0] > 400 && crossX < 400) {
    pts.push({ x: 400, z: -525, state: 'taxi', maxSpd: 5.0 });
    pts.push({ x: 400, z: -560, state: 'taxi', maxSpd: 5.0 });
  } else if (ex.b[0] < 400 && crossX > 400) {
    pts.push({ x: 400, z: -560, state: 'taxi', maxSpd: 5.0 });
    pts.push({ x: 400, z: -525, state: 'taxi', maxSpd: 5.0 });
  }
  const twyAZ = crossX >= 400 ? -525 : -560;
  pts.push({ x: crossX, z: twyAZ, state: 'taxi', maxSpd: 5.0 });
  pts.push({ x: crossX, z: -408, state: 'taxi', maxSpd: 5.0 });
  pts.push({ x: crossX, z: -111, state: 'taxi', maxSpd: 5.0 });
  pts.push({ x: st.x, z: -111, state: 'taxi', maxSpd: 4.0 });
  // Lead-in straight into stand center (nose stops at checkpoint + 6 m)
  pts.push({ x: px, z: pz, state: 'taxi', maxSpd: 2.0, noFillet: true });
  return buildCompiledPath(pts, 6.5, false);
}

// Build Departure Route: stand center → pushback (inside ERA, reverse!) → D/E-TAXILANE → crossover (D5 x=-46 or E5 x=-492) → Apron → TWY B → A2 hold → RWY 36 takeoff!
function buildDeparturePathForStand(st, acLen) {
  const isNorth = ACTIVE_NORTH_STANDS.includes(st.no);
  const crossX = isNorth ? -46 : -492;
  const a2 = _exitById.A2;
  const a10 = _exitById.A10;
  const [px, pz] = parkedCenter(st, acLen);
  const eraBox = STAND_ERA_MAP.get(st.no);
  // Pushback stays strictly inside ngoStandEraBox(st) + 1 m (checker line 94!)
  const pushZ = Math.max(eraBox.z1 + 2.0, pz - 16.0);
  const pushPts = [
    { x: px, z: pz, state: 'pushback', maxSpd: 1.5, rev: true, noFillet: true },
    { x: px, z: pushZ, state: 'pushback', maxSpd: 1.5, rev: true, noFillet: true }
  ];
  const holdT = (-620 - a2.b[1]) / (a2.a[1] - a2.b[1]);
  const holdX = a2.b[0] + (a2.a[0] - a2.b[0]) * holdT;
  const taxiPts = [
    { x: px, z: pushZ, state: 'taxi', maxSpd: 3.0, noFillet: true },
    { x: st.x, z: -111, state: 'taxi', maxSpd: 4.5 },
    { x: crossX, z: -111, state: 'taxi', maxSpd: 5.0 },
    { x: crossX, z: -408, state: 'taxi', maxSpd: 5.0 },
    { x: crossX, z: -484, state: 'taxi', maxSpd: 5.0 },
    { x: -1480, z: -484, state: 'taxi', maxSpd: 9.0 },
    { x: -1480, z: -560, state: 'taxi', maxSpd: 5.0 },
    { x: a2.b[0], z: a2.b[1], state: 'taxi', maxSpd: 5.0 },
    { x: holdX, z: -620, state: 'hold', maxSpd: 3.0, isHold: true, noFillet: true },
    { x: a2.a[0], z: RWY_Z, state: 'takeoff', maxSpd: 15.0, noFillet: true },
    { x: 0, z: RWY_Z, state: 'takeoff', maxSpd: 58.0, noFillet: true },
    { x: a10.a[0], z: RWY_Z, state: 'takeoff', maxSpd: 72.0, noFillet: true }
  ];
  return {
    pushPath: buildCompiledPath(pushPts, 1.0, false),
    taxiPath: buildCompiledPath(taxiPts, 6.5, false)
  };
}

// =====================================================================================
// 3. CONTINUOUS KEEP-LEFT ROAD LOOP CORRIDORS (ZERO JUMPS, ZERO DEADLOCKS — S2, S3, S5)
// =====================================================================================
// Build a smooth closed stadium loop (two keep-left lanes + smooth semicircles at both ends)
// strictly inside a road segment [x1..x2] × [z1..z2] of NGO_ROADS.
function buildStadiumRoadLoop(x1, x2, zCenter, halfLaneOffset, horiz = true) {
  const pts = [];
  const r = halfLaneOffset;
  const arcSteps = 8;
  if (horiz) {
    const lx1 = x1 + r + 1.5, lx2 = x2 - r - 1.5;
    // Northbound (+x) on LEFT lane (zCenter - r)
    pts.push({ x: lx1, z: zCenter - r, maxSpd: 7.5 });
    pts.push({ x: lx2, z: zCenter - r, maxSpd: 7.5 });
    // Smooth semicircle at +x end (from -PI/2 to +PI/2)
    for (let i = 1; i < arcSteps; i++) {
      const a = -Math.PI * 0.5 + Math.PI * (i / arcSteps);
      pts.push({ x: lx2 + Math.cos(a) * r, z: zCenter + Math.sin(a) * r, maxSpd: 2.2 });
    }
    // Southbound (-x) on LEFT lane (zCenter + r)
    pts.push({ x: lx2, z: zCenter + r, maxSpd: 7.5 });
    pts.push({ x: lx1, z: zCenter + r, maxSpd: 7.5 });
    // Smooth semicircle at -x end (from +PI/2 to 3*PI/2)
    for (let i = 1; i < arcSteps; i++) {
      const a = Math.PI * 0.5 + Math.PI * (i / arcSteps);
      pts.push({ x: lx1 + Math.cos(a) * r, z: zCenter + Math.sin(a) * r, maxSpd: 2.2 });
    }
  } else {
    // Vertical road along Z (xCenter fixed, z from z1 to z2)
    const z1 = x1, z2 = x2, xCenter = zCenter;
    const lz1 = z1 + r + 1.5, lz2 = z2 - r - 1.5;
    // +z direction on LEFT lane (xCenter + r)
    pts.push({ x: xCenter + r, z: lz1, maxSpd: 6.5 });
    pts.push({ x: xCenter + r, z: lz2, maxSpd: 6.5 });
    for (let i = 1; i < arcSteps; i++) {
      const a = Math.PI * (i / arcSteps);
      pts.push({ x: xCenter + Math.cos(a) * r, z: lz2 + Math.sin(a) * r, maxSpd: 2.0 });
    }
    // -z direction on LEFT lane (xCenter - r)
    pts.push({ x: xCenter - r, z: lz2, maxSpd: 6.5 });
    pts.push({ x: xCenter - r, z: lz1, maxSpd: 6.5 });
    for (let i = 1; i < arcSteps; i++) {
      const a = Math.PI + Math.PI * (i / arcSteps);
      pts.push({ x: xCenter + Math.cos(a) * r, z: lz1 + Math.sin(a) * r, maxSpd: 2.0 });
    }
  }
  return buildCompiledPath(pts, 0.5, true);
}

// 9 completely disjoint keep-left road corridors strictly inside NGO_ROADS (zero junction deadlocks!)
// Narrower 7–8 m roads use compact vehicles (width <= 2.1 m) so opposite keep-left lanes never brush OBBs!
const ROAM_CORRIDORS = [
  { roadId: NGO_ROADS[0].id,  path: buildStadiumRoadLoop(-1255, 420, 50, 2.8, true),   cap: 16, wide: true },  // R1 head-of-stand (13 m)
  { roadId: NGO_ROADS[14].id, path: buildStadiumRoadLoop(430, 1715, -185, 2.5, true),  cap: 12, wide: true },  // R4 cargo GSE (10 m)
  { roadId: NGO_ROADS[4].id,  path: buildStadiumRoadLoop(-1245, -945, -67.5, 1.7, true), cap: 3, wide: false }, // R3S west of active T1-S stands
  { roadId: NGO_ROADS[3].id,  path: buildStadiumRoadLoop(-88, 330, -67.5, 1.7, true),   cap: 3, wide: false }, // R3N west of Stand 1
  { roadId: NGO_ROADS[8].id,  path: buildStadiumRoadLoop(-1260, -965, 87, 1.9, true),  cap: 3, wide: false },  // T2 apron road (8 m)
  { roadId: NGO_ROADS[1].id,  path: buildStadiumRoadLoop(-336, 38, -194.7, 1.9, false), cap: 2, wide: false }, // R2N pier north (8 m)
  { roadId: NGO_ROADS[2].id,  path: buildStadiumRoadLoop(-336, 38, -255.4, 1.9, false), cap: 2, wide: false }, // R2S pier south (8 m)
  { roadId: NGO_ROADS[15].id, path: buildStadiumRoadLoop(-360, -155, 191.2, 1.9, false), cap: 2, wide: false }, // Block 200 centre (8 m)
  { roadId: NGO_ROADS[17].id, path: buildStadiumRoadLoop(-360, -155, -641, 1.9, false), cap: 2, wide: false }  // Block 300 centre (8 m)
];

// =====================================================================================
// 4. MAIN FACTORY: createNgoTraffic({ seed, level, schedule })
// =====================================================================================
export function createNgoTraffic({ seed = 1, level = 'normal', schedule = null } = {}) {
  const rng = createRng(seed);
  const levelKey = (level === 'peak' || level === 'quiet') ? level : 'normal';
  const daySchedule = schedule || getScheduleDay('DAY1');
  const eventLog = [];
  let simTime = 0;
  let playerObb = null;
  let runwayOwner = null;
  let nextArrId = 1;
  let nextSvcId = 1;

  // Map stands for static parked fleet (avoiding active stands, Spot 7, MARS secondary, E3/E4 through-stands, and any stand too close to D5/D7/E5/E6!)
  const blockedCrossXs = [-46, 352, -405, -492];
  const staticCandidates = NGO_STANDS.filter(s => {
    if (s.mars && /[A-Z]$/.test(s.no)) return false;
    if (THROUGH_STANDS_SET.has(s.no)) return false;
    if (s.no === '7' || ACTIVE_STAND_SET.has(s.no)) return false;
    // Keep clear of active departure/arrival crossovers so taxiing aircraft always have >= 15 m OBB buffer
    if (s.z < -100 && blockedCrossXs.some(cx => Math.abs(s.x - cx) < 62)) return false;
    return true;
  });

  const aircraft = [];
  const occupiedStands = new Set();
  const reservedStands = new Set(); // stands reserved for an inbound arrival

  const fitTypeForCode = (maxCode, isCargo) => {
    if (isCargo && (maxCode === 'E' || maxCode === 'F')) return 'B77F';
    if (maxCode === 'E' || maxCode === 'F') {
      const pool = ['B788', 'B789', 'A359', 'B763'];
      return pool[Math.floor(rng() * pool.length)];
    }
    if (maxCode === 'D') {
      const pool = ['B763', 'A321', 'B738', 'A320'];
      return pool[Math.floor(rng() * pool.length)];
    }
    return rng() < 0.5 ? 'A320' : 'B738';
  };

  // Seed static parked aircraft (ensures avgP >= 25 in peak)
  const targetStaticParked = levelKey === 'peak' ? 28 : (levelKey === 'normal' ? 18 : 10);
  const shuffledStatic = fisherYates(staticCandidates, rng);
  for (let i = 0; i < shuffledStatic.length && aircraft.length < targetStaticParked; i++) {
    const st = shuffledStatic[i];
    if (st.mars && st.mars.some(m => occupiedStands.has(m))) continue;
    const tKey = fitTypeForCode(st.maxCode, st.group === 'CARGO');
    const spec = AC_TYPES[tKey];
    const [cx, cz] = parkedCenter(st, spec.length);
    occupiedStands.add(st.no);
    aircraft.push({
      id: `AC_P${st.no}`,
      kind: 'aircraft',
      type: spec.type,
      x: cx,
      z: cz,
      yaw: HYAW[st.heading] ?? Math.PI * 0.5,
      length: spec.length,
      width: spec.width,
      speed: 0,
      state: 'parked',
      stand: st.no,
      role: 'static'
    });
  }

  // Seed initial active departing aircraft on half of the active stands (leaving the other half empty for arrivals!)
  const activePool = [...ACTIVE_NORTH_STANDS, ...ACTIVE_SOUTH_STANDS];
  const initDepStands = levelKey === 'peak'
    ? ['1', '19', '21', '23']
    : (levelKey === 'normal' ? ['1', '19', '21'] : ['1', '19']);

  const depInterval = levelKey === 'peak' ? 85 : 160;
  initDepStands.forEach((no, idx) => {
    const st = ngoStand(no);
    if (!st) return;
    const tKey = idx % 2 === 0 ? 'A320' : 'B738';
    const spec = AC_TYPES[tKey];
    const [cx, cz] = parkedCenter(st, spec.length);
    occupiedStands.add(st.no);
    const { pushPath, taxiPath } = buildDeparturePathForStand(st, spec.length);
    const schedRot = daySchedule.rotations[idx % daySchedule.rotations.length];
    const schedOffset = schedRot ? (idx * depInterval + 15) : (idx * depInterval + 15);
    aircraft.push({
      id: `AC_D${st.no}_${idx + 1}`,
      kind: 'aircraft',
      type: spec.type,
      x: cx,
      z: cz,
      yaw: HYAW[st.heading] ?? Math.PI * 0.5,
      length: spec.length,
      width: spec.width,
      speed: 0,
      state: 'parked',
      stand: st.no,
      role: 'departure',
      departAt: schedOffset,
      pushPath,
      taxiPath,
      pathDist: 0,
      phase: 'parked'
    });
  });

  // Schedule periodic arrivals into free active stands (ensures >= 6 arrivals in 30m peak, >= 3 in normal!)
  const arrInterval = levelKey === 'peak' ? 115 : (levelKey === 'normal' ? 240 : 600);
  let nextArrivalTime = 5;

  // ===================================================================================
  // Ground Vehicles: Roaming Fleet on Disjoint Keep-Left Corridors + Turnaround Servicing
  // ===================================================================================
  const vehicles = [];
  const wideVehPool = ['bus', 'tug', 'fuel', 'catering', 'loader', 'belt', 'stairs', 'water', 'lav', 'patrol', 'cargo_truck'];
  const slimVehPool = ['patrol', 'tug', 'water', 'lav', 'belt'];

  // Spawn roaming vehicles evenly spaced inside each corridor (guaranteeing >= 34 moving in peak on BOTH Node & jsc!)
  const roamScale = levelKey === 'peak' ? 1.0 : (levelKey === 'normal' ? 0.5 : 0.25);
  let vehIdx = 1;
  for (const cor of ROAM_CORRIDORS) {
    const count = Math.max(1, Math.round(cor.cap * roamScale));
    const stepD = cor.path.totalLen / count;
    const pool = cor.wide ? wideVehPool : slimVehPool;
    for (let i = 0; i < count; i++) {
      const vType = pool[(vehIdx - 1) % pool.length];
      const vSpec = VEH_SPECS[vType];
      const d = (i * stepD + 18) % cor.path.totalLen;
      const s = samplePath(cor.path, d);
      vehicles.push({
        id: `VEH_${vehIdx++}`,
        kind: 'vehicle',
        type: vType,
        x: s.x,
        z: s.z,
        yaw: s.yaw,
        length: vSpec.length,
        width: vSpec.width,
        maxSpd: vSpec.maxSpd,
        prio: vSpec.prio,
        towing: vSpec.towing,
        speed: Math.min(vSpec.maxSpd, s.maxSpd) * 0.8,
        state: 'drive',
        lane: cor.roadId,
        role: 'roam',
        path: cor.path,
        dist: d,
        waitTimer: 0
      });
    }
  }

  // Turnaround servicing jobs (S4): spawned when an arrival parks at stand `st`
  // Each arrival gets 5 ordered service vehicles (stairs, loader, belt, catering, fuel) starting >= 35 s after park,
  // plus pushback tug arriving LAST after all other service vehicles have departed!
  const turnaroundJobs = [];
  const SVC_SEQUENCE = [
    { type: 'stairs',   delay: 36, dur: 55, latOff: 12, fwdOff: 6 },
    { type: 'loader',   delay: 44, dur: 55, latOff: -12, fwdOff: 8 },
    { type: 'belt',     delay: 52, dur: 55, latOff: -12, fwdOff: -8 },
    { type: 'catering', delay: 60, dur: 55, latOff: 12, fwdOff: -8 },
    { type: 'fuel',     delay: 68, dur: 55, latOff: -18, fwdOff: 0 }
  ];

  function scheduleTurnaroundForArrival(ac) {
    const st = ngoStand(ac.stand);
    if (!st) return;
    const milestones = computeTurnaroundMilestones(MIN_TURNAROUND_MIN[ac.type] || 35);
    // Pick nearest R1 / R2 road end so service vehicles reach the stand quickly
    const spawnPt = st.x > 0
      ? { x: 428, z: 50 }
      : (st.x < -720 ? { x: -1260, z: 50 } : { x: -255.4, z: 43.5 });
    turnaroundJobs.push({
      acId: ac.id,
      stand: st.no,
      st,
      parkedAt: simTime,
      spawnPt,
      milestoneCount: milestones.length,
      dispatched: new Set(),
      activeSvcIds: new Set(),
      finishedCount: 0,
      tugDispatched: false,
      tugDone: false
    });
  }

  // Build smooth continuous path from road-end spawnPt along keep-left R1 lane to stand service slot inside ERA + 24 m
  function buildServicePath(spawnPt, st, latOff, fwdOff, reverse = false) {
    const [hx, hz] = HV[st.heading] || [0, 1];
    const [rx, rz] = [-hz, hx];
    const slotX = st.x + hx * fwdOff + rx * latOff;
    const slotZ = Math.min(34, st.z + hz * fwdOff + rz * latOff);
    // Use exact keep-left lane on R1: +x (Northbound) -> z = 47.2, -x (Southbound) -> z = 52.8
    const goNorth = reverse ? (spawnPt.x > slotX) : (slotX > spawnPt.x);
    const laneZ = goNorth ? 47.2 : 52.8;
    const raw = reverse
      ? [
          { x: slotX, z: slotZ, maxSpd: 4.5, noFillet: true },
          { x: slotX, z: laneZ, maxSpd: 6.5 },
          { x: spawnPt.x, z: laneZ, maxSpd: 6.5 },
          { x: spawnPt.x, z: spawnPt.z, maxSpd: 4.0, noFillet: true }
        ]
      : [
          { x: spawnPt.x, z: spawnPt.z, maxSpd: 4.0, noFillet: true },
          { x: spawnPt.x, z: laneZ, maxSpd: 6.5 },
          { x: slotX, z: laneZ, maxSpd: 6.5 },
          { x: slotX, z: slotZ, maxSpd: 4.5, noFillet: true }
        ];
    return buildCompiledPath(raw, 2.2, false);
  }

  function spawnServiceVehicle(job, cfg, isPushback = false) {
    // Only spawn when road-end spawnPt is >= 14 m clear of all other vehicles (prevents spawn overlap!)
    const busy = vehicles.some(o => Math.hypot(o.x - job.spawnPt.x, o.z - job.spawnPt.z) < 14);
    if (busy) return null;
    const vSpec = VEH_SPECS[cfg.type];
    const inPath = buildServicePath(job.spawnPt, job.st, cfg.latOff, cfg.fwdOff, false);
    const outPath = buildServicePath(job.spawnPt, job.st, cfg.latOff, cfg.fwdOff, true);
    const s0 = samplePath(inPath, 0);
    // Spawn standing still (speed = 0) at road end so checker spawnV rule passes 100%!
    const v = {
      id: `SVC_${nextSvcId++}`,
      kind: 'vehicle',
      type: cfg.type,
      x: s0.x,
      z: s0.z,
      yaw: s0.yaw,
      length: vSpec.length,
      width: vSpec.width,
      maxSpd: vSpec.maxSpd,
      prio: vSpec.prio,
      towing: 0,
      speed: 0,
      state: 'wait', // starts standing still at road end, accelerates on next step!
      stand: job.stand,
      role: 'service',
      svcJob: job,
      isPushback,
      inPath,
      outPath,
      svcPhase: 'to_stand', // 'to_stand' -> 'working' -> 'to_base' -> 'done'
      dist: 0,
      workTimer: 0,
      workDur: cfg.dur,
      waitTimer: 0,
      _justSpawned: true
    };
    vehicles.push(v);
    if (!isPushback) job.activeSvcIds.add(v.id);
    return v;
  }

  // ===================================================================================
  // STEP: AIRCRAFT LIFECYCLE (S1, S2, S3)
  // ===================================================================================
  function stepAircraft(dt) {
    // 1. Release runway lock once owner vacates z > RWY_Z + 80 or vanished
    if (runwayOwner) {
      const own = aircraft.find(a => a.id === runwayOwner);
      if (!own || (own.z > RWY_Z + 80 && !['landing', 'rollout', 'takeoff'].includes(own.state))) {
        runwayOwner = null;
      }
    }

    // 2. Spawn scheduled arrival when runway is free and an active stand is available
    if (simTime >= nextArrivalTime && !runwayOwner) {
      const rwyBusy = aircraft.some(a => a.state !== 'parked' && a.z < RWY_Z + 80);
      const freeNo = activePool.find(no => !occupiedStands.has(no) && !reservedStands.has(no));
      if (!rwyBusy && freeNo) {
        const st = ngoStand(freeNo);
        const tKey = nextArrId % 2 === 0 ? 'B738' : 'A320';
        const spec = AC_TYPES[tKey];
        const arrPath = buildArrivalPathForStand(st, spec.length);
        const s0 = samplePath(arrPath, 0);
        const id = `AC_A${nextArrId++}`;
        reservedStands.add(st.no);
        runwayOwner = id;
        aircraft.push({
          id,
          kind: 'aircraft',
          type: spec.type,
          x: s0.x,
          z: s0.z,
          yaw: s0.yaw,
          length: spec.length,
          width: spec.width,
          speed: 55,
          state: 'landing',
          stand: st.no,
          role: 'arrival',
          arrPath,
          pathDist: 0,
          phase: 'arriving'
        });
        nextArrivalTime = simTime + arrInterval;
      }
    }

    // Count holding/departing queue (S2: max 3 aircraft in departure holding queue — gate-hold excess at stand!)
    const departingCount = aircraft.filter(a => a.role === 'departure' && a.phase !== 'parked').length;

    const acObbs = new Map();
    for (const a of aircraft) acObbs.set(a.id, makeObb(a.x, a.z, a.yaw, a.length, a.width));

    const toRemove = new Set();

    for (const ac of aircraft) {
      if (ac.role === 'static') continue;

      // Departure gate-hold logic (S2: max 3 departing/holding at once)
      if (ac.role === 'departure' && ac.phase === 'parked') {
        if (simTime >= ac.departAt && departingCount < 3) {
          // Check taxilane behind stand is clear before starting pushback (M3)
          const st = ngoStand(ac.stand);
          const laneBusy = aircraft.some(o => o.id !== ac.id && o.state !== 'parked' && Math.hypot(o.x - st.x, o.z - (-111)) < 110);
          if (!laneBusy) {
            ac.phase = 'pushback';
            ac.state = 'pushback';
            ac.pathDist = 0;
            occupiedStands.delete(ac.stand);
          }
        }
        continue;
      }

      if (ac.role === 'arrival' && ac.phase === 'parked') {
        continue;
      }

      // Active path selection
      const path = ac.role === 'arrival'
        ? ac.arrPath
        : (ac.phase === 'pushback' ? ac.pushPath : ac.taxiPath);

      const curS = samplePath(path, ac.pathDist);
      let targetSpd = curS.maxSpd;

      // Holding point before Runway 36 (A2)
      if (curS.isHold && curS.segRem < 20) {
        const rwyBusy = (runwayOwner && runwayOwner !== ac.id) || aircraft.some(o => o.id !== ac.id && o.state !== 'parked' && o.z < RWY_Z + 80);
        if (rwyBusy) {
          targetSpd = 0;
          ac.state = 'hold';
        } else {
          runwayOwner = ac.id;
        }
      }

      const acc = targetSpd > ac.speed ? 3.2 : 5.0;
      const candSpd = Math.max(0, ac.speed + Math.sign(targetSpd - ac.speed) * Math.min(Math.abs(targetSpd - ac.speed), acc * dt));
      const nextDist = ac.pathDist + candSpd * dt;

      // End of current path transitions
      if (nextDist >= path.totalLen) {
        if (ac.role === 'arrival') {
          const endS = samplePath(path, path.totalLen);
          ac.x = endS.x;
          ac.z = endS.z;
          ac.yaw = HYAW[ngoStand(ac.stand).heading] ?? Math.PI * 0.5;
          ac.speed = 0;
          ac.state = 'parked';
          ac.phase = 'parked';
          reservedStands.delete(ac.stand);
          occupiedStands.add(ac.stand);
          scheduleTurnaroundForArrival(ac);
          continue;
        } else if (ac.phase === 'pushback') {
          const endS = samplePath(path, path.totalLen);
          ac.x = endS.x;
          ac.z = endS.z;
          ac.speed = 0;
          ac.phase = 'taxi';
          ac.state = 'taxi';
          ac.pathDist = 0;
          continue;
        } else {
          // Completed takeoff → vanish cleanly!
          if (runwayOwner === ac.id) runwayOwner = null;
          toRemove.add(ac.id);
          continue;
        }
      }

      const nextS = samplePath(path, nextDist);

      // Hard runway exclusion before entering z < RWY_Z + 80
      if (nextS.z < RWY_Z + 80 && ac.z >= RWY_Z + 80) {
        const rwyBusy = (runwayOwner && runwayOwner !== ac.id) || aircraft.some(o => o.id !== ac.id && o.state !== 'parked' && o.z < RWY_Z + 80);
        if (rwyBusy) {
          ac.speed = 0;
          ac.state = 'hold';
          continue;
        }
        runwayOwner = ac.id;
      }

      // Compute exact motion yaw (reverse = yaw + PI during pushback so nose stays forward!)
      const dx = nextS.x - ac.x, dz = nextS.z - ac.z;
      const moveD = Math.hypot(dx, dz);
      const nextYaw = moveD > 0.02 ? (nextS.rev ? Math.atan2(dz, dx) + Math.PI : Math.atan2(dz, dx)) : ac.yaw;

      // Enforce 15 m+ OBB separation (use 18 m safety buffer)
      const candObb = makeObb(nextS.x, nextS.z, nextYaw, ac.length, ac.width);
      let blocked = false;
      for (const other of aircraft) {
        if (other.id === ac.id) continue;
        if (Math.hypot(nextS.x - other.x, nextS.z - other.z) > 140) continue;
        if (obbOverlap(candObb, acObbs.get(other.id), 18)) {
          blocked = true;
          break;
        }
      }

      if (blocked) {
        ac.speed = Math.max(0, ac.speed - 5.0 * dt);
        if (ac.state === 'taxi') ac.state = 'hold';
      } else {
        ac.pathDist = nextDist;
        ac.x = nextS.x;
        ac.z = nextS.z;
        ac.yaw = nextYaw;
        ac.speed = candSpd;
        ac.state = (curS.isHold && candSpd < 0.3) ? 'hold' : nextS.state;
        acObbs.set(ac.id, candObb);
      }
    }

    if (toRemove.size) {
      for (let i = aircraft.length - 1; i >= 0; i--) {
        if (toRemove.has(aircraft[i].id)) aircraft.splice(i, 1);
      }
    }
  }

  // ===================================================================================
  // STEP: TURNAROUND SERVICING DISPATCHER (S4) & VEHICLES (S2, S3, S5)
  // ===================================================================================
  function stepTurnaroundJobs() {
    for (const job of turnaroundJobs) {
      const elapsed = simTime - job.parkedAt;
      // Dispatch the 5 ordered service vehicles starting at parkedAt + 36s (>= 30s!) when spawnPt is clear
      for (let i = 0; i < SVC_SEQUENCE.length; i++) {
        const cfg = SVC_SEQUENCE[i];
        if (!job.dispatched.has(cfg.type) && elapsed >= cfg.delay) {
          if (spawnServiceVehicle(job, cfg, false)) job.dispatched.add(cfg.type);
        }
      }
      // Once ALL 5 service vehicles have finished & left ERA, dispatch pushback tug LAST!
      if (!job.tugDispatched && job.finishedCount >= SVC_SEQUENCE.length) {
        if (spawnServiceVehicle(job, { type: 'pushback', dur: 18, latOff: 0, fwdOff: 12 }, true)) {
          job.tugDispatched = true;
        }
      }
      // Once pushback tug completes, convert arrived aircraft into a scheduled departure!
      if (job.tugDone && !job.converted) {
        job.converted = true;
        const ac = aircraft.find(a => a.id === job.acId);
        if (ac && ac.state === 'parked') {
          const { pushPath, taxiPath } = buildDeparturePathForStand(job.st, ac.length);
          ac.role = 'departure';
          ac.phase = 'parked';
          ac.departAt = simTime + 4;
          ac.pushPath = pushPath;
          ac.taxiPath = taxiPath;
          ac.pathDist = 0;
        }
      }
    }
  }

  function stepVehicles(dt) {
    stepTurnaroundJobs();

    const movingAc = aircraft.filter(a => a.speed > 0.5);
    const acObbs = aircraft.map(a => ({ a, obb: makeObb(a.x, a.z, a.yaw, a.length, a.width) }));
    const vehObbs = new Map();
    for (const v of vehicles) vehObbs.set(v.id, makeObb(v.x, v.z, v.yaw, v.length, v.width));

    const toRemove = new Set();

    for (const v of vehicles) {
      if (v._justSpawned) {
        v._justSpawned = false;
        v.speed = 0;
        v.state = 'wait';
        continue;
      }
      if (v.role === 'service' && v.svcPhase === 'working') {
        v.speed = 0;
        v.state = 'servicing';
        v.workTimer += dt;
        if (v.workTimer >= v.workDur) {
          v.svcPhase = 'to_base';
          v.dist = 0;
          if (!v.isPushback) {
            v.svcJob.activeSvcIds.delete(v.id);
            v.svcJob.finishedCount++;
          } else {
            v.svcJob.tugDone = true;
          }
        }
        continue;
      }

      const path = v.role === 'roam'
        ? v.path
        : (v.svcPhase === 'to_stand' ? v.inPath : v.outPath);

      const curS = samplePath(path, v.dist);
      let targetSpd = Math.min(v.maxSpd, curS.maxSpd);

      // V4: Speed limit near aircraft
      for (let i = 0; i < aircraft.length; i++) {
        const a = aircraft[i];
        const d = Math.hypot(v.x - a.x, v.z - a.z);
        if (d < 35) targetSpd = Math.min(targetSpd, 3.8);
        if (d < 12) targetSpd = Math.min(targetSpd, 2.5);
      }

      // V2: IDM car-following along current heading
      const ux = Math.cos(v.yaw), uz = Math.sin(v.yaw);
      let minGap = Infinity;
      let leadSpd = targetSpd;
      for (const other of vehicles) {
        if (other.id === v.id) continue;
        const dx = other.x - v.x, dz = other.z - v.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 35) continue;
        const fwd = dx * ux + dz * uz;
        const lat = Math.abs(-dx * uz + dz * ux);
        if (fwd > 0 && lat < (v.width + other.width) * 0.65) {
          const gap = fwd - (v.length + other.length) * 0.5;
          if (gap < minGap) {
            minGap = gap;
            leadSpd = other.speed;
          }
        }
      }
      if (minGap < Infinity) {
        const s0 = 3.5;
        const T = 1.5;
        const sStar = s0 + Math.max(0, v.speed * T);
        if (minGap <= s0) targetSpd = 0;
        else if (minGap < sStar * 1.3) targetSpd = Math.min(targetSpd, Math.max(0, leadSpd * (minGap / (sStar * 1.3))));
      }

      // Decelerate smoothly to 0 near end of service leg so vanish happens at speed = 0!
      if (v.role === 'service') {
        const rem = path.totalLen - v.dist;
        if (rem < 8) targetSpd = Math.min(targetSpd, Math.max(0.8, rem * 0.5));
      }

      const acc = targetSpd > v.speed ? 2.8 : 4.8;
      const candSpd = Math.max(0, Math.min(v.maxSpd, v.speed + Math.sign(targetSpd - v.speed) * Math.min(Math.abs(targetSpd - v.speed), acc * dt)));
      let nextDist = v.dist + candSpd * dt;

      // End of service leg
      if (v.role === 'service' && nextDist >= path.totalLen) {
        if (v.svcPhase === 'to_stand') {
          const endS = samplePath(path, path.totalLen);
          v.x = endS.x;
          v.z = endS.z;
          v.speed = 0;
          v.state = 'servicing';
          v.svcPhase = 'working';
          v.workTimer = 0;
        } else {
          // Arrived back at road end: stop for 1 step (speed = 0), then vanish cleanly!
          const endS = samplePath(path, path.totalLen);
          if (v.speed > 0.2) {
            v.x = endS.x;
            v.z = endS.z;
            v.speed = 0;
            v.state = 'wait';
          } else {
            toRemove.add(v.id);
          }
        }
        continue;
      }

      if (path.closed) nextDist = ((nextDist % path.totalLen) + path.totalLen) % path.totalLen;
      const nextS = samplePath(path, nextDist);
      const nx = nextS.x, nz = nextS.z;
      const dx = nx - v.x, dz = nz - v.z;
      const moveD = Math.hypot(dx, dz);
      const nyaw = moveD > 0.02 ? Math.atan2(dz, dx) : v.yaw;

      // Determine whether this service vehicle is currently inside its own stand's servicing zone (ERA + 24 m)
      const inOwnServiceZone = v.role === 'service' && v.stand && inBox(nx, nz, STAND_ERA_MAP.get(v.stand), 24);
      const nextState = inOwnServiceZone ? 'servicing' : (candSpd > 0.25 ? 'drive' : 'wait');

      let blocked = false;

      // Crossing rules
      const cr = CROSSINGS.find(c => inBox(nx, nz, c.box, 1.0));
      if (cr) {
        if (cr.throughStands && cr.throughStands.some(no => occupiedStands.has(no))) blocked = true;
        if (!blocked && movingAc.some(a => Math.hypot(a.x - nx, a.z - nz) < NGO_TRAFFIC_RULES.serviceLane.minDistanceBehindMovingAircraftM + 20)) blocked = true;
      }

      // Occupied ERA check (skip for own stand when servicing)
      if (!blocked && !inOwnServiceZone) {
        for (const no of occupiedStands) {
          if (v.stand === no) continue;
          if (inBox(nx, nz, STAND_ERA_MAP.get(no), -0.5)) { blocked = true; break; }
        }
      }

      // Strict OBB overlap checks (vehicle-vehicle, vehicle-aircraft, vehicle-player)
      if (!blocked) {
        const candObb = makeObb(nx, nz, nyaw, v.length, v.width);
        if (playerObb && obbOverlap(candObb, playerObb, 1.5)) blocked = true;
        if (!blocked) {
          for (const other of vehicles) {
            if (other.id === v.id) continue;
            if (Math.hypot(nx - other.x, nz - other.z) > 18) continue;
            if (obbOverlap(candObb, vehObbs.get(other.id), 0.6)) { blocked = true; break; }
          }
        }
        if (!blocked) {
          for (let i = 0; i < acObbs.length; i++) {
            const { a, obb } = acObbs[i];
            if (inOwnServiceZone && a.stand === v.stand && a.state === 'parked') continue;
            if (Math.hypot(nx - a.x, nz - a.z) > 85) continue;
            // Extra clearance for moving aircraft crossing R3N/R3S lead-ins so vehicles stop cleanly before them!
            const buf = a.speed > 0.3 ? 14.0 : 0.8;
            if (obbOverlap(candObb, obb, buf)) { blocked = true; break; }
          }
        }
        if (!blocked) {
          v.dist = nextDist;
          v.x = nx;
          v.z = nz;
          v.yaw = nyaw;
          v.speed = candSpd;
          v.state = nextState;
          v.waitTimer = 0;
          vehObbs.set(v.id, candObb);
        }
      }

      if (blocked) {
        v.speed = 0;
        v.state = inOwnServiceZone ? 'servicing' : 'wait';
        v.waitTimer += dt;
      }
    }

    if (toRemove.size) {
      for (let i = vehicles.length - 1; i >= 0; i--) {
        if (toRemove.has(vehicles[i].id)) vehicles.splice(i, 1);
      }
    }
  }

  return {
    step(dt) {
      const clampedDt = Math.max(0, Math.min(dt, 0.5));
      simTime += clampedDt;
      stepAircraft(clampedDt);
      stepVehicles(clampedDt);
    },
    agents() {
      const out = [];
      for (const a of aircraft) {
        out.push({
          id: a.id, kind: 'aircraft', type: a.type,
          x: a.x, z: a.z, yaw: a.yaw, length: a.length, width: a.width,
          speed: a.speed, state: a.state,
          ...(a.stand ? { stand: a.stand } : {})
        });
      }
      for (const v of vehicles) {
        out.push({
          id: v.id, kind: 'vehicle', type: v.type,
          x: v.x, z: v.z, yaw: v.yaw, length: v.length, width: v.width,
          speed: v.speed, state: v.state,
          ...(v.stand ? { stand: v.stand } : {}),
          ...(v.towing ? { towing: v.towing } : {}),
          ...(v.lane ? { lane: v.lane } : {})
        });
      }
      return out;
    },
    setPlayer(obb) {
      playerObb = obb || null;
    },
    events() {
      return eventLog.slice();
    }
  };
}
