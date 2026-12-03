// T10 R8 gate — parked aircraft stop at the stop bar in BOTH 3D scenes (Claude measured on main: noses 12.8–25.9 m past the
// stop position; B788 on stand 10 sits on road R2N against the pier, B77F on 117/109 on road R4 / inside the JCAB building).
//  1. spotLayout.js exports ngoParkedAircraftCenter(st, lengthM) → [x, z]: nose = checkpoint + NGO_FRAME.noseAheadOfCheckpoint
//  2. every NGO_DEMO_PARKED aircraft (real length × span from AIRCRAFT_3D_SPECS) stays inside its stand's ERA box and its
//     nose is clear of every road and building
//  3. convertAirportToCartesian('NGO').parkedFleetXYZ mirrors NGO_DEMO_PARKED (same stands, checkpoint + heading per stand)
//  4. (R9) interactive spots 6 / 7 / 14 use the SAME paint as every other stand: getSpotEraPolygon(spot) ≡ ngoStandMarkings(stand).era,
//     no per-spot ERA offsets (eraCz / eraLocalZ / rearLocalZ / eraHalfL) left in A3D_SPOTS, and their aircraft stop at the stop bar
//  5. AirportScene3D places the parked fleet with ngoParkedAircraftCenter(); TurnaroundScene3D draws parkedFleetXYZ with
//     ngoAircraftCenterXYZ() (no more "B788 for widebody spots" guess)
// Run: node scripts/check_parked_fleet.mjs  (or jsc -m)
import { NGO_FRAME, NGO_ROADS, NGO_BUILDINGS, NGO_STANDS, NGO_AC_CODES, ngoStand, ngoStandEraBox, ngoStandFwd, ngoSegBox } from '../src/data/ngoLayout.js';
import { NGO_DEMO_PARKED, A3D_SPOTS } from '../src/data/airports.js';
import * as SL from '../src/three3d/spotLayout.js';
import { convertAirportToCartesian } from '../src/data/airport_geo_data.js';
// runtime shim: Node ≥ 20 or Apple JavaScriptCore (jsc -m), so scripts/check_all.sh works on a Mac without node
const RT = globalThis.process?.versions?.node ? 'node' : 'jsc';
const _fs = RT === 'node' ? await import('node:fs') : null;
const readText = p => { try { return _fs ? _fs.readFileSync(p, 'utf8') : globalThis.readFile(p); } catch { return null; } };
const log = (...a) => (globalThis.console?.log ?? globalThis.print)(...a);
const fail = msg => { (globalThis.console?.error ?? globalThis.print)(msg); if (RT === 'node') process.exit(1); throw new Error('CHECK FAILED'); };
const errs = [];
// aircraft dimensions straight from the 3D model source (same trick as check_era_standby.mjs — no three.js import needed)
const acSrc = readText('src/three3d/aircraft_3d_models.js') || '';
const acBlock = acSrc.slice(acSrc.indexOf('function buildAttachPoints'), acSrc.indexOf('export function resolveAircraft3DType')).replace(/export const /g, 'const ');
const SPECS = new Function(`${acBlock}\nreturn AIRCRAFT_3D_SPECS;`)();
const HV = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
const inB = (x, z, b, pad = 0) => x >= b.x1 - pad && x <= b.x2 + pad && z >= b.z1 - pad && z <= b.z2 + pad;
if (typeof SL.ngoParkedAircraftCenter !== 'function') errs.push('spotLayout.js does not export ngoParkedAircraftCenter(st, lengthM)');
else for (const cfg of NGO_DEMO_PARKED) {
  const st = ngoStand(cfg.no), sp = SPECS[cfg.prof];
  if (!st || !sp) { errs.push(`NGO_DEMO_PARKED ${cfg.prof} @ ${cfg.no}: unknown stand / aircraft`); continue; }
  const h = ngoStandFwd(st), [cx, cz] = SL.ngoParkedAircraftCenter(st, sp.lengthM), L = sp.lengthM, S = sp.wingspanM;
  const nose = [cx + h[0] * L / 2, cz + h[1] * L / 2], want = [st.x + h[0] * NGO_FRAME.noseAheadOfCheckpoint, st.z + h[1] * NGO_FRAME.noseAheadOfCheckpoint];
  const off = Math.hypot(nose[0] - want[0], nose[1] - want[1]);
  if (off > 0.3) errs.push(`stand ${st.no} ${cfg.prof}: nose ${off.toFixed(1)} m from the stop position`);
  const box = ngoStandEraBox(st), sd = [-h[1], h[0]];
  let out = false;
  for (let a = 0; a <= L && !out; a += 2) for (const s of [-S / 2, 0, S / 2]) {
    const x = nose[0] - h[0] * a + sd[0] * s, z = nose[1] - h[1] * a + sd[1] * s;
    if (!inB(x, z, box, 0.5)) { out = true; break; }
  }
  if (out) errs.push(`stand ${st.no} ${cfg.prof}: aircraft (${L} × ${S} m) leaves the stand's ERA box`);
  for (const r of NGO_ROADS) if (inB(nose[0], nose[1], ngoSegBox(r))) errs.push(`stand ${st.no} ${cfg.prof}: nose on road "${r.id}"`);
  for (const b of NGO_BUILDINGS) if (inB(nose[0], nose[1], b)) errs.push(`stand ${st.no} ${cfg.prof}: nose inside "${b.id}"`);
}
// T13 — every stand (fan stands included): ngoParkedAircraftCenter puts the nose on checkpoint + fwd · noseAheadOfCheckpoint
if (typeof SL.ngoParkedAircraftCenter === 'function') for (const st of NGO_STANDS) {
  const L = NGO_AC_CODES[st.maxCode].len, f = ngoStandFwd(st), [cx, cz] = SL.ngoParkedAircraftCenter(st, L);
  const off = Math.hypot(cx + f[0] * L / 2 - (st.x + f[0] * NGO_FRAME.noseAheadOfCheckpoint), cz + f[1] * L / 2 - (st.z + f[1] * NGO_FRAME.noseAheadOfCheckpoint));
  if (off > 0.3) errs.push(`stand ${st.no}${st.fan ? ' (fan ≈45°)' : ''}: ngoParkedAircraftCenter puts the nose ${off.toFixed(1)} m off the stop position — use ngoStandFwd(st)`);
}
const g = convertAirportToCartesian('NGO'), PF = g.parkedFleetXYZ || [];
if (PF.length !== NGO_DEMO_PARKED.length) errs.push(`parkedFleetXYZ has ${PF.length} aircraft, NGO_DEMO_PARKED has ${NGO_DEMO_PARKED.length}`);
for (const cfg of NGO_DEMO_PARKED) {
  const p = PF.find(q => q.no === cfg.no);
  if (!p) { errs.push(`parkedFleetXYZ misses stand ${cfg.no}`); continue; }
  if (p.prof !== cfg.prof) errs.push(`parkedFleetXYZ stand ${cfg.no}: ${p.prof} ≠ ${cfg.prof}`);
  if (!p.pos || typeof p.headingDeg !== 'number') errs.push(`parkedFleetXYZ stand ${cfg.no}: needs { pos, headingDeg } like spotsXYZ (for ngoAircraftCenterXYZ)`);
}
// R9 — interactive spots
for (const sp of A3D_SPOTS) {
  const st = ngoStand(sp.ngoNo); if (!st) { errs.push(`A3D_SPOTS ${sp.id}: unknown stand ${sp.ngoNo}`); continue; }
  for (const k of ['eraCz', 'eraLocalZ', 'rearLocalZ', 'eraHalfL']) if (k in sp) errs.push(`A3D_SPOTS ${sp.id} (stand ${st.no}) still has per-spot ERA offset "${k}"`);
  if (typeof SL.ngoStandMarkings !== 'function') { errs.push('spotLayout.js does not export ngoStandMarkings'); break; }
  const want = SL.ngoStandMarkings(st).era, got = SL.getSpotEraPolygon(sp);
  const same = want.length === got.length && want.every((p, i) => Math.hypot(p[0] - got[i][0], p[1] - got[i][1]) < 0.05);
  if (!same) errs.push(`stand ${st.no} (interactive ${sp.id}): getSpotEraPolygon() differs from ngoStandMarkings(stand).era — one paint for every stand`);
}
const as = readText('src/three3d/AirportScene3D.js') || '', ta = readText('src/three3d/TurnaroundScene3D.js') || '';
if ((as.match(/ngoParkedAircraftCenter\s*\(/g) || []).length < 3) errs.push('AirportScene3D.js must place NGO_DEMO_PARKED and the Spot 6 / Spot 14 aircraft with ngoParkedAircraftCenter()');
if (/acRefOff\s*=\s*refNG/.test(as)) errs.push('AirportScene3D.js Spot 7 still parks every type on the A320 reference point (acRefOff = refNG − …) instead of nose = checkpoint + noseAheadOfCheckpoint');
if (!/parkedFleetXYZ/.test(ta)) errs.push('TurnaroundScene3D.js does not draw g.parkedFleetXYZ');
if (/widebodyCapable\s*!==\s*false\s*&&\s*idx\s*%\s*2/.test(ta)) errs.push('TurnaroundScene3D.js still guesses the neighbour fleet (B788 / B738 by idx)');
if (errs.length) fail(`✗ ${errs.length} parked-fleet problem(s):\n  - ` + errs.join('\n  - '));
log(`✓ parked fleet OK — ${NGO_DEMO_PARKED.length} parked + ${A3D_SPOTS.length} interactive aircraft at the stop bar, one paint per stand, same fleet in both scenes`);
