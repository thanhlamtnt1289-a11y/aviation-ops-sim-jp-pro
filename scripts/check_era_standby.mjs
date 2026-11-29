#!/usr/bin/env node
/**
 * T05 Part A + Round 2 (R1) + Round 3 (R4) verification script:
 *   1. Parses REAL Spot 7 standby coordinates & yaws directly from src/three3d/AirportScene3D.js.
 *   2. Uses REAL mesh bounding boxes (THREE.Box3 extents measured from gseLibrary3D.js) for all 10 Spot 7 GSE.
 *   3. Checks EVERY aircraft type in AIRCRAFT_3D_SPECS (10 types) × all 4 corners of every vehicle's Box3:
 *      (a) Outside real wing-hugging ERA polygon (isInsideEra).
 *      (b) Outside taxi-in wing-sweep corridor: |x - X0| < halfSpan + 3.0 && z < parkedWingLeadZ.
 *      (c) Strictly inside one of the painted forward ESA boxes.
 *      (d) Zero pairwise Box3 overlap AND >= 1.0 m separation between every pair of standby vehicles.
 *
 * Usage: node scripts/check_era_standby.mjs [path/to/AirportScene3D.js]
 * Exit code 0 = PASS (0 violations), 1 = FAIL.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const scenePath = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'src/three3d/AirportScene3D.js');

// Exact local Box3 extents at yaw = 0 measured via THREE.Box3().setFromObject() on gseLibrary3D.js meshes:
// When rotated by rotation.y = yaw (Three.js right-handed Y-up: x' = x*cos(yaw) + z*sin(yaw), z' = -x*sin(yaw) + z*cos(yaw))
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
  tug:         { minX: -1.74, maxX: 1.74, minZ: -3.04, maxZ: 7.22 },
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

// 1. Load pure ERA functions from src/three3d/TurnaroundScene3D.js
const tsSrc = fs.readFileSync(path.join(root, 'src/three3d/TurnaroundScene3D.js'), 'utf8');
const fnStart = tsSrc.indexOf('export function computeWingHuggingEraPolyline');
const fnEnd = tsSrc.indexOf('function populateTextbookSpotMarkings');
const eraBlock = tsSrc.slice(fnStart, fnEnd).replace(/export function /g, 'function ');
const { isInsideEra } = new Function(`${eraBlock}\nreturn { isInsideEra };`)();

// 2. Load AIRCRAFT_3D_SPECS from src/three3d/aircraft_3d_models.js
const acSrc = fs.readFileSync(path.join(root, 'src/three3d/aircraft_3d_models.js'), 'utf8');
const acStart = acSrc.indexOf('function buildAttachPoints');
const acEnd = acSrc.indexOf('export function resolveAircraft3DType');
const acBlock = acSrc.slice(acStart, acEnd).replace(/export const /g, 'const ');
const AIRCRAFT_3D_SPECS = new Function(`${acBlock}\nreturn AIRCRAFT_3D_SPECS;`)();

// 3. Load A3D_SPOTS & NGO_STAND7_X from src/data/airports.js
const { A3D_SPOTS, NGO_STAND7_X } = await import(path.join(root, 'src/data/airports.js'));
const spot7 = A3D_SPOTS.find(s => s.ngoNo === '7');

// 4. Parse REAL _computeSpot7Layout() & standby yaws & ESA boxes from AirportScene3D.js
const asSrc = fs.readFileSync(scenePath, 'utf8');
const layoutStart = asSrc.indexOf('_computeSpot7Layout(spec, s) {');
const layoutEnd = asSrc.indexOf('this.spot7Layout = L;', layoutStart);
const layoutBody = asSrc
  .slice(layoutStart + '_computeSpot7Layout(spec, s) {'.length, layoutEnd)
  .replace(/this\.acRefOff/g, 'acRefOff');
const evalSpot7Layout = new Function('spec', 's', 'acRefOff', 'NGO_STAND7_X', `${layoutBody}\nreturn L;`);

// Parse standby yaws from stage(this.spot7Xxx, ..., yaw)
function parseYaw(meshField, fallback) {
  const m = asSrc.match(new RegExp(`stage\\(this\\.${meshField},[^,]+,[^,]+,\\s*([^)]+)\\)`));
  if (!m) return fallback;
  return new Function('PI', `return ${m[1]};`)(Math.PI);
}
const yaws = {
  gpu: parseYaw('spot7Gpu', Math.PI * 0.5),
  catering: parseYaw('spot7Catering', Math.PI / 2),
  loader: Math.PI / 2,
  dollyTrain: parseYaw('spot7DollyTrain', 0),
  belt: parseYaw('spot7Belt', Math.PI / 2),
  beltTractor: parseYaw('spot7BeltTractor', 0),
  hydrant: parseYaw('spot7Hydrant', Math.PI / 2),
  lav: parseYaw('spot7Lav', Math.PI / 2),
  water: parseYaw('spot7Water', -Math.PI / 2),
  tug: parseYaw('spot7Tug', -Math.PI / 2),
};

// Parse Spot 7 painted ESA boxes from addDashedBox(...) calls in AirportScene3D.js
const sp7HalfSpan = spot7.wingHalf || 18;
const sp7HalfL = spot7.eraHalfL || 23.0;
const sp7Ecz = spot7.eraCz ?? spot7.cz;
const sp7FuseR = sp7HalfSpan > 20 ? 2.6 : 1.9;
const sp7BodyW = sp7FuseR + 6.8;
const sp7WingW = sp7HalfSpan + 3.8;
const esaBoxes = [];
const esaSection = asSrc.slice(asSrc.indexOf('const bodyW = fuseR + 6.8;'), asSrc.indexOf('const drawStandEra ='));
for (const m of esaSection.matchAll(/addDashedBox\(([^,]+),([^,]+),([^,]+),([^)]+)\)/g)) {
  const vals = [m[1], m[2], m[3], m[4]].map(expr =>
    new Function('sp', 'wingW', 'bodyW', 'ecz', 'halfL', 'halfSpan', `return ${expr};`)(
      spot7, sp7WingW, sp7BodyW, sp7Ecz, sp7HalfL, sp7HalfSpan
    )
  );
  esaBoxes.push({ minX: Math.min(vals[0], vals[2]), maxX: Math.max(vals[0], vals[2]), minZ: Math.min(vals[1], vals[3]), maxZ: Math.max(vals[1], vals[3]) });
}

const refNG = AIRCRAFT_3D_SPECS.A320.attachPoints.noseGear.z;
const X0 = NGO_STAND7_X;
let violations = 0;

console.log(`Checking ${Object.keys(AIRCRAFT_3D_SPECS).length} aircraft types (full Box3 + pairwise >= 1.0m + ESA containment) against ${path.basename(scenePath)}:`);
console.log(`Painted Spot 7 ESA boxes (${esaBoxes.length}):`, esaBoxes.map(b => `[${b.minX.toFixed(1)},${b.maxX.toFixed(1)}]x[${b.minZ.toFixed(1)},${b.maxZ.toFixed(1)}]`).join(', '));

let printedOverlapOnce = false;
for (const [acId, spec] of Object.entries(AIRCRAFT_3D_SPECS)) {
  const s = Math.min(1, (28.75 - 6.0 - X0) / (spec.wingspanM * 0.5));
  const acRefOff = refNG - spec.attachPoints.noseGear.z * s;
  const Z0 = 10 + acRefOff;
  const halfSpan = spec.wingspanM * 0.5 * s;
  const wingLeadZ = Z0 + spec.lengthM * 0.16 * s;

  const L = evalSpot7Layout(spec, s, acRefOff, X0);
  const boxes = [
    worldBox('gpu', L.gpuStandby.x, L.gpuStandby.z, yaws.gpu),
    worldBox('catering', L.catStandby.x, L.catStandby.z, yaws.catering),
    worldBox('loader', L.loaderStandby.x, L.loaderStandby.z, yaws.loader),
    worldBox('dollyTrain', (L.dollyStandby || { x: L.dolly.x - 6 }).x, (L.dollyStandby || { z: L.dolly.z + 3 }).z, yaws.dollyTrain),
    worldBox('belt', L.beltStandby.x, L.beltStandby.z, yaws.belt),
    worldBox('beltTractor', (L.beltTractorStandby || { x: L.beltTractor.x - 6 }).x, (L.beltTractorStandby || { z: L.beltTractor.z - 3 }).z, yaws.beltTractor),
    worldBox('hydrant', L.fuelStandby.x, L.fuelStandby.z, yaws.hydrant),
    worldBox('lav', L.lavStandby.x, L.lavStandby.z, yaws.lav),
    worldBox('water', L.waterStandby.x, L.waterStandby.z, yaws.water),
    worldBox('tug', L.tugStandby.x, L.tugStandby.z, yaws.tug),
  ];

  const eraBad = boxes.filter(b => b.corners.some(([px, pz]) => isInsideEra(px, pz, spot7)));
  const sweepBad = boxes.filter(b => b.corners.some(([px, pz]) => Math.abs(px - X0) < (halfSpan + 3.0) && pz < wingLeadZ));
  const esaBad = boxes.filter(b => !esaBoxes.some(e => b.minX >= e.minX - 0.05 && b.maxX <= e.maxX + 0.05 && b.minZ >= e.minZ - 0.05 && b.maxZ <= e.maxZ + 0.05));

  const pairBad = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const g = boxGap(boxes[i], boxes[j]);
      if (g.overlap || g.gap < 1.0) {
        pairBad.push({ a: boxes[i].name, b: boxes[j].name, ...g });
      }
    }
  }
  if (!printedOverlapOnce && pairBad.length) {
    printedOverlapOnce = true;
    console.log('  Pairwise Box3 overlaps / < 1.0m gaps:');
    pairBad.forEach(p => console.log(`    - ${p.a} vs ${p.b}: ${p.overlap ? `OVERLAP ${p.ox.toFixed(2)}x${p.oz.toFixed(2)}m` : `gap ${p.gap.toFixed(2)}m < 1.0m`}`));
  }

  const acViol = eraBad.length + sweepBad.length + esaBad.length + pairBad.length;
  violations += acViol;
  console.log(
    `  [${acViol === 0 ? 'OK  ' : 'FAIL'}] ${acId.padEnd(5)} | ERA:${eraBad.length} Sweep:${sweepBad.length} OutOfESA:${esaBad.length}${esaBad.length ? '[' + esaBad.map(x => x.name).join(',') + ']' : ''} Overlap/Tight:${pairBad.length}`
  );
}

// Also verify worldDollies against all A3D_SPOTS
const worldDollies = [
  { id: 'D_BULK', x: -108, z: 12 }, { id: 'D_AKE', x: -120, z: 22 },
  { id: 'D_AKH', x: -132, z: 32 }, { id: 'D_PMC', x: 175, z: 24 }, { id: 'D_SEMI', x: 196, z: 14 }
];
for (const wd of worldDollies) {
  if (A3D_SPOTS.some(sp => isInsideEra(wd.x, wd.z, sp))) violations++;
}

console.log(`\nTotal violations: ${violations}`);
process.exit(violations === 0 ? 0 : 1);
