#!/usr/bin/env node
/**
 * T05 + T08 H3/M4 ERA / ESA / Standby GSE & World Dollies Checker
 *   1. Imports pure layout geometry directly from src/three3d/spotLayout.js (NO regex parsing of AirportScene3D.js).
 *   2. Uses real mesh bounding boxes (THREE.Box3 extents measured from gseLibrary3D.js) for all 10 Spot 7 GSE.
 *   3. Checks EVERY aircraft type in AIRCRAFT_3D_SPECS (10 types) x all 4 corners of every vehicle's Box3:
 *      (a) Outside real wing-hugging ERA polygon (isInsideEra).
 *      (b) Outside taxi-in wing-sweep corridor: |x - X0| < halfSpan + 3.0 && z < parkedWingLeadZ.
 *      (c) Strictly inside one of the painted forward ESA boxes (computeSpotEsaBoxes).
 *      (d) Clear of GSE Spine Road (z = 43.5): maxZ <= 42.5 (>= 1.0 m clearance).
 *      (e) Zero pairwise Box3 overlap AND >= 1.0 m separation between every pair of standby vehicles.
 *   4. Checks static worldDollies against ERA polygons.
 *
 * Usage: node scripts/check_era_standby.mjs
 * Exit code 0 = PASS (0 violations), 1 = FAIL.
 */
import { A3D_SPOTS, NGO_STAND7_X } from '../src/data/airports.js';
import {
  isInsideEra,
  isPointInPoly,
  computeSpotEsaBoxes,
  computeSpot7StandbyPositions,
  getAllPaintedStandPolygons,
  INITIAL_WORLD_DOLLIES
} from '../src/three3d/spotLayout.js';

const log = (...a) => (typeof console !== 'undefined' ? console.log(...a) : print(a.join(' ')));
const exitFail = (msg) => {
  if (msg) log(msg);
  if (typeof process !== 'undefined' && process.exit) process.exit(1);
  throw new Error(msg || 'check_era_standby FAILED');
};

