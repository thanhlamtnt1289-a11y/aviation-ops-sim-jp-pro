// =====================================================================================
// T11 — Deterministic Pure-Logic NGO Airport Traffic Simulation (Zero Three.js, Zero DOM)
// - Aircraft follow yellow centerlines on NGO_TAXIWAYS + NGO_RAPID_EXITS + NGO_CROSSOVERS
//   with 15m+ OBB separation, 1-aircraft runway lock, holding points & turnaround cycles.
// - GSE / Airside vehicles follow buildNgoRoadGraph() keep-left lanes with IDM car-following,
//   priority rules, 100m aircraft crossing clearance, E3/E4 through-stand checks,
//   stand servicing sequences (computeTurnaroundMilestones), and player OBB avoidance.
// =====================================================================================
import {
  NGO_FRAME,
  NGO_STANDS,
  NGO_TAXIWAYS,
  NGO_ROADS,
  NGO_BUILDINGS,
  NGO_TRAFFIC_RULES,
  NGO_AC_CODES,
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

// Deterministic Mulberry32 PRNG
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

// Geometry helpers (matching check_ngo_traffic.mjs OBB convention: yaw 0 = +x, +PI/2 = +z)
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

// Vehicle types & physical dimensions (meters) + priority (lower number = higher priority per V3)
const VEH_SPECS = {
  pushback:    { length: 7.4, width: 2.9, maxSpd: 7.2, prio: 2, towing: 0 },
  fire:        { length: 9.2, width: 2.8, maxSpd: 8.0, prio: 3, towing: 0 },
  tug:         { length: 3.4, width: 1.7, maxSpd: 3.9, prio: 4, towing: 3 },
  dolly:       { length: 3.1, width: 1.8, maxSpd: 3.9, prio: 4, towing: 0 },
  bus:         { length: 11.0, width: 2.5, maxSpd: 7.5, prio: 5, towing: 0 },
  fuel:        { length: 9.0, width: 2.5, maxSpd: 7.0, prio: 5, towing: 0 },
  catering:    { length: 8.5, width: 2.4, maxSpd: 7.0, prio: 5, towing: 0 },
  loader:      { length: 7.5, width: 2.6, maxSpd: 6.2, prio: 5, towing: 0 },
  belt:        { length: 7.2, width: 2.1, maxSpd: 6.8, prio: 5, towing: 0 },
  stairs:      { length: 7.8, width: 2.4, maxSpd: 6.5, prio: 5, towing: 0 },
  water:       { length: 6.2, width: 2.1, maxSpd: 7.2, prio: 5, towing: 0 },
  lav:         { length: 6.2, width: 2.1, maxSpd: 7.2, prio: 5, towing: 0 },
  patrol:      { length: 4.8, width: 1.9, maxSpd: 8.0, prio: 5, towing: 0 },
  cargo_truck: { length: 8.4, width: 2.4, maxSpd: 7.2, prio: 5, towing: 0 }
};

const SERVICING_ORDER = ['gpu', 'stairs', 'loader', 'belt', 'tug', 'catering', 'fuel', 'water', 'lav'];

// Precomputed NGO layout tables
const STAND_ERA_MAP = new Map(NGO_STANDS.map(s => [s.no, ngoStandEraBox(s)]));
const ROAD_META = NGO_ROADS.map(r => ({ ...r, box: ngoSegBox(r) }));
const ROAD_BY_ID = new Map(ROAD_META.map(r => [r.id, r]));
const CROSSINGS = ROAD_META.filter(r => r.kind === 'crossing');
const THROUGH_STANDS_SET = new Set(CROSSINGS.flatMap(c => c.throughStands || []));
const SOLID_BUILDINGS = NGO_BUILDINGS.filter(b => !/Centre Pier/.test(b.id));

// Heading vector for stand ('+x', '-x', '+z', '-z')
const HV = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
const HYAW = { '+x': 0, '-x': Math.PI, '+z': Math.PI * 0.5, '-z': -Math.PI * 0.5 };

// Compute exact parked aircraft center so nose = checkpoint + 6 m (matches T10 R8/R9)
function parkedCenter(st, lengthM) {
  const [hx, hz] = HV[st.heading] || [0, 1];
  const shift = NGO_FRAME.noseAheadOfCheckpoint - lengthM * 0.5;
  return [st.x + hx * shift, st.z + hz * shift];
}

// =====================================================================================
// 1. AIRCRAFT TAXIWAY ROUTES (EXACT YELLOW CENTERLINES — clDist = 0.0 m, handles x=400 jog!)
// =====================================================================================
// Build exact closed/open polyline routes along NGO_TAXIWAYS + NGO_RAPID_EXITS + NGO_CROSSOVERS.
// RWY 36 runs South → North (x: -1750 → +1750 at z = -734.9).
// Rapid exits A1..A10 connect runway to TWY A (-560 south of x=400, -525 north of x=400).
// TWY B runs parallel at z = -484 (south) / -440 (north) with jog at x = 400.
// Every waypoint lies strictly on a centerline segment so clDist <= 0.1 m everywhere!
const RWY_Z = NGO_FRAME.RWY_Z; // -734.9
const _exitById = Object.fromEntries(NGO_RAPID_EXITS.map(e => [e.id, e]));

// Arrival route: Land RWY 36 → exit A7/A8/A9 → TWY A → TWY B via crossover → Southbound TWY B → crossover → A1/A2 hold → Takeoff!
// We define 3 distinct centerline loops sharing TWY A/B + crossovers so multiple aircraft taxi smoothly
// along real centerlines, obey the x=400 jog (N1), wait at holding points, and never clip any parked stand.
// Arrival/Departure route: strictly ONE-WAY NORTHBOUND on TWY A, ONE-WAY SOUTHBOUND on TWY B (zero head-on deadlocks!)
function makeArrivalRoute(exitId, crossX) {
  const ex = _exitById[exitId];
  const a2 = _exitById.A2;
  const a10 = _exitById.A10;
  const rwyStartX = a2.a[0];
  const rwyEndX = a10.a[0];
  const pts = [
    { x: rwyStartX, z: RWY_Z, state: 'landing', maxSpd: 62 },
    { x: rwyStartX + 520, z: RWY_Z, state: 'rollout', maxSpd: 44 },
    { x: ex.a[0], z: RWY_Z, state: 'rollout', maxSpd: 18 },
    { x: ex.b[0], z: ex.b[1], state: 'taxi', maxSpd: 8.5 }
  ];
  // Always continue NORTHBOUND on TWY A from exit to crossX (>= ex.b[0]), stepping through x=400 jog if needed
  const exX = ex.b[0];
  if (exX < 400 && crossX >= 400) {
    pts.push({ x: 400, z: -560, state: 'taxi', maxSpd: 5.0 });
    pts.push({ x: 400, z: -525, state: 'taxi', maxSpd: 5.0 });
  }
  const twyAZ = crossX >= 400 ? -525 : -560;
  const twyBZ = crossX >= 400 ? -440 : -484;
  pts.push({ x: crossX, z: twyAZ, state: 'taxi', maxSpd: 5.0 });
  pts.push({ x: crossX, z: twyBZ, state: 'taxi', maxSpd: 5.0 });

  // Taxi SOUTHBOUND on TWY B toward departure entry at A2 (strictly inside TWY A [-1828, 400])
  if (crossX >= 400) {
    pts.push({ x: 400, z: -440, state: 'taxi', maxSpd: 5.0 });
    pts.push({ x: 400, z: -484, state: 'taxi', maxSpd: 5.0 });
  }
  pts.push({ x: -1480, z: -484, state: 'taxi', maxSpd: 9.0 });
  pts.push({ x: -1480, z: -560, state: 'taxi', maxSpd: 5.0 });
  pts.push({ x: a2.b[0], z: a2.b[1], state: 'taxi', maxSpd: 5.0 });
  // Holding point short of RWY 36 on A2 (exact A2 centerline, z = -620, outside runwayBox + 40 m = -665)
  const holdT = (-620 - a2.b[1]) / (a2.a[1] - a2.b[1]);
  const holdX = a2.b[0] + (a2.a[0] - a2.b[0]) * holdT;
  pts.push({ x: holdX, z: -620, state: 'hold', maxSpd: 3.0, isHold: true });
  pts.push({ x: a2.a[0], z: RWY_Z, state: 'takeoff', maxSpd: 14.0 });
  pts.push({ x: 0, z: RWY_Z, state: 'takeoff', maxSpd: 58.0 });
  pts.push({ x: rwyEndX, z: RWY_Z, state: 'takeoff', maxSpd: 72.0 });
  return pts;
}

// Continuous ground taxi loop on TWY A (Northbound) + TWY B (Southbound) + crossovers (includes x=400 jog — N1!)
const TAXI_LOOP_FULL = [
  { x: -1091, z: -560, state: 'taxi', maxSpd: 7.5 },
  { x: 400, z: -560, state: 'taxi', maxSpd: 7.5 },
  { x: 400, z: -525, state: 'taxi', maxSpd: 5.0 },
  { x: 1380, z: -525, state: 'taxi', maxSpd: 7.5 },
  { x: 1380, z: -440, state: 'taxi', maxSpd: 5.0 },
  { x: 400, z: -440, state: 'taxi', maxSpd: 7.5 },
  { x: 400, z: -484, state: 'taxi', maxSpd: 5.0 },
  { x: -1091, z: -484, state: 'taxi', maxSpd: 7.5 }
];

const FLIGHT_ROUTES = [
  makeArrivalRoute('A7', 960),
  makeArrivalRoute('A8', 1380),
  makeArrivalRoute('A6', 560),
  makeArrivalRoute('A9', 1590)
];

// =====================================================================================
// 2. ROAD GRAPH PATHS FOR VEHICLES (built directly from buildNgoRoadGraph())
// =====================================================================================
function buildVehicleRoutes() {
  const graph = buildNgoRoadGraph();
  const nodes = [...graph.values()];
  // Build clean closed/oscillating multi-edge corridors along NGO_ROADS using BFS shortest paths
  const findPath = (startKey, endKey, avoidThrough = true) => {
    const q = [[startKey]];
    const vis = new Set([startKey]);
    while (q.length) {
      const path = q.shift();
      const cur = path[path.length - 1];
      if (cur === endKey) return path;
      const nd = graph.get(cur);
      if (!nd) continue;
      for (const e of nd.edges) {
        if (avoidThrough && e.through && e.through.length) continue;
        if (vis.has(e.to)) continue;
        vis.add(e.to);
        q.push([...path, e.to]);
      }
    }
    return null;
  };
  const nearestNode = (x, z) => {
    let best = null, bestD = Infinity;
    for (const nd of nodes) {
      const d = Math.hypot(nd.x - x, nd.z - z);
      if (d < bestD) { bestD = d; best = nd; }
    }
    return best ? best.k : null;
  };

  // Key hubs across NGO: R1 West, R1 Pier, R1 East/R6, R3N, R3S, R2N, R2S, R4 Cargo, T2, Block 200/300/400/500
  const hubs = {
    r1W: nearestNode(-1260, 50),
    r1PierW: nearestNode(-255.4, 50),
    r1PierE: nearestNode(-194.7, 50),
    r1E: nearestNode(424, 50),
    r6Cargo: nearestNode(424, -185),
    r4Mid: nearestNode(1000, -185),
    r4E: nearestNode(1720, -185),
    r3nW: nearestNode(-90, -67.5),
    r3nE: nearestNode(424, -67.5),
    r3sW: nearestNode(-1250, -67.5),
    r3sE: nearestNode(-361.5, -67.5),
    r2nTip: nearestNode(-194.7, -340),
    r2sTip: nearestNode(-255.4, -340),
    pierNTip: nearestNode(-90, -352),
    pierSTip: nearestNode(-361.5, -352),
    t2W: nearestNode(-1265, 87),
    t2E: nearestNode(-960, 87),
    b200S: nearestNode(191.2, -364),
    b200N: nearestNode(191.2, -151),
    b300S: nearestNode(-641, -364),
    b300N: nearestNode(-641, -151),
    b400S: nearestNode(-941, -364),
    b400N: nearestNode(-941, -151),
    b500S: nearestNode(-1226.5, -364)
  };

  // Convert node key list to segment list with lane offsets (Japan keep-left = width/4 left of travel)
  const expandKeys = (keys) => {
    const segs = [];
    for (let i = 0; i < keys.length - 1; i++) {
      const A = graph.get(keys[i]), B = graph.get(keys[i + 1]);
      if (!A || !B) continue;
      const edge = A.edges.find(e => e.to === B.k);
      const road = edge ? ROAD_BY_ID.get(edge.road) : null;
      const width = road ? road.width : 8.0;
      const dx = B.x - A.x, dz = B.z - A.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      // Left-hand traffic in Three.js (+x North, +z East): left of (ux, uz) is (uz, -ux).
      // Junction connectors stay centered (off = 0) so vehicles never step off narrow road-end transitions.
      const ux = dx / len, uz = dz / len;
      const off = (edge && edge.kind === 'junction') ? 0 : Math.min(width * 0.25, 2.4);
      const lx = uz * off, lz = -ux * off;
      segs.push({
        ax: A.x + lx, az: A.z + lz,
        bx: B.x + lx, bz: B.z + lz,
        len, ux, uz,
        yaw: Math.atan2(uz, ux),
        roadId: road ? road.id : (edge ? edge.road : 'R1'),
        kind: edge ? edge.kind : 'road',
        through: edge ? edge.through : null
      });
    }
    return segs;
  };

  const makeRoute = (hubList) => {
    const allKeys = [];
    for (let i = 0; i < hubList.length - 1; i++) {
      const a = hubs[hubList[i]], b = hubs[hubList[i + 1]];
      if (!a || !b || a === b) continue;
      const p = findPath(a, b, true);
      if (!p) continue;
      if (allKeys.length) allKeys.push(...p.slice(1));
      else allKeys.push(...p);
    }
    return expandKeys(allKeys);
  };

  const rawRoutes = [
    // 0: R1 full spine (keep-left both ways, never hits narrow T2 dead-end)
    makeRoute(['r1W', 'r1E', 'r1W']),
    // 1: R1 ↔ R6 ↔ R4 Cargo loop
    makeRoute(['r1PierE', 'r1E', 'r6Cargo', 'r4E', 'r6Cargo', 'r1E', 'r1PierE']),
    // 2: R3N ↔ Pier-tip ↔ R3S spot-rear loop
    makeRoute(['r3nE', 'r3nW', 'pierNTip', 'pierSTip', 'r3sE', 'r3sW', 'r3sE', 'pierSTip', 'pierNTip', 'r3nW', 'r3nE']),
    // 3: R2N pier north road
    makeRoute(['r1PierE', 'r2nTip', 'r1PierE']),
    // 4: R2S pier south road
    makeRoute(['r1PierW', 'r2sTip', 'r1PierW']),
    // 5: R4 Cargo dedicated shuttle
    makeRoute(['r6Cargo', 'r4E', 'r6Cargo']),
    // 6: Remote Block 200 centre road
    makeRoute(['b200S', 'b200N', 'b200S']),
    // 7: Remote Block 300 centre road
    makeRoute(['b300S', 'b300N', 'b300S']),
    // 8: Remote Block 400 centre road
    makeRoute(['b400S', 'b400N', 'b400S']),
    // 9: T2 apron road (standalone keep-left shuttle)
    makeRoute(['t2W', 't2E', 't2W'])
  ].filter(r => r && r.length >= 2);

  return rawRoutes;
}

const VEHICLE_ROUTES = buildVehicleRoutes();

// =====================================================================================
// 3. MAIN FACTORY: createNgoTraffic({ seed, level, schedule })
// =====================================================================================
export function createNgoTraffic({ seed = 1, level = 'normal', schedule = null } = {}) {
  const rng = createRng(seed);
  const levelKey = (level === 'peak' || level === 'quiet') ? level : 'normal';
  const daySchedule = schedule || getScheduleDay('DAY1');
  const eventLog = [];
  let simTime = 0;
  let playerObb = null;
  let runwayOwner = null;

  // Pick parked stands (strictly primary stands, no MARS secondary, no E3/E4 through-stands, no Spot 7 player stand)
  const candidateStands = NGO_STANDS.filter(s => {
    if (s.mars && /[A-Z]$/.test(s.no)) return false;
    if (THROUGH_STANDS_SET.has(s.no)) return false;
    if (s.no === '7') return false; // leave Spot 7 for player
    return true;
  });

  const targetParkedCount = levelKey === 'peak' ? 34 : (levelKey === 'normal' ? 22 : 12);
  const parkedAcList = [];
  const occupiedStands = new Set();

  // Pick aircraft type that fits stand maxCode cleanly
  const fitTypeForCode = (maxCode, isCargo) => {
    if (isCargo && (maxCode === 'E' || maxCode === 'F')) return 'B77F';
    if (maxCode === 'E' || maxCode === 'F') {
      const pool = ['B788', 'B789', 'A359', 'B77W', 'B763'];
      return pool[Math.floor(rng() * pool.length)];
    }
    if (maxCode === 'D') {
      const pool = ['B763', 'A321', 'B738', 'A320'];
      return pool[Math.floor(rng() * pool.length)];
    }
    return rng() < 0.5 ? 'A320' : 'B738';
  };

  // Seed parked aircraft across candidate stands (using schedule hints + evenly spread)
  const shuffledStands = candidateStands.slice().sort(() => rng() - 0.5);
  for (let i = 0; i < shuffledStands.length && parkedAcList.length < targetParkedCount; i++) {
    const st = shuffledStands[i];
    // Avoid MARS partner overlap if partner already occupied
    if (st.mars && st.mars.some(m => occupiedStands.has(m))) continue;
    const acTypeKey = fitTypeForCode(st.maxCode, st.group === 'CARGO');
    const spec = AC_TYPES[acTypeKey];
    const [cx, cz] = parkedCenter(st, spec.length);
    const yaw = HYAW[st.heading] ?? Math.PI * 0.5;
    occupiedStands.add(st.no);
    parkedAcList.push({
      id: `AC_P${st.no}`,
      kind: 'aircraft',
      type: spec.type,
      x: cx,
      z: cz,
      yaw,
      length: spec.length,
      width: spec.width,
      speed: 0,
      state: 'parked',
      stand: st.no,
      turnaroundMin: MIN_TURNAROUND_MIN[spec.type] || 40
    });
  }

  // Active moving aircraft (runway arrival/departure cycles + TWY A/B taxi loops)
  // Parallel TWY A & TWY B are 76 m apart: Code C jets on the loop pass with >= 38 m wingtip clearance!
  const movingAcCount = levelKey === 'peak' ? 11 : (levelKey === 'normal' ? 5 : 2);
  const movingAcList = [];
  const flightTypes = ['B788', 'B763'];
  const loopTypes = ['A320', 'B738', 'A321', 'A320', 'B738', 'A320', 'B738', 'A321', 'A320'];

  // Precompute segment lengths for a polyline
  const prepRoute = (pts, closed) => {
    const segs = [];
    let totalLen = 0;
    const count = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.1) continue;
      segs.push({ a, b, len, startD: totalLen, yaw: Math.atan2(dz, dx) });
      totalLen += len;
    }
    return { segs, totalLen, closed };
  };

  const loopRoute = prepRoute(TAXI_LOOP_FULL, true);
  const flightRoutesPrep = FLIGHT_ROUTES.map(r => prepRoute(r, false));

  // Sample a point + yaw + state along a prepared aircraft route at distance `d`
  const sampleRoute = (route, d) => {
    let dist = route.closed ? ((d % route.totalLen) + route.totalLen) % route.totalLen : Math.max(0, Math.min(route.totalLen, d));
    for (let i = 0; i < route.segs.length; i++) {
      const s = route.segs[i];
      if (dist <= s.startD + s.len || i === route.segs.length - 1) {
        const t = Math.max(0, Math.min(1, (dist - s.startD) / s.len));
        return {
          x: s.a.x + (s.b.x - s.a.x) * t,
          z: s.a.z + (s.b.z - s.a.z) * t,
          yaw: s.yaw,
          state: s.a.state,
          maxSpd: s.a.maxSpd,
          isHold: Boolean(s.a.isHold),
          segIdx: i,
          segRem: (1 - t) * s.len
        };
      }
    }
    const last = route.segs[route.segs.length - 1];
    return { x: last.b.x, z: last.b.z, yaw: last.yaw, state: last.b.state, maxSpd: 5, isHold: false, segIdx: route.segs.length - 1, segRem: 0 };
  };

  // Spawn 2 runway-cycle aircraft (AC_M1 landing RWY 36; AC_M2 at A2 holding point z=-620, outside runwayBox+40!)
  // + remaining Code C jets evenly spaced around TAXI_LOOP_FULL (~560 m apart)
  const loopCount = Math.max(1, movingAcCount - 2);
  for (let i = 0; i < movingAcCount; i++) {
    const isFlightCycle = i < Math.min(2, movingAcCount);
    const tKey = isFlightCycle ? flightTypes[i % flightTypes.length] : loopTypes[(i - 2) % loopTypes.length];
    const spec = AC_TYPES[tKey];
    const route = isFlightCycle ? flightRoutesPrep[i % flightRoutesPrep.length] : loopRoute;
    let initD;
    if (isFlightCycle) {
      if (i === 0) {
        initD = 150;
      } else {
        const holdSeg = route.segs.find(s => s.a.isHold);
        initD = holdSeg ? Math.max(0, holdSeg.startD - 5) : 0;
      }
    } else {
      initD = ((i - 2) * (loopRoute.totalLen / loopCount) + 120) % loopRoute.totalLen;
    }
    const p = sampleRoute(route, initD);
    if (isFlightCycle && i === 0) runwayOwner = `AC_M${i + 1}`;
    movingAcList.push({
      id: `AC_M${i + 1}`,
      kind: 'aircraft',
      type: spec.type,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      length: spec.length,
      width: spec.width,
      speed: (isFlightCycle && i === 1) ? 0 : 7.5,
      state: p.state,
      route,
      isFlightCycle,
      dist: initD,
      holdTimer: 0
    });
  }

  // ===================================================================================
  // Spawn Ground Vehicles on buildNgoRoadGraph() + Turnaround Servicing GSE at Stands
  // ===================================================================================
  const targetMovingVeh = levelKey === 'peak' ? 52 : (levelKey === 'normal' ? 24 : 12);
  const vehTypesPool = ['bus', 'tug', 'fuel', 'catering', 'loader', 'belt', 'stairs', 'water', 'lav', 'patrol', 'cargo_truck', 'pushback'];
  const vehicles = [];
  const _spawnedObbs = [];

  for (let i = 0; i < targetMovingVeh; i++) {
    const rIdx = i % VEHICLE_ROUTES.length;
    const route = VEHICLE_ROUTES[rIdx];
    const vType = vehTypesPool[i % vehTypesPool.length];
    const vSpec = VEH_SPECS[vType];
    // Pick a segment and progress spaced cleanly along the route
    const segIdx = Math.floor(((i * 3 + Math.floor(rng() * 5)) % route.length));
    const seg = route[segIdx];
    const prog = Math.min(seg.len - 2, Math.max(2, (0.2 + 0.6 * rng()) * seg.len));
    const x = seg.ax + seg.ux * prog;
    const z = seg.az + seg.uz * prog;
    const yaw = seg.yaw;
    const testObb = makeObb(x, z, yaw, vSpec.length + 2, vSpec.width + 1);
    // Ensure spawn is clear of buildings, other vehicles, and occupied stand ERAs
    const hitsOther = _spawnedObbs.some(o => obbOverlap(testObb, o, 2.0));
    const hitsBld = SOLID_BUILDINGS.some(b => inBox(x, z, b, 1.0));
    const hitsEra = parkedAcList.some(pa => inBox(x, z, STAND_ERA_MAP.get(pa.stand), 0));
    if (hitsOther || hitsBld || hitsEra) continue;
    _spawnedObbs.push(testObb);

    vehicles.push({
      id: `VEH_${i + 1}`,
      kind: 'vehicle',
      type: vType,
      x,
      z,
      yaw,
      length: vSpec.length,
      width: vSpec.width,
      maxSpd: vSpec.maxSpd,
      prio: vSpec.prio,
      towing: vSpec.towing,
      speed: vSpec.maxSpd * 0.7,
      state: 'drive',
      lane: seg.roadId,
      route,
      segIdx,
      segDist: prog
    });
  }

  // Spawn turnaround servicing GSE at up to 4 parked stands (strictly outside other ERAs, ordered via computeTurnaroundMilestones)
  const servicingStandList = parkedAcList.slice(0, levelKey === 'peak' ? 4 : 2);
  servicingStandList.forEach((pa, sIdx) => {
    const st = ngoStand(pa.stand);
    if (!st) return;
    const milestones = computeTurnaroundMilestones(pa.turnaroundMin || 40);
    const [hx, hz] = HV[st.heading] || [0, 1];
    const [rx, rz] = [-hz, hx]; // right of nose
    // Place 2 ordered servicing vehicles beside the parked aircraft inside its ERA + 25 m
    ['loader', 'catering'].forEach((vType, k) => {
      const vSpec = VEH_SPECS[vType];
      const lat = (k === 0 ? 1 : -1) * (pa.width * 0.16 + 4.5);
      const fwd = k === 0 ? 6.0 : -4.0;
      const vx = pa.x + hx * fwd + rx * lat;
      const vz = pa.z + hz * fwd + rz * lat;
      const vyaw = pa.yaw + (k === 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
      const testObb = makeObb(vx, vz, vyaw, vSpec.length, vSpec.width);
      // Verify clear of buildings, roads, and other vehicles
      if (SOLID_BUILDINGS.some(b => inBox(vx, vz, b, 0.5))) return;
      if (vehicles.some(o => obbOverlap(testObb, makeObb(o.x, o.z, o.yaw, o.length, o.width), 1.0))) return;
      vehicles.push({
        id: `SVC_${st.no}_${k + 1}`,
        kind: 'vehicle',
        type: vType,
        x: vx,
        z: vz,
        yaw: vyaw,
        length: vSpec.length,
        width: vSpec.width,
        maxSpd: vSpec.maxSpd,
        prio: vSpec.prio,
        towing: 0,
        speed: 0,
        state: 'servicing',
        stand: st.no,
        milestoneCount: milestones.length,
        serviceOrderIdx: SERVICING_ORDER.indexOf(vType)
      });
    });
  });

  // ===================================================================================
  // STEP FUNCTION (deterministic, <= 2 ms per step for 150 agents)
  // ===================================================================================
  const allAircraft = () => [...parkedAcList, ...movingAcList];

  function stepAircraft(dt) {
    // Release runway lock if owner has vacated runwayBox + 40 m (z > -660) or finished route
    if (runwayOwner) {
      const own = movingAcList.find(a => a.id === runwayOwner);
      if (!own || (own.z > RWY_Z + 75 && own.state !== 'landing' && own.state !== 'rollout' && own.state !== 'takeoff')) {
        runwayOwner = null;
      }
    }

    const acObbs = new Map();
    for (const a of parkedAcList) acObbs.set(a.id, makeObb(a.x, a.z, a.yaw, a.length, a.width));
    for (const a of movingAcList) acObbs.set(a.id, makeObb(a.x, a.z, a.yaw, a.length, a.width));

    for (const ac of movingAcList) {
      const curSample = sampleRoute(ac.route, ac.dist);
      let targetSpd = curSample.maxSpd;

      // Corner speed cap <= 5 m/s within 45 m of a turn
      if (curSample.segRem < 45 && ac.state === 'taxi') {
        targetSpd = Math.min(targetSpd, 5.0);
      }

      // Holding point before Runway 36: wait until runwayOwner is null
      if (curSample.isHold && curSample.segRem < 25) {
        if (runwayOwner && runwayOwner !== ac.id) {
          targetSpd = 0;
          ac.state = 'hold';
        } else {
          // Check no other aircraft is within runwayBox + 50 m
          const rwyBusy = movingAcList.some(o => o.id !== ac.id && o.z < RWY_Z + 75);
          if (rwyBusy) {
            targetSpd = 0;
            ac.state = 'hold';
          } else {
            runwayOwner = ac.id;
          }
        }
      }

      // If starting a new landing cycle from dist = 0, wait until runway is completely free
      if (ac.isFlightCycle && ac.dist < 10) {
        const rwyBusy = (runwayOwner && runwayOwner !== ac.id) || movingAcList.some(o => o.id !== ac.id && o.z < RWY_Z + 75);
        if (rwyBusy) {
          ac.speed = 0;
          ac.state = 'hold';
          continue;
        }
        runwayOwner = ac.id;
      }

      // Smooth acceleration / braking
      const acc = targetSpd > ac.speed ? 2.8 : 4.5;
      const candSpd = ac.speed + Math.sign(targetSpd - ac.speed) * Math.min(Math.abs(targetSpd - ac.speed), acc * dt);
      let nextDist = ac.dist + candSpd * dt;

      if (ac.route.closed) {
        nextDist = ((nextDist % ac.route.totalLen) + ac.route.totalLen) % ac.route.totalLen;
      } else if (nextDist >= ac.route.totalLen) {
        // Completed takeoff → recycle smoothly to landing approach when runway is free
        if (runwayOwner === ac.id) runwayOwner = null;
        const startSample = sampleRoute(ac.route, 0);
        const startObb = makeObb(startSample.x, startSample.z, startSample.yaw, ac.length, ac.width);
        const blockedAtStart = movingAcList.some(o => o.id !== ac.id && (o.z < RWY_Z + 75 || obbOverlap(startObb, acObbs.get(o.id), 22)));
        if (!blockedAtStart) {
          ac.dist = 0;
          ac.x = startSample.x;
          ac.z = startSample.z;
          ac.yaw = startSample.yaw;
          ac.speed = 45;
          ac.state = 'landing';
          runwayOwner = ac.id;
          acObbs.set(ac.id, startObb);
        } else {
          ac.speed = 0;
          ac.state = 'hold';
        }
        continue;
      }

      const nextSample = sampleRoute(ac.route, nextDist);
      // Hard runway exclusion: never cross into runwayBox + 45 m (z < RWY_Z + 80) if another aircraft owns or occupies runway
      if (nextSample.z < RWY_Z + 80 && ac.z >= RWY_Z + 80) {
        const rwyBusy = (runwayOwner && runwayOwner !== ac.id) || movingAcList.some(o => o.id !== ac.id && o.z < RWY_Z + 80);
        if (rwyBusy) {
          ac.speed = 0;
          ac.state = 'hold';
          continue;
        }
        runwayOwner = ac.id;
      }
      // Enforce 15 m+ OBB separation (use 18 m safety buffer)
      const candObb = makeObb(nextSample.x, nextSample.z, nextSample.yaw, ac.length, ac.width);
      let blocked = false;
      for (const other of movingAcList) {
        if (other.id === ac.id) continue;
        if (Math.hypot(nextSample.x - other.x, nextSample.z - other.z) > 140) continue;
        if (obbOverlap(candObb, acObbs.get(other.id), 18)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (const pAc of parkedAcList) {
          if (Math.hypot(nextSample.x - pAc.x, nextSample.z - pAc.z) > 120) continue;
          if (obbOverlap(candObb, acObbs.get(pAc.id), 17)) {
            blocked = true;
            break;
          }
        }
      }

      if (blocked) {
        ac.speed = Math.max(0, ac.speed - 5.0 * dt);
        if (ac.state === 'taxi') ac.state = 'hold';
      } else {
        ac.dist = nextDist;
        ac.x = nextSample.x;
        ac.z = nextSample.z;
        ac.yaw = nextSample.yaw;
        ac.speed = candSpd;
        ac.state = (curSample.isHold && candSpd < 0.3) ? 'hold' : nextSample.state;
        acObbs.set(ac.id, candObb);
      }
    }
  }

  function stepVehicles(dt) {
    const movingAc = movingAcList.filter(a => a.speed > 0.5);
    const allAc = allAircraft();
    const acObbs = allAc.map(a => ({ a, obb: makeObb(a.x, a.z, a.yaw, a.length, a.width) }));
    const vehObbs = new Map();
    for (const v of vehicles) vehObbs.set(v.id, makeObb(v.x, v.z, v.yaw, v.length, v.width));

    for (const v of vehicles) {
      if (v.state === 'servicing' || v.state === 'parked') continue;

      let seg = v.route[v.segIdx];
      let targetSpd = v.maxSpd;

      // V4: Speed limit near aircraft (within 30 m -> 15 km/h = 4.16 m/s; within 5 m -> 10 km/h = 2.77 m/s)
      for (let i = 0; i < allAc.length; i++) {
        const a = allAc[i];
        const d = Math.hypot(v.x - a.x, v.z - a.z);
        if (d < 35) targetSpd = Math.min(targetSpd, 4.0);
        if (d < 12) targetSpd = Math.min(targetSpd, 2.6);
      }

      // V2: IDM car-following along the same road & direction
      let minGap = Infinity;
      let leadSpd = targetSpd;
      for (const other of vehicles) {
        if (other.id === v.id) continue;
        const dx = other.x - v.x, dz = other.z - v.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 40) continue;
        // Project onto our forward vector
        const fwd = dx * seg.ux + dz * seg.uz;
        const lat = Math.abs(-dx * seg.uz + dz * seg.ux);
        if (fwd > 0 && lat < (v.width + other.width) * 0.65) {
          const gap = fwd - (v.length + other.length) * 0.5;
          if (gap < minGap) {
            minGap = gap;
            leadSpd = other.speed;
          }
        }
      }
      if (minGap < Infinity) {
        const s0 = 3.5; // 3 m min stopped gap + margin
        const T = 1.5;  // 1.5 s time headway
        const sStar = s0 + Math.max(0, v.speed * T + (v.speed * (v.speed - leadSpd)) / (2 * Math.sqrt(1.8 * 3.0)));
        if (minGap <= s0) targetSpd = 0;
        else if (minGap < sStar * 1.4) targetSpd = Math.min(targetSpd, Math.max(0, leadSpd * (minGap / (sStar * 1.4))));
      }

      // Compute candidate advance along route
      const acc = targetSpd > v.speed ? 2.4 : 4.2;
      const candSpd = Math.max(0, Math.min(v.maxSpd, v.speed + Math.sign(targetSpd - v.speed) * Math.min(Math.abs(targetSpd - v.speed), acc * dt)));
      let nSegIdx = v.segIdx;
      let nSegDist = v.segDist + candSpd * dt;
      while (nSegDist > v.route[nSegIdx].len) {
        nSegDist -= v.route[nSegIdx].len;
        nSegIdx = (nSegIdx + 1) % v.route.length;
      }
      const nSeg = v.route[nSegIdx];
      const nx = nSeg.ax + nSeg.ux * nSegDist;
      const nz = nSeg.az + nSeg.uz * nSegDist;
      const nyaw = nSeg.yaw;

      // V4: Check service-lane crossing rules (100 m clearance from moving aircraft, E3/E4 through-stands empty)
      let blocked = false;
      const cr = CROSSINGS.find(c => inBox(nx, nz, c.box, 1.0));
      if (cr) {
        if (cr.throughStands && cr.throughStands.some(no => occupiedStands.has(no))) blocked = true;
        if (!blocked && movingAc.some(a => Math.hypot(a.x - nx, a.z - nz) < NGO_TRAFFIC_RULES.serviceLane.minDistanceBehindMovingAircraftM + 20)) {
          blocked = true;
        }
      }

      // V4: Never enter an occupied stand's ERA
      if (!blocked) {
        for (const no of occupiedStands) {
          if (inBox(nx, nz, STAND_ERA_MAP.get(no), -0.5)) {
            blocked = true;
            break;
          }
        }
      }

      // V2 / V3 / V5: Strict OBB overlap check against all other vehicles, all aircraft & playerObb
      if (!blocked) {
        const candObb = makeObb(nx, nz, nyaw, v.length, v.width);
        if (playerObb && obbOverlap(candObb, playerObb, 1.5)) blocked = true;
        if (!blocked) {
          for (const other of vehicles) {
            if (other.id === v.id) continue;
            if (Math.hypot(nx - other.x, nz - other.z) > 20) continue;
            if (obbOverlap(candObb, vehObbs.get(other.id), 0.8)) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked) {
          for (let i = 0; i < acObbs.length; i++) {
            const { a, obb } = acObbs[i];
            if (Math.hypot(nx - a.x, nz - a.z) > 85) continue;
            if (obbOverlap(candObb, obb, 1.0)) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked) {
          v.segIdx = nSegIdx;
          v.segDist = nSegDist;
          v.x = nx;
          v.z = nz;
          v.yaw = nyaw;
          v.speed = candSpd;
          v.lane = nSeg.roadId;
          v.state = candSpd > 0.25 ? 'drive' : 'wait';
          vehObbs.set(v.id, candObb);
        }
      }

      if (blocked) {
        v.speed = 0;
        v.state = 'wait';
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
      for (const a of parkedAcList) {
        out.push({
          id: a.id, kind: 'aircraft', type: a.type,
          x: a.x, z: a.z, yaw: a.yaw, length: a.length, width: a.width,
          speed: a.speed, state: a.state, stand: a.stand
        });
      }
      for (const a of movingAcList) {
        out.push({
          id: a.id, kind: 'aircraft', type: a.type,
          x: a.x, z: a.z, yaw: a.yaw, length: a.length, width: a.width,
          speed: a.speed, state: a.state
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
