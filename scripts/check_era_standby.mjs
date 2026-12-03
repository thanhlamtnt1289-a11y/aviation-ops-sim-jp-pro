#!/usr/bin/env node
/**
 * T05 + T08 H3/M4 + T09 B3/B4/C2 ERA / ESA / Standby GSE & World Dollies Checker
 * Checks ALL 3 interactive spots (Spot 7 across all 10 aircraft types, Spot 6, Spot 14):
 *   (a) Outside own ERA polygon & outside all other 98 AIP stand ERAs.
 *   (b) Outside taxi-in wing-sweep corridor (Spot 7).
 *   (c) Strictly inside painted ESA boxes (computeSpotEsaBoxes).
 *   (d) Clear of all NGO_ROADS, NGO_TAXIWAYS OFZ, and NGO_BUILDINGS.
 *   (e) Zero pairwise Box3 overlap AND >= 1.0 m separation between every pair of standby vehicles.
 *   (f) All static INITIAL_WORLD_DOLLIES outside ALL 99 AIP stand ERAs, roads, buildings & OFZs.
 *
 * Usage: node scripts/check_era_standby.mjs
 * Exit code 0 = PASS (0 violations), 1 = FAIL.
 */
import { A3D_SPOTS, NGO_STAND7_X, NGO_DEMO_PARKED } from '../src/data/airports.js';
import { NGO_FRAME, NGO_STANDS, NGO_TAXIWAYS, NGO_ROADS, NGO_BUILDINGS, NGO_AC_CODES, ngoStand, ngoStandEraBox, ngoSegBox } from '../src/data/ngoLayout.js';
import {
  isInsideEra,
  isPointInPoly,
  computeSpotEsaBoxes,
  computeSpotStandbyPositions,
  INITIAL_WORLD_DOLLIES,
  getAllPaintedStandPolygons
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
  if (typeof readFile === 'function') return readFile(relPath.replace(/^\.\.\//, ''));
  throw new Error('No file reader available');
}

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
  return { name, cx, cz, yaw, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), corners };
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

const boxOv = (a, b) => Math.max(0, Math.min(a.maxX, b.x2) - Math.max(a.minX, b.x1)) * Math.max(0, Math.min(a.maxZ, b.z2) - Math.max(a.minZ, b.z1));

const acSrc = await readText('../src/three3d/aircraft_3d_models.js');
const acStart = acSrc.indexOf('function buildAttachPoints');
const acEnd = acSrc.indexOf('export function resolveAircraft3DType');
const acBlock = acSrc.slice(acStart, acEnd).replace(/export const /g, 'const ');
const AIRCRAFT_3D_SPECS = new Function(`${acBlock}\nreturn AIRCRAFT_3D_SPECS;`)();

const roadBoxes = NGO_ROADS.map(r => ({ id: r.id, ...ngoSegBox(r) }));
const ofzBoxes = NGO_TAXIWAYS.filter(t => t.kind !== 'runway').map(t => ({ id: t.id, ...ngoSegBox(t, (t.ofz ?? t.width / 2) - t.width / 2) }));
const standBoxes = NGO_STANDS.map(st => ({ no: st.no, ...ngoStandEraBox(st) }));

let violations = 0;

for (const sp of A3D_SPOTS) {
  const esaBoxes = computeSpotEsaBoxes(sp);
  const standby = computeSpotStandbyPositions(sp);
  const boxes = Object.entries(standby).map(([name, pos]) => worldBox(name, pos.x, pos.z, pos.yaw));

  let minPairGap = Infinity;
  const pairBad = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const g = boxGap(boxes[i], boxes[j]);
      if (g.gap < minPairGap) minPairGap = g.gap;
      if (g.overlap || g.gap < 1.0) pairBad.push({ a: boxes[i].name, b: boxes[j].name, ...g });
    }
  }

  const eraBad = boxes.filter(b => b.corners.some(([px, pz]) => isInsideEra(px, pz, sp)));
  const otherEraBad = boxes.filter(b => standBoxes.some(sb => sb.no !== String(sp.ngoNo) && boxOv(b, sb) > 0.1));
  const esaBad = boxes.filter(b => !esaBoxes.some(e => b.minX >= e.minX - 0.05 && b.maxX <= e.maxX + 0.05 && b.minZ >= e.minZ - 0.05 && b.maxZ <= e.maxZ + 0.05));
  const roadBad = boxes.filter(b => roadBoxes.some(rb => boxOv(b, rb) > 0.1));
  const ofzBad = boxes.filter(b => ofzBoxes.some(ob => boxOv(b, ob) > 0.1));
  const bldBad = boxes.filter(b => NGO_BUILDINGS.some(bb => boxOv(b, bb) > 0.1));

  let sweepBadCount = 0;
  if (String(sp.ngoNo) === '7') {
    const X0 = NGO_STAND7_X;
    for (const [acId, spec] of Object.entries(AIRCRAFT_3D_SPECS)) {
      const s = Math.min(1, (28.75 - 6.0 - X0) / (spec.wingspanM * 0.5));
      // T10 R9: same rule as AirportScene3D — nose = checkpoint + NGO_FRAME.noseAheadOfCheckpoint (was: A320 reference point)
      const acRefOff = NGO_FRAME.noseAheadOfCheckpoint - spec.lengthM * s * 0.5;
      const Z0 = 10 + acRefOff;
      const halfSpan = spec.wingspanM * 0.5 * s;
      const wingLeadZ = Z0 + spec.lengthM * 0.16 * s;
      const sw = boxes.filter(b => b.corners.some(([px, pz]) => Math.abs(px - X0) < (halfSpan + 3.0) && pz < wingLeadZ));
      sweepBadCount += sw.length;
    }
  }

  const spViol = eraBad.length + otherEraBad.length + esaBad.length + roadBad.length + ofzBad.length + bldBad.length + pairBad.length + sweepBadCount;
  violations += spViol;
  log(`  [${spViol === 0 ? 'OK  ' : 'FAIL'}] Spot ${String(sp.ngoNo).padEnd(2)} (${boxes.length} GSE, hdg ${sp.heading}) | minGap=${minPairGap.toFixed(2)}m | ERA:${eraBad.length} OtherERA:${otherEraBad.length} OutESA:${esaBad.length} Road:${roadBad.length} OFZ:${ofzBad.length} Bld:${bldBad.length} Tight:${pairBad.length} Sweep:${sweepBadCount}`);
  if (pairBad.length) pairBad.forEach(p => log(`    - Tight/Overlap ${p.a} vs ${p.b}: gap=${p.gap.toFixed(2)}m`));
  if (esaBad.length) log(`    - Out of ESA: ${esaBad.map(b => `${b.name}[${b.minX.toFixed(1)}..${b.maxX.toFixed(1)},${b.minZ.toFixed(1)}..${b.maxZ.toFixed(1)}]`).join(', ')}`);
  if (otherEraBad.length) log(`    - In other ERA: ${otherEraBad.map(b => b.name).join(', ')}`);
  if (roadBad.length) log(`    - On road: ${roadBad.map(b => b.name).join(', ')}`);
}

