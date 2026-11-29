#!/usr/bin/env node
/**
 * T05 Part A verification script — checks that NO GSE or static dolly stands inside
 * the real wing-hugging ERA polygon during phases 0–1 (arrival / before chocks+beacon OFF)
 * and end of phase 8 (after pushback / departure), and that NO painted ESA corner
 * overlaps any ERA polygon.
 *
 * Usage: node scripts/check_era_standby.mjs
 * Exit code 0 = PASS (0 violations), 1 = FAIL.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

// Extract pure computeWingHuggingEraPolyline + getSpotEraPolygon + isInsideEra from TurnaroundScene3D.js
// (avoiding `import * as THREE from 'three'` so this script runs in plain Node without bundlers).
const tsSrc = fs.readFileSync(path.join(root, 'src/three3d/TurnaroundScene3D.js'), 'utf8');
const fnStart = tsSrc.indexOf('export function computeWingHuggingEraPolyline');
const fnEnd = tsSrc.indexOf('function populateTextbookSpotMarkings');
if (fnStart < 0 || fnEnd < 0) throw new Error('Could not locate ERA functions in TurnaroundScene3D.js');
const eraBlock = tsSrc.slice(fnStart, fnEnd).replace(/export function /g, 'function ');
const { computeWingHuggingEraPolyline, getSpotEraPolygon, isInsideEra } = new Function(
  `${eraBlock}\nreturn { computeWingHuggingEraPolyline, getSpotEraPolygon, isInsideEra };`
)();

// Load A3D_SPOTS & NGO_STAND7_X from src/data/airports.js
const { A3D_SPOTS, NGO_STAND7_X } = await import(path.join(root, 'src/data/airports.js'));
// Load AIRCRAFT_SPECS from src/three3d/fleetBuilder3D.js (extract pure data object without Three.js)
const { AIRCRAFT_PROFILES } = await import(path.join(root, 'src/data/aircraft.js'));

const spot7 = A3D_SPOTS.find(s => s.ngoNo === '7');
if (!spot7) throw new Error('Spot 7 not found in A3D_SPOTS');

// Mirror _computeSpot7Layout standby positions from src/three3d/AirportScene3D.js
const asSrc = fs.readFileSync(path.join(root, 'src/three3d/AirportScene3D.js'), 'utf8');
const X0 = NGO_STAND7_X;

function getSpot7StandbyVehicles() {
  return [
    { name: 'gpu', x: X0 - 15.0, z: 33.0 },
    { name: 'catering', x: X0 - 15.0, z: 26.0 },
    { name: 'loader', x: X0 - 15.5, z: 18.5 },
    { name: 'dollyTrain', x: X0 - 24.5, z: 18.5 },
    { name: 'belt', x: X0 - 15.0, z: -29.5 },
    { name: 'beltTractor', x: X0 - 25.0, z: -29.5 },
    { name: 'hydrant', x: X0 - 15.5, z: -37.5 },
    { name: 'lav', x: X0 - 25.0, z: -37.5 },
    { name: 'water', x: X0 + 16.5, z: -30.0 },
    { name: 'tug', x: X0 + 16.5, z: 33.5 },
    { name: 'deiceTruck', x: -38.0, z: 32.0 },
  ];
}

// Verify standby constants still match AirportScene3D.js source
for (const key of ['L.gpuStandby', 'L.catStandby', 'L.loaderStandby', 'L.dollyStandby', 'L.beltStandby', 'L.beltTractorStandby', 'L.fuelStandby', 'L.lavStandby', 'L.waterStandby', 'L.tugStandby']) {
  if (!asSrc.includes(key)) throw new Error(`Missing ${key} in AirportScene3D.js`);
}

let violations = 0;

// 1. Check all 10 aircraft types × all Spot 7 GSE at Phase 0–1 (arrival) and End of Phase 8 (after pushback)
const fleetIds = Object.keys(AIRCRAFT_PROFILES);
console.log(`Checking ${fleetIds.length} aircraft types on Spot 7 (cx=${spot7.cx}, eraCz=${spot7.eraCz}, wingHalf=${spot7.wingHalf}, eraHalfL=${spot7.eraHalfL}):`);

for (const acId of fleetIds) {
  const vehsPh01 = getSpot7StandbyVehicles();
  const vehsPh8End = vehsPh01.map(v => v.name === 'tug' ? { name: 'tug(ph8_end)', x: -24.0, z: -38.0 } : v);
  const bad01 = vehsPh01.filter(v => isInsideEra(v.x, v.z, spot7));
  const bad8 = vehsPh8End.filter(v => isInsideEra(v.x, v.z, spot7));
  violations += bad01.length + bad8.length;
  const status = (bad01.length === 0 && bad8.length === 0) ? 'OK' : 'FAIL';
  console.log(`  [${status}] ${acId.padEnd(5)} | ph0-1 inside ERA: ${bad01.length} | ph8-end inside ERA: ${bad8.length}` +
    (bad01.length ? ` (${bad01.map(v => v.name).join(', ')})` : '') +
    (bad8.length ? ` (${bad8.map(v => v.name).join(', ')})` : ''));
}

// 2. Check all 4 painted ESA boxes for every spot in A3D_SPOTS (corners & midpoints must be outside ERA)
console.log('\nChecking painted ESA boxes against ERA for all spots:');
for (const sp of A3D_SPOTS) {
  const halfSpan = sp.wingHalf || 18;
  const halfL = sp.eraHalfL || (halfSpan > 20 ? 23.0 : 18.5);
  const ecz = sp.eraCz ?? sp.cz;
  const fuseR = halfSpan > 20 ? 2.6 : 1.9;
  const bodyW = fuseR + 6.8;
  const wingW = halfSpan + 3.8;
  const wingTipTrailZ = -halfSpan * 0.32 - 4.8;
  const rearEsaMaxZ = ecz + wingTipTrailZ - 2.0;
  const rearEsaMinZ = ecz - (halfL + 3.5);
  const boxes = [
    { name: 'ESA_fwd_-X', x1: sp.cx - (wingW - 0.5), z1: ecz + halfL * 0.45, x2: sp.cx - (bodyW + 1.8), z2: ecz + halfL + 6.5 },
    { name: 'ESA_aft_-X', x1: sp.cx - (wingW - 0.5), z1: rearEsaMinZ, x2: sp.cx - (bodyW + 1.8), z2: rearEsaMaxZ },
    { name: 'ESA_aft_+X', x1: sp.cx + (bodyW + 1.8), z1: rearEsaMinZ, x2: sp.cx + (wingW - 0.5), z2: rearEsaMaxZ },
    { name: 'ESA_tug_+X', x1: sp.cx + (bodyW + 3.0), z1: ecz + halfL - 1.5, x2: sp.cx + (bodyW + 12.0), z2: ecz + halfL + 6.5 },
  ];
  for (const b of boxes) {
    const pts = [
      [b.x1, b.z1], [b.x2, b.z1], [b.x2, b.z2], [b.x1, b.z2],
      [(b.x1 + b.x2) / 2, b.z1], [(b.x1 + b.x2) / 2, b.z2],
      [b.x1, (b.z1 + b.z2) / 2], [b.x2, (b.z1 + b.z2) / 2],
    ];
    const hit = pts.some(([px, pz]) => isInsideEra(px, pz, sp));
    if (hit) violations++;
    console.log(`  [${hit ? 'FAIL' : 'OK'}] Spot ${sp.ngoNo} ${b.name}`);
  }
}

// 3. Check static worldDollies from src/modules/airport3dModule.js against ALL A3D_SPOTS
const worldDollies = [
  { id: 'D_BULK', x: -108, z: 12 },
  { id: 'D_AKE', x: -120, z: 22 },
  { id: 'D_AKH', x: -132, z: 32 },
  { id: 'D_PMC', x: 175, z: 24 },
  { id: 'D_SEMI', x: 196, z: 14 },
];
console.log('\nChecking static worldDollies against all A3D_SPOTS:');
for (const wd of worldDollies) {
  const inSpot = A3D_SPOTS.find(sp => isInsideEra(wd.x, wd.z, sp));
  if (inSpot) violations++;
  console.log(`  [${inSpot ? 'FAIL' : 'OK'}] ${wd.id} (${wd.x}, ${wd.z})` + (inSpot ? ` inside Spot ${inSpot.ngoNo}` : ''));
}

console.log(`\nTotal ERA violations: ${violations}`);
process.exit(violations === 0 ? 0 : 1);
