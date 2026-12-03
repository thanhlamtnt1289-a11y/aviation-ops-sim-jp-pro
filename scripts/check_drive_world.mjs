// T10 round 2 gate — the drive / free-cam world must be finite and free of phantom colliders.
// 1. every NGO_FRAME / NGO_TRAFFIC_RULES / NGO_AC_CODES property used by the 3D code exists (catches NGO_FRAME.RWY_LEN → NaN)
// 2. NGO_WORLD_BOUNDS is finite and contains every road, taxiway, stand and building
// 3. no road lane (centre and both left-hand lanes, sampled every 1 m) runs into a static collider (A3D_OBSTACLES + parked aircraft)
// 4. every NGO_GSE_QUICK_POINTS spot is clear of colliders
// Run: node scripts/check_drive_world.mjs   (T10 round 2: NGO_WORLD_BOUNDS / NGO_STATIC_AC_COLLIDERS live in the pure data module src/data/ngoDriveWorld.js)
import * as L from '../src/data/ngoLayout.js';
import { NGO_GSE_QUICK_POINTS } from '../src/data/ngoOpsLayout.js';
import { A3D_OBSTACLES } from '../src/data/airports.js';
import { NGO_WORLD_BOUNDS, NGO_STATIC_AC_COLLIDERS } from '../src/data/ngoDriveWorld.js';
// runtime shim: Node ≥ 20 or Apple JavaScriptCore (jsc -m), so scripts/check_all.sh works on a Mac without node
const RT = globalThis.process?.versions?.node ? 'node' : 'jsc';
const _fs = RT === 'node' ? await import('node:fs') : null;
const readText = p => { try { return _fs ? _fs.readFileSync(p, 'utf8') : globalThis.readFile(p); } catch { return null; } };
const ARGS = RT === 'node' ? process.argv.slice(2) : [...(globalThis.scriptArgs || globalThis.arguments || [])];
const log = (...a) => (globalThis.console?.log ?? globalThis.print)(...a);
const fail = msg => { (globalThis.console?.error ?? globalThis.print)(msg); if (RT === 'node') process.exit(1); throw new Error('CHECK FAILED'); };
const errs = [];
const files = ['src/modules/airport3dModule.js', 'src/three3d/AirportScene3D.js', 'src/three3d/TurnaroundScene3D.js', 'src/data/airport_geo_data.js', 'src/data/airports.js', 'src/three3d/spotLayout.js'];
for (const f of files) {
  const txt = readText(f); if (txt == null) continue;
  txt.split('\n').forEach((line, i) => {
    for (const obj of ['NGO_FRAME', 'NGO_TRAFFIC_RULES', 'NGO_AC_CODES']) {
      for (const m of line.matchAll(new RegExp(`\\b${obj}\\.(\\w+)`, 'g')))
        if (!(m[1] in L[obj])) errs.push(`${f}:${i + 1} uses ${obj}.${m[1]} — not defined in ngoLayout.js (→ undefined / NaN)`);
    }
  });
}
const B = NGO_WORLD_BOUNDS;
if (!B || ![B.minX, B.maxX, B.minZ, B.maxZ].every(Number.isFinite) || B.minX >= B.maxX || B.minZ >= B.maxZ) errs.push(`NGO_WORLD_BOUNDS not finite: ${JSON.stringify(B)}`);
else {
  const inB = (x, z) => x >= B.minX && x <= B.maxX && z >= B.minZ && z <= B.maxZ;
  for (const f of [...L.NGO_TAXIWAYS, ...L.NGO_ROADS]) for (const [x, z] of f.cl) if (!inB(x, z)) errs.push(`${f.id} end (${x}, ${z}) outside NGO_WORLD_BOUNDS`);
  for (const s of L.NGO_STANDS) if (!inB(s.x, s.z)) errs.push(`stand ${s.no} outside NGO_WORLD_BOUNDS`);
  for (const b of L.NGO_BUILDINGS) if (!inB(b.x1, b.z1) || !inB(b.x2, b.z2)) errs.push(`${b.id} outside NGO_WORLD_BOUNDS`);
}
const obs = [...A3D_OBSTACLES, ...NGO_STATIC_AC_COLLIDERS];
for (const o of obs) if (![o.x1, o.x2, o.z1, o.z2].every(Number.isFinite)) errs.push(`collider ${o.name || o.id} has NaN`);
const PAD = 1.65, hit = (x, z) => obs.find(o => x >= o.x1 - PAD && x <= o.x2 + PAD && z >= o.z1 - PAD && z <= o.z2 + PAD);
const seen = new Set();
for (const r of L.NGO_ROADS) {
  const [[ax, az], [bx, bz]] = r.cl, len = Math.hypot(bx - ax, bz - az), horiz = az === bz;
  for (let s = 0; s <= len; s += 1) for (const off of [-r.width / 4, r.width / 4]) {
    const x = ax + (bx - ax) * s / len + (horiz ? 0 : off), z = az + (bz - az) * s / len + (horiz ? off : 0), o = hit(x, z);
    if (o && !seen.has(r.id + o.name)) { seen.add(r.id + o.name); errs.push(`phantom collider "${o.name || o.id}" blocks lane of "${r.id}" at (${x.toFixed(0)}, ${z.toFixed(0)})`); }
  }
}
for (const q of NGO_GSE_QUICK_POINTS) { const o = hit(q.x, q.z); if (o) errs.push(`quick point ${q.id} inside collider "${o.name || o.id}"`); }
if (errs.length) fail(`✗ ${errs.length} drive-world problem(s):\n  - ` + errs.join('\n  - '));
log(`✓ drive world OK — bounds x ${B.minX}…${B.maxX}, z ${B.minZ}…${B.maxZ}; ${obs.length} colliders, all road lanes clear`);
