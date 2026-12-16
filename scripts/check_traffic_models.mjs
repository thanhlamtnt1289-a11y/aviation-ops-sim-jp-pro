// T12 round 2 gate (Claude) — the airport traffic and the dolly pools are drawn with the REAL GSE models, not boxes.
// Lâm: "các GSE phụ hoặc xe buýt vẫn chưa đồng bộ mẫu vẫn là những khối hộp". After T12 r1 the T11 traffic still used
// one BoxGeometry per vehicle type (vehPalette) and the 150 pool dollies were flat yellow slabs.
//  1. gseLibrary3D.js exports TRAFFIC_GSE_KIND (sim vehicle type → buildGse kind) covering every type ngoTraffic emits
//  2. gseLibrary3D.js exports buildGseInstancedGeometry(kind, extra) → { geometry, material }: the model merged into ONE
//     geometry (vertex colours) for InstancedMesh — same bounding box as buildGse(kind) (±5 %) and ≥ 80 % of its triangles
//  3. AirportScene3D.js draws traffic vehicles and pool dollies with buildGseInstancedGeometry() — no vehPalette boxes
// Run: node scripts/check_traffic_models.mjs   (or jsc -m)
import * as THREE from '../vendor/three.module.min.js';
import { createNgoTraffic } from '../src/sim/ngoTraffic.js';
// runtime shim: Node ≥ 20 or Apple JavaScriptCore (jsc -m)
const RT = globalThis.process?.versions?.node ? 'node' : 'jsc';
const _fs = RT === 'node' ? await import('node:fs') : null;
const readText = p => { try { return _fs ? _fs.readFileSync(p, 'utf8') : globalThis.readFile(p); } catch { return null; } };
const log = (...a) => (globalThis.console?.log ?? globalThis.print)(...a);
const fail = msg => { (globalThis.console?.error ?? globalThis.print)(msg); if (RT === 'node') process.exit(1); throw new Error('CHECK FAILED'); };
const errs = [];
const strip = src => src.replace(/import\s+\*\s+as\s+THREE\s+from\s+['"]three['"];?/g, '').replace(/import\s+\{[^}]*\}\s+from\s+['"][^'"]+['"];?/g, '')
  .replace(/export\s+const\s+/g, 'const ').replace(/export\s+function\s+/g, 'function ');
const shapesSrc = strip(readText('src/three3d/uldShapes.js') || ''); // shared ULD outlines, imported by both files below
const crewSrc = `${shapesSrc}\n${strip(readText('src/three3d/crewBuilder3D.js') || '')}`;
const crew = new Function('THREE', `${crewSrc}\nreturn { createOpenCabTowingTractor3D, createBaggageCart3D };`)(THREE);
const gseSrc = readText('src/three3d/gseLibrary3D.js') || '';
const G = new Function('THREE', 'createOpenCabTowingTractor3D', 'createBaggageCart3D',
  `${shapesSrc}\n${strip(gseSrc)}\nreturn { buildGse, TRAFFIC_GSE_KIND: typeof TRAFFIC_GSE_KIND !== 'undefined' ? TRAFFIC_GSE_KIND : null, buildGseInstancedGeometry: typeof buildGseInstancedGeometry !== 'undefined' ? buildGseInstancedGeometry : null };`)
  (THREE, crew.createOpenCabTowingTractor3D, crew.createBaggageCart3D);
// 1. every vehicle type the sim emits (10 sim-min peak + normal)
const types = new Set();
for (const level of ['peak', 'normal']) { const s = createNgoTraffic({ seed: 1, level }); for (let t = 0; t < 600; t += 0.5) { s.step(0.5); for (const a of s.agents()) if (a.kind === 'vehicle') types.add(a.type); } }
if (!G.TRAFFIC_GSE_KIND) errs.push('gseLibrary3D.js does not export TRAFFIC_GSE_KIND');
if (!G.buildGseInstancedGeometry) errs.push('gseLibrary3D.js does not export buildGseInstancedGeometry(kind, extra)');
const bboxOf = obj => {                    // visible meshes only (lines / sprites / helpers excluded)
  obj.updateMatrixWorld(true); const b = new THREE.Box3(), tb = new THREE.Box3();
  obj.traverseVisible(o => { if (!o.isMesh) return; o.geometry.computeBoundingBox();
    if (o.isInstancedMesh) { const m = new THREE.Matrix4(), w = new THREE.Matrix4(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); b.union(tb.copy(o.geometry.boundingBox).applyMatrix4(w.multiplyMatrices(o.matrixWorld, m))); } }
    else b.union(tb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); });
  return b; };
const trisOfObj = obj => { let n = 0; obj.updateMatrixWorld(true); obj.traverseVisible(o => { if (o.isMesh) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } }); return n; };
const checkKind = (label, kind, extra = {}) => {
  const src = G.buildGse(kind, 2.8, extra), sb = bboxOf(src), ss = sb.getSize(new THREE.Vector3()), st = trisOfObj(src);
  let out; try { out = G.buildGseInstancedGeometry(kind, extra); } catch (e) { errs.push(`${label}: buildGseInstancedGeometry('${kind}') threw ${e.message}`); return; }
  if (!out || !out.geometry || !out.geometry.attributes?.position) { errs.push(`${label}: buildGseInstancedGeometry('${kind}') returned no geometry`); return; }
  out.geometry.computeBoundingBox(); const ib = out.geometry.boundingBox.getSize(new THREE.Vector3());
  const it = (out.geometry.index ? out.geometry.index.count : out.geometry.attributes.position.count) / 3;
  for (const ax of ['x', 'y', 'z']) if (ss[ax] > 0.3 && Math.abs(ib[ax] - ss[ax]) / ss[ax] > 0.05) errs.push(`${label} (${kind}): instanced size ${ax} ${ib[ax].toFixed(2)} m ≠ model ${ss[ax].toFixed(2)} m`);
  if (it < Math.max(100, 0.8 * st)) errs.push(`${label} (${kind}): instanced geometry has ${it | 0} triangles, model has ${st | 0} — looks like a box / over-simplified`);
  if (!out.geometry.attributes.color && !Array.isArray(out.material)) errs.push(`${label} (${kind}): merged geometry has no vertex colours (would render one flat colour)`);
};
if (G.TRAFFIC_GSE_KIND && G.buildGseInstancedGeometry) {
  for (const t of types) { const k = G.TRAFFIC_GSE_KIND[t]; if (!k) { errs.push(`TRAFFIC_GSE_KIND has no model for sim vehicle type '${t}'`); continue; } checkKind(`traffic '${t}'`, k); }
  checkKind('pool dolly AKE', 'uld_dolly', { type: 'AKE' }); checkKind('pool dolly PMC', 'uld_dolly', { type: 'PMC' });
}
// 3. renderer source
const sc = readText('src/three3d/AirportScene3D.js') || '';
if (/vehPalette/.test(sc) || /new THREE\.BoxGeometry\(cfg\.w,\s*cfg\.h,\s*cfg\.l\)/.test(sc)) errs.push('AirportScene3D.js still draws traffic vehicles as vehPalette boxes');
if ((sc.match(/buildGseInstancedGeometry\s*\(/g) || []).length < 2) errs.push('AirportScene3D.js must use buildGseInstancedGeometry() for BOTH the traffic vehicles and the pool dollies');
if (errs.length) fail(`✗ ${errs.length} traffic-model problem(s):\n  - ` + errs.join('\n  - '));
log(`✓ traffic models OK — ${types.size} sim vehicle types + pool dollies drawn as real GSE models (${[...types].join(', ')})`);
