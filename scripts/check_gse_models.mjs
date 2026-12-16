#!/usr/bin/env node
// T12 M2 — Verify upgraded GSE 3D models in src/three3d/gseLibrary3D.js (Node + jsc compatible)
// Checks every required kind from T12 Section 2.M:
//   • Bounding box (L × W × H) within ±10% of real-world spec
//   • Mesh count >= 6 (no single-box placeholders)
//   • Triangle count <= 3,000 per model (M1)
//   • semi height <= 3.8 m (PBB / pier tunnel clearance)
import * as THREE from '../vendor/three.module.min.js';

const log = (...a) => (typeof console !== 'undefined' ? console.log(...a) : print(a.join(' ')));
const exitFail = (msg) => {
  if (msg) log(msg);
  if (typeof process !== 'undefined' && process.exit) process.exit(1);
  throw new Error(msg || 'check_gse_models FAILED');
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

// Load gseLibrary3D.js with injected vendor THREE (zero node_modules dependency, works on Node & jsc)
const gseSrc = await readText('../src/three3d/gseLibrary3D.js');
const shapesSrc = (await readText('../src/three3d/uldShapes.js'))
  .replace(/import\s+\*\s+as\s+THREE\s+from\s+['"]three['"];?/, '')
  .replace(/export\s+const\s+/g, 'const ')
  .replace(/export\s+function\s+/g, 'function ');
const body = gseSrc
  .replace(/import\s+\*\s+as\s+THREE\s+from\s+['"]three['"];?/, '')
  .replace(/import\s+\{[^}]*\}\s+from\s+['"]\.\/crewBuilder3D\.js['"];?/, 'const createOpenCabTowingTractor3D = () => new THREE.Group(); const createBaggageCart3D = () => new THREE.Group();')
  .replace(/import\s+\{[^}]*\}\s+from\s+['"]\.\/uldShapes\.js['"];?/, () => shapesSrc)
  .replace(/export\s+const\s+/g, 'const ')
  .replace(/export\s+function\s+/g, 'function ');

const { buildGse } = new Function('THREE', `${body}\nreturn { buildGse };`)(THREE);

const SPECS = [
  { label: 'ramp_bus',        kind: 'ramp_bus',   extra: {},              L: 13.5, W: 3.0, H: 3.0 },
  { label: 'patrol_suv',      kind: 'patrol_suv', extra: {},              L: 4.7,  W: 1.8, H: 1.9 },
  { label: 'forklift',        kind: 'forklift',   extra: {},              L: 3.4,  W: 1.2, H: 2.3 },
  { label: 'cargo_truck',     kind: 'cargo_truck',extra: {},              L: 7.5,  W: 2.2, H: 3.2 },
  { label: 'gpu',             kind: 'gpu',        extra: {},              L: 3.2,  W: 1.7, H: 1.7 },
  { label: 'semi',            kind: 'semi',       extra: {},              L: 16.5, W: 2.5, H: 3.7, maxH: 3.8 },
  { label: 'uld_dolly (AKE)', kind: 'uld_dolly',  extra: { type: 'AKE' }, L: 3.2,  W: 1.7, H: 0.5 },
  { label: 'uld_dolly (PMC)', kind: 'uld_dolly',  extra: { type: 'PMC' }, L: 3.6,  W: 2.6, H: 0.5 }
];

let failures = 0;

for (const s of SPECS) {
  const g = buildGse(s.kind, 2.0, s.extra);
  g.updateMatrixWorld(true);

  let meshCount = 0;
  let triCount = 0;
  const box = new THREE.Box3();
  g.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    // Skip hidden-ancestor helper groups (e.g. GPU deployable cableGrp)
    let cur = o;
    while (cur) { if (cur.visible === false) return; cur = cur.parent; }
    meshCount++;
    const geo = o.geometry;
    if (geo) {
      if (geo.index) triCount += geo.index.count / 3;
      else if (geo.attributes && geo.attributes.position) triCount += geo.attributes.position.count / 3;
    }
    box.expandByObject(o);
  });

  const size = new THREE.Vector3();
  box.getSize(size);
  const W = size.x, H = size.y, L = size.z;
  const errs = [];
  const checkDim = (name, got, exp) => {
    const pct = Math.abs(got - exp) / exp;
    if (pct > 0.10) errs.push(`${name}=${got.toFixed(2)}m (want ${exp}±10%)`);
  };
  checkDim('L', L, s.L);
  checkDim('W', W, s.W);
  checkDim('H', H, s.H);
  if (s.maxH && box.max.y > s.maxH + 0.001) errs.push(`maxY=${box.max.y.toFixed(2)}m > ${s.maxH}m`);
  if (meshCount < 6) errs.push(`meshes=${meshCount} < 6`);
  if (triCount > 3000) errs.push(`tris=${Math.round(triCount)} > 3000`);

  const tag = errs.length ? 'FAIL' : 'OK  ';
  log(`  [${tag}] ${s.label.padEnd(16)} L=${L.toFixed(2)} W=${W.toFixed(2)} H=${H.toFixed(2)} (maxY=${box.max.y.toFixed(2)}) | meshes=${String(meshCount).padStart(2)} tris=${String(Math.round(triCount)).padStart(4)}${errs.length ? ' -> ' + errs.join('; ') : ''}`);
  if (errs.length) failures++;
}

if (failures > 0) exitFail(`✗ check_gse_models FAILED (${failures} model(s) failed)`);
log(`✓ GSE models OK — ${SPECS.length} models checked (all ±10% bbox, >=6 meshes, <=3000 tris, semi <=3.8m)`);
if (typeof process !== 'undefined' && process.exit) process.exit(0);