async function readText(relPath) {
  if (typeof process !== 'undefined' && process.versions && process.versions.node) {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = path.dirname(fileURLToPath(import.meta.url));
    return fs.readFileSync(path.resolve(dir, relPath), 'utf8');
  }
  if (typeof readFile === 'function') {
    return readFile(relPath.replace(/^\.\.\//, ''));
  }
  throw new Error('No file reader available');
}

// Exact local Box3 extents at yaw = 0 measured via THREE.Box3().setFromObject() on gseLibrary3D.js meshes
const GSE_LOCAL_BOX_YAW0 = {
  gpu:         { minX: -1.03, maxX: 1.03, minZ: -1.69, maxZ: 3.80 },
  catering:    { minX: -1.55, maxX: 1.55, minZ: -4.14, maxZ: 3.74 },
  loader:      { minX: -1.68, maxX: 1.68, minZ: -4.34, maxZ: 4.34 },
  dollyTrain:  { minX: -1.62, maxX: 1.62, minZ: -5.24, maxZ: 10.06 },
  belt:        { minX: -1.18, maxX: 1.18, minZ: -3.29, maxZ: 4.78 },
  beltTractor: { minX: -1.62, maxX: 1.62, minZ: -5.24, maxZ: 10.06 },
  hydrant:     { minX: -2.33, maxX: 1.54, minZ: -3.29, maxZ: 3.29 },
  lav:         { minX: -1.43, maxX: 1.43, minZ: -2.99, maxZ: 3.20 },
  water:       { minX: -1.43, maxX: 1.43, minZ: -2.99, maxZ: 3.20 },
  tug:         { minX: -1.74, maxX: 1.74, minZ: -3.04, maxZ: 7.22 }
};

function worldBox(name, cx, cz, yaw) {
  const b = GSE_LOCAL_BOX_YAW0[name];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const corners = [
    [b.minX, b.minZ], [b.maxX, b.minZ], [b.maxX, b.maxZ], [b.minX, b.maxZ]
  ].map(([lx, lz]) => [cx + lx * c + lz * s, cz - lx * s + lz * c]);
  const xs = corners.map(p => p[0]);
  const zs = corners.map(p => p[1]);
  return {
    name, cx, cz, yaw,
    minX: Math.min(...xs), maxX: Math.max(...xs),
    minZ: Math.min(...zs), maxZ: Math.max(...zs),
    corners
  };
}

function boxGap(a, b) {
  const gx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const gz = Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ);
  if (gx === 0 && gz === 0) {
    const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
    const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
    return { overlap: true, ox, oz, gap: -Math.min(ox, oz) };
  }
  return { overlap: false, gap: Math.hypot(gx, gz) };
}

// Load AIRCRAFT_3D_SPECS (pure data block) from src/three3d/aircraft_3d_models.js
const acSrc = await readText('../src/three3d/aircraft_3d_models.js');
const acStart = acSrc.indexOf('function buildAttachPoints');
const acEnd = acSrc.indexOf('export function resolveAircraft3DType');
const acBlock = acSrc.slice(acStart, acEnd).replace(/export const /g, 'const ');
const AIRCRAFT_3D_SPECS = new Function(`${acBlock}\nreturn AIRCRAFT_3D_SPECS;`)();

const spot7 = A3D_SPOTS.find(s => s.ngoNo === '7');
const esaBoxes = computeSpotEsaBoxes(spot7);
const refNG = AIRCRAFT_3D_SPECS.A320.attachPoints.noseGear.z;
const X0 = NGO_STAND7_X;
const GSE_ROAD_MAX_Z = 42.5; // >= 1.0 m north of GSE Spine Road at z = 43.5
const standby = computeSpot7StandbyPositions(X0);
const boxes = Object.entries(standby).map(([name, pos]) => worldBox(name, pos.x, pos.z, pos.yaw));

let violations = 0;
log(`Checking ${Object.keys(AIRCRAFT_3D_SPECS).length} aircraft types (Box3 + pairwise >= 1.0m + ESA + road z <= ${GSE_ROAD_MAX_Z}) via spotLayout.js:`);
log(`Painted Spot 7 ESA boxes (${esaBoxes.length}):`, esaBoxes.map(b => `[${b.minX.toFixed(1)},${b.maxX.toFixed(1)}]x[${b.minZ.toFixed(1)},${b.maxZ.toFixed(1)}]`).join(', '));

let minPairGap = Infinity;
const pairBad = [];
for (let i = 0; i < boxes.length; i++) {
  for (let j = i + 1; j < boxes.length; j++) {
    const g = boxGap(boxes[i], boxes[j]);
    if (g.gap < minPairGap) minPairGap = g.gap;
    if (g.overlap || g.gap < 1.0) pairBad.push({ a: boxes[i].name, b: boxes[j].name, ...g });
  }
}
if (pairBad.length) {
  log('  Pairwise Box3 overlaps / < 1.0m gaps:');
  pairBad.forEach(p => log(`    - ${p.a} vs ${p.b}: ${p.overlap ? `OVERLAP ${p.ox.toFixed(2)}x${p.oz.toFixed(2)}m` : `gap ${p.gap.toFixed(2)}m < 1.0m`}`));
}

const roadBad = boxes.filter(b => b.maxZ > GSE_ROAD_MAX_Z + 0.05);
if (roadBad.length) {
  log('  GSE Spine Road clearance violations (maxZ > 42.5):', roadBad.map(b => `${b.name}(${b.maxZ.toFixed(2)})`).join(', '));
}

for (const [acId, spec] of Object.entries(AIRCRAFT_3D_SPECS)) {
  const s = Math.min(1, (28.75 - 6.0 - X0) / (spec.wingspanM * 0.5));
  const acRefOff = refNG - spec.attachPoints.noseGear.z * s;
  const Z0 = 10 + acRefOff;
  const halfSpan = spec.wingspanM * 0.5 * s;
  const wingLeadZ = Z0 + spec.lengthM * 0.16 * s;

  const eraBad = boxes.filter(b => b.corners.some(([px, pz]) => isInsideEra(px, pz, spot7)));
  const sweepBad = boxes.filter(b => b.corners.some(([px, pz]) => Math.abs(px - X0) < (halfSpan + 3.0) && pz < wingLeadZ));
  const esaBad = boxes.filter(b => !esaBoxes.some(e => b.minX >= e.minX - 0.05 && b.maxX <= e.maxX + 0.05 && b.minZ >= e.minZ - 0.05 && b.maxZ <= e.maxZ + 0.05));

  const acViol = eraBad.length + sweepBad.length + esaBad.length + pairBad.length + roadBad.length;
  violations += acViol;
  log(`  [${acViol === 0 ? 'OK  ' : 'FAIL'}] ${acId.padEnd(5)} | ERA:${eraBad.length} Sweep:${sweepBad.length} OutOfESA:${esaBad.length} Road:${roadBad.length} Overlap/Tight:${pairBad.length}`);
}

const maxGseZ = Math.max(...boxes.map(b => b.maxZ));
log(`Spot 7 summary: minPairGap=${minPairGap.toFixed(2)}m (>= 1.0m), maxZ=${maxGseZ.toFixed(2)}m (<= ${GSE_ROAD_MAX_Z}m), paintedStands=${getAllPaintedStandPolygons(A3D_SPOTS).length}`);

// T08 M4: Check ALL static worldDollies (center + 4 corners) against ALL painted NGO stand ERAs
const allStands = getAllPaintedStandPolygons(A3D_SPOTS);
for (const wd of INITIAL_WORLD_DOLLIES) {
  const halfLen = wd.type === 'semi' ? 5.5 : 3.5;
  const halfW = 1.6;
  const c = Math.cos(wd.heading || 0), s = Math.sin(wd.heading || 0);
  const pts = [
    [wd.x, wd.z],
    [wd.x + halfW * c + halfLen * s, wd.z - halfW * s + halfLen * c],
    [wd.x - halfW * c + halfLen * s, wd.z + halfW * s + halfLen * c],
    [wd.x + halfW * c - halfLen * s, wd.z - halfW * s - halfLen * c],
    [wd.x - halfW * c - halfLen * s, wd.z + halfW * s - halfLen * c]
  ];
  for (const st of allStands) {
    if (pts.some(([px, pz]) => isPointInPoly(px, pz, st.poly))) {
      log(`  [FAIL] worldDolly ${wd.id} (${wd.x},${wd.z}) overlaps ERA of ${st.id}`);
      violations++;
    }
  }
}
log(`Checked ${INITIAL_WORLD_DOLLIES.length} static worldDollies against ${allStands.length} painted stand ERAs.`);

log(`Total violations: ${violations}`);
if (violations > 0) exitFail();
if (typeof process !== 'undefined' && process.exit) process.exit(0);
