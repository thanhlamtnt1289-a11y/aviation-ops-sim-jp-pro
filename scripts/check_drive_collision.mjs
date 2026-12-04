// T14 gate (Claude) — drive HUD must not rebuild the 3D scene, and NGO sim traffic must be solid for the player TT.
// Lâm: "bấm bánh răng ... lùi tất cả phương tiện ... bấm lần 2 thì văng ra tải lại", "xe TT vẫn chui vào phương tiện khác".
//  1. airport3dModule.js: the R/D gear, Couple, Quick-Place, Camera and quick-place close handlers and toggleCoupleDolly()
//     never call renderAirport3dUI() (it replaces the <canvas> and restarts the scene)
//  2. simVehicleColliders(): every free-moving sim vehicle is covered; a point at its nose collides, a point 4 m to its
//     side does not (capsule, not one big circle); towed dollies are covered; names are per type (no generic name for
//     known types)
//  3. AirportScene3D.getDynamicColliders() includes simVehicleColliders()
// Run: node scripts/check_drive_collision.mjs   (or jsc -m)
import { createNgoTraffic } from '../src/sim/ngoTraffic.js';
import { simVehicleColliders, SIM_VEH_NAMES } from '../src/sim/simColliders.js';
const RT = globalThis.process?.versions?.node ? 'node' : 'jsc';
const _fs = RT === 'node' ? await import('node:fs') : null;
const readText = p => { try { return _fs ? _fs.readFileSync(p, 'utf8') : globalThis.readFile(p); } catch { return null; } };
const log = (...a) => (globalThis.console?.log ?? globalThis.print)(...a);
const fail = msg => { (globalThis.console?.error ?? globalThis.print)(msg); if (RT === 'node') process.exit(1); throw new Error('CHECK FAILED'); };
const errs = [];

// 1. handlers
const mod = readText('src/modules/airport3dModule.js') || '';
const body = (startRe) => {
  const m = mod.match(startRe); if (!m) return null;
  let i = mod.indexOf('{', m.index), depth = 0;
  for (let j = i; j < mod.length; j++) { if (mod[j] === '{') depth++; else if (mod[j] === '}' && --depth === 0) return mod.slice(i, j + 1); }
  return null;
};
const handlers = {
  'gear (#a3d-drv-gear)': /drvGear\.onclick\s*=\s*e\s*=>\s*/,
  'quick (#a3d-drv-quick)': /drvQuick\.onclick\s*=\s*e\s*=>\s*/,
  'camera (#a3d-drv-cam)': /drvCam\.onclick\s*=\s*e\s*=>\s*/,
  'toggleCoupleDolly()': /export function toggleCoupleDolly\(/
};
for (const [name, re] of Object.entries(handlers)) {
  const b = body(re);
  if (!b) errs.push(`handler not found: ${name}`);
  else if (/renderAirport3dUI\s*\(/.test(b)) errs.push(`${name} calls renderAirport3dUI() — rebuilds the WebGL canvas`);
}
if (/qpClose\.onclick\s*=\s*\(\)\s*=>\s*\{[^}]*renderAirport3dUI/.test(mod)) errs.push('quick-place close calls renderAirport3dUI()');

// 2. colliders over 10 sim-minutes of peak traffic
const sim = createNgoTraffic({ seed: 1, level: 'peak' });
let samples = 0, covered = 0, sideHits = 0, noseMiss = 0, generic = 0;
const PLAYER_R = 1.35;
for (let t = 0; t < 600; t += 1) {
  sim.step(1);
  if (t % 30) continue;
  const ags = sim.agents();
  const cols = simVehicleColliders(ags, []);
  for (const a of ags) {
    if (a.kind !== 'vehicle' || a.coupledTo) continue;
    samples++;
    const mine = cols.filter(c => c.id === `sim_${a.id}`);
    if (mine.length) covered++;
    const fx = Math.cos(a.yaw), fz = Math.sin(a.yaw), nx = -fz, nz = fx;
    const hit = (px, pz) => mine.some(c => Math.hypot(px - c.x, pz - c.z) < c.r + PLAYER_R);
    if (!hit(a.x + fx * (a.length / 2 + 0.5), a.z + fz * (a.length / 2 + 0.5))) noseMiss++;
    if (hit(a.x + nx * 4, a.z + nz * 4) || hit(a.x - nx * 4, a.z - nz * 4)) sideHits++;
    if (SIM_VEH_NAMES[a.type] === undefined) generic++;
  }
}
if (!samples) errs.push('no sim vehicles sampled');
if (covered !== samples) errs.push(`${samples - covered}/${samples} sim vehicles have no collider`);
if (noseMiss) errs.push(`${noseMiss} vehicles: point at the nose does not collide`);
if (sideHits) errs.push(`${sideHits} vehicles: point 4 m to the side collides (false hit)`);
if (generic) errs.push(`${generic} vehicles use the generic name (type missing in SIM_VEH_NAMES)`);
const dc = simVehicleColliders([], [{ id: 'T1', x: 0, z: 0 }]);
if (dc.length !== 1 || !(dc[0].r > 0)) errs.push('towed dolly position does not produce a collider');

// 3. scene wiring
const scn = readText('src/three3d/AirportScene3D.js') || '';
const gdc = scn.slice(scn.indexOf('getDynamicColliders()'), scn.indexOf('renderFrame(state, now)'));
if (!/simVehicleColliders\(/.test(gdc)) errs.push('getDynamicColliders() does not include simVehicleColliders()');
if (!/_trafficDollyPos\.push/.test(scn)) errs.push('towed dolly positions are not recorded for colliders');

if (errs.length) fail('✗ drive collision check FAILED\n  - ' + errs.join('\n  - '));
log(`✓ drive collision OK — HUD handlers keep the canvas; ${samples} sim-vehicle samples all solid (nose hit, 4 m side clear), towed dollies covered`);
