#!/usr/bin/env node
/**
 * T05 Part A + Round 2 (R1) verification script:
 *   1. Parses REAL Spot 7 standby coordinates directly from src/three3d/AirportScene3D.js
 *      (never hardcoded — catches regressions automatically).
 *   2. Checks EVERY aircraft type in AIRCRAFT_3D_SPECS (10 types) against:
 *      (a) Real wing-hugging ERA polygon (isInsideEra) at phase 0-1 and phase 8 end.
 *      (b) Taxi-in wing-sweep corridor: |x - X0| < halfSpan + 3.0 && z < parkedWingLeadZ.
 *   3. Checks painted forward ESA boxes & static worldDollies against all A3D_SPOTS ERAs.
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

// 1. Load pure ERA functions from src/three3d/TurnaroundScene3D.js (no Three.js import needed)
const tsSrc = fs.readFileSync(path.join(root, 'src/three3d/TurnaroundScene3D.js'), 'utf8');
const fnStart = tsSrc.indexOf('export function computeWingHuggingEraPolyline');
const fnEnd = tsSrc.indexOf('function populateTextbookSpotMarkings');
if (fnStart < 0 || fnEnd < 0) throw new Error('Could not locate ERA functions in TurnaroundScene3D.js');
const eraBlock = tsSrc.slice(fnStart, fnEnd).replace(/export function /g, 'function ');
const { isInsideEra } = new Function(`${eraBlock}\nreturn { isInsideEra };`)();

// 2. Load AIRCRAFT_3D_SPECS from src/three3d/aircraft_3d_models.js (pure data block before Three.js builders)
const acSrc = fs.readFileSync(path.join(root, 'src/three3d/aircraft_3d_models.js'), 'utf8');
const acStart = acSrc.indexOf('function buildAttachPoints');
const acEnd = acSrc.indexOf('export function resolveAircraft3DType');
if (acStart < 0 || acEnd < 0) throw new Error('Could not locate AIRCRAFT_3D_SPECS in aircraft_3d_models.js');
const acBlock = acSrc.slice(acStart, acEnd).replace(/export const /g, 'const ');
const AIRCRAFT_3D_SPECS = new Function(`${acBlock}\nreturn AIRCRAFT_3D_SPECS;`)();

// 3. Load A3D_SPOTS & NGO_STAND7_X from src/data/airports.js
const { A3D_SPOTS, NGO_STAND7_X } = await import(path.join(root, 'src/data/airports.js'));
const spot7 = A3D_SPOTS.find(s => s.ngoNo === '7');
if (!spot7) throw new Error('Spot 7 not found in A3D_SPOTS');

// 4. Parse REAL _computeSpot7Layout() & deiceTruck from AirportScene3D.js
const asSrc = fs.readFileSync(scenePath, 'utf8');
const layoutStart = asSrc.indexOf('_computeSpot7Layout(spec, s) {');
const layoutEnd = asSrc.indexOf('this.spot7Layout = L;', layoutStart);
if (layoutStart < 0 || layoutEnd < 0) throw new Error('Could not locate _computeSpot7Layout in ' + scenePath);
const layoutBody = asSrc
  .slice(layoutStart + '_computeSpot7Layout(spec, s) {'.length, layoutEnd)
  .replace(/this\.acRefOff/g, 'acRefOff');
const evalSpot7Layout = new Function('spec', 's', 'acRefOff', 'NGO_STAND7_X', `${layoutBody}\nreturn L;`);

const deiceMatch = asSrc.match(/this\.deiceTruck\.position\.set\(\s*([^,]+),\s*[^,]+,\s*([^)]+)\)/);
const deicePos = deiceMatch ? { name: 'deiceTruck', x: Number(deiceMatch[1]), z: Number(deiceMatch[2]) } : null;

const refNG = AIRCRAFT_3D_SPECS.A320.attachPoints.noseGear.z;
const X0 = NGO_STAND7_X;
let violations = 0;

console.log(`Checking ${Object.keys(AIRCRAFT_3D_SPECS).length} aircraft types in AIRCRAFT_3D_SPECS against ${path.basename(scenePath)}:`);

for (const [acId, spec] of Object.entries(AIRCRAFT_3D_SPECS)) {
  const s = Math.min(1, (28.75 - 6.0 - X0) / (spec.wingspanM * 0.5));
  const acRefOff = refNG - spec.attachPoints.noseGear.z * s;
  const Z0 = 10 + acRefOff;
  const halfSpan = spec.wingspanM * 0.5 * s;
  // Conservative parked wing leading-edge Z (root leading edge ≈ +16% of fuselage length from Z0)
  const wingLeadZ = Z0 + spec.lengthM * 0.16 * s;

  const L = evalSpot7Layout(spec, s, acRefOff, X0);
  const vehs = [
    { name: 'gpu', ...L.gpuStandby },
    { name: 'catering', ...L.catStandby },
    { name: 'loader', ...L.loaderStandby },
    { name: 'dollyTrain', ...(L.dollyStandby || { x: L.dolly.x - 6, z: L.dolly.z + 3 }) },
    { name: 'belt', ...L.beltStandby },
    { name: 'beltTractor', ...(L.beltTractorStandby || { x: L.beltTractor.x - 6, z: L.beltTractor.z - 3 }) },
    { name: 'hydrant', ...L.fuelStandby },
    { name: 'lav', ...L.lavStandby },
    { name: 'water', ...L.waterStandby },
    { name: 'tug', ...L.tugStandby },
  ];
  if (deicePos) vehs.push(deicePos);

  const eraBad = vehs.filter(v => isInsideEra(v.x, v.z, spot7));
  const sweepBad = vehs.filter(v => Math.abs(v.x - X0) < (halfSpan + 3.0) && v.z < wingLeadZ);
  violations += eraBad.length + sweepBad.length;
  const ok = eraBad.length === 0 && sweepBad.length === 0;
  console.log(
    `  [${ok ? 'OK  ' : 'FAIL'}] ${acId.padEnd(5)} (hs=${halfSpan.toFixed(1)}m, wingLeadZ=${wingLeadZ.toFixed(1)}) | ` +
    `ERA: ${eraBad.length}${eraBad.length ? ' [' + eraBad.map(v => v.name).join(',') + ']' : ''} | ` +
    `WingSweep: ${sweepBad.length}${sweepBad.length ? ' [' + sweepBad.map(v => v.name).join(',') + ']' : ''}`
  );
}

// 5. Check painted forward ESA boxes against ERA for all spots
console.log('\nChecking painted forward ESA boxes against ERA:');
for (const sp of A3D_SPOTS) {
  const halfSpan = sp.wingHalf || 18;
  const halfL = sp.eraHalfL || (halfSpan > 20 ? 23.0 : 18.5);
  const ecz = sp.eraCz ?? sp.cz;
  const fuseR = halfSpan > 20 ? 2.6 : 1.9;
  const bodyW = fuseR + 6.8;
  const wingW = halfSpan + 3.8;
  const boxes = [
    { name: 'ESA_fwd_-X', x1: sp.cx - (wingW - 0.5), z1: ecz + halfL * 0.60, x2: sp.cx - (bodyW + 1.8), z2: ecz + halfL + 6.5 },
    { name: 'ESA_fwd_+X', x1: sp.cx + (bodyW + 3.0), z1: ecz + halfL - 1.5, x2: sp.cx + (wingW - 0.5), z2: ecz + halfL + 6.5 },
  ];
  for (const b of boxes) {
    const pts = [
      [b.x1, b.z1], [b.x2, b.z1], [b.x2, b.z2], [b.x1, b.z2],
      [(b.x1 + b.x2) / 2, b.z1], [(b.x1 + b.x2) / 2, b.z2],
      [b.x1, (b.z1 + b.z2) / 2], [b.x2, (b.z1 + b.z2) / 2],
    ];
    const hit = pts.some(([px, pz]) => isInsideEra(px, pz, sp));
    if (hit) violations++;
    console.log(`  [${hit ? 'FAIL' : 'OK  '}] Spot ${sp.ngoNo} ${b.name}`);
  }
}

// 6. Check static worldDollies against all A3D_SPOTS ERAs
const worldDollies = [
  { id: 'D_BULK', x: -108, z: 12 },
  { id: 'D_AKE', x: -120, z: 22 },
  { id: 'D_AKH', x: -132, z: 32 },
  { id: 'D_PMC', x: 175, z: 24 },
  { id: 'D_SEMI', x: 196, z: 14 },
];
for (const wd of worldDollies) {
  const inSpot = A3D_SPOTS.find(sp => isInsideEra(wd.x, wd.z, sp));
  if (inSpot) {
    violations++;
    console.log(`  [FAIL] worldDolly ${wd.id} inside Spot ${inSpot.ngoNo}`);
  }
}

console.log(`\nTotal violations: ${violations}`);
process.exit(violations === 0 ? 0 : 1);