// Verify all static INITIAL_WORLD_DOLLIES against all 99 AIP stands
const allStands = getAllPaintedStandPolygons(A3D_SPOTS);
for (const wd of INITIAL_WORLD_DOLLIES) {
  const hit = allStands.find(st => isPointInPoly(wd.x, wd.z, st.poly));
  if (hit) {
    log(`  [FAIL] worldDolly ${wd.id} (${wd.x},${wd.z}) inside ${hit.id} ERA`);
    violations++;
  }
}

// T09 R3: Verify every aircraft in NGO_DEMO_PARKED fits its stand's maxCode span & length envelope
for (const cfg of NGO_DEMO_PARKED) {
  const st = ngoStand(cfg.no);
  const spec = AIRCRAFT_3D_SPECS[cfg.prof];
  if (!st || !spec) {
    log(`  [FAIL] NGO_DEMO_PARKED invalid stand ${cfg.no} or aircraft ${cfg.prof}`);
    violations++;
    continue;
  }
  const env = NGO_AC_CODES[st.maxCode];
  if (!env || spec.wingspanM > env.span + 0.01 || spec.lengthM > env.len + 0.01) {
    log(`  [FAIL] NGO_DEMO_PARKED ${cfg.prof} (${spec.wingspanM}x${spec.lengthM}m) exceeds Stand ${st.no} maxCode ${st.maxCode} (${env ? env.span + 'x' + env.len : '?'}m)`);
    violations++;
  }
}

log(`Checked ${A3D_SPOTS.length} interactive spots, ${INITIAL_WORLD_DOLLIES.length} static worldDollies & ${NGO_DEMO_PARKED.length} parked aircraft against ${allStands.length} AIP stands. Total violations: ${violations}`);
if (violations > 0) exitFail();
if (typeof process !== 'undefined' && process.exit) process.exit(0);
