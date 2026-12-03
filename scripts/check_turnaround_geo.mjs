// T10 gate — the turnaround map (TurnaroundScene3D, airport_geo_data.js) must match the 3D airport (ngoLayout.js).
// For NGO: axis 348.79°, every spot's aircraft (nose at the spot, 40 m body behind it, ±18 m) clear of every terminal box,
// and T1 wings / pier / main building drawn parallel or perpendicular to the runway (no ±12° wings).
import { convertAirportToCartesian, AIRPORT_GEO_DATA } from '../src/data/airport_geo_data.js';
import { NGO_FRAME } from '../src/data/ngoLayout.js';
// runtime shim: Node ≥ 20 or Apple JavaScriptCore (jsc -m), so scripts/check_all.sh works on a Mac without node
const RT = globalThis.process?.versions?.node ? 'node' : 'jsc';
const _fs = RT === 'node' ? await import('node:fs') : null;
const readText = p => { try { return _fs ? _fs.readFileSync(p, 'utf8') : globalThis.readFile(p); } catch { return null; } };
const ARGS = RT === 'node' ? process.argv.slice(2) : [...(globalThis.scriptArgs || globalThis.arguments || [])];
const log = (...a) => (globalThis.console?.log ?? globalThis.print)(...a);
const fail = msg => { (globalThis.console?.error ?? globalThis.print)(msg); if (RT === 'node') process.exit(1); throw new Error('CHECK FAILED'); };
const errs = [];
const ap = AIRPORT_GEO_DATA.NGO, g = convertAirportToCartesian('NGO');
if (Math.abs((ap.axisHeadingDeg ?? 0) - NGO_FRAME.trueBearing) > 0.05) errs.push(`axisHeadingDeg ${ap.axisHeadingDeg} ≠ ${NGO_FRAME.trueBearing}`);
const rwy = g.runwaysXYZ[0]; const rwyHdg = ((Math.atan2(rwy.b.x - rwy.a.x, -(rwy.b.z - rwy.a.z)) * 180 / Math.PI) + 360) % 360;
if (Math.min(Math.abs(rwyHdg - 348.79), Math.abs(rwyHdg - 168.79)) > 0.3) errs.push(`runway drawn at ${rwyHdg.toFixed(2)}° (AIP 348.79° / 168.79°)`);
const inRot = (px, pz, tm) => {                       // terminal: box of widthM × depthM centred at pos; TurnaroundScene3D sets rotation.y = −rotDeg
  const r = (tm.rotDeg || 0) * Math.PI / 180, dx = px - tm.pos.x, dz = pz - tm.pos.z;     // inverse of Ry(−r): u = x·cos r + z·sin r, v = −x·sin r + z·cos r
  const u = dx * Math.cos(r) + dz * Math.sin(r), v = -dx * Math.sin(r) + dz * Math.cos(r);
  return Math.abs(u) <= tm.widthM / 2 && Math.abs(v) <= tm.depthM / 2;
};
for (const sp of g.spotsXYZ) {
  const fwd = [Math.sin(sp.headingDeg * Math.PI / 180), -Math.cos(sp.headingDeg * Math.PI / 180)];   // compass → x east, z south
  const side = [-fwd[1], fwd[0]];
  const pts = [];
  for (let a = 0; a <= 40; a += 4) for (const s of [-18, 0, 18]) pts.push([sp.pos.x - fwd[0] * a + side[0] * s, sp.pos.z - fwd[1] * a + side[1] * s]);
  for (const tm of g.terminalsXYZ) if (pts.some(([x, z]) => inRot(x, z, tm))) errs.push(`spot ${sp.id} aircraft footprint inside "${tm.name}"`);
}
for (const tm of g.terminalsXYZ) if (/WING|PIER|MAIN/.test(tm.id) && Math.abs(((tm.rotDeg - NGO_FRAME.trueBearing + 540) % 180) - 0) > 0.5 && Math.abs(((tm.rotDeg - NGO_FRAME.trueBearing + 540) % 180) - 180) > 0.5)
  errs.push(`terminal ${tm.id} rotated ${tm.rotDeg}° — T1 wings / pier are parallel or perpendicular to the runway (AIP stands)`);
if (errs.length) fail(`✗ ${errs.length} turnaround-map problem(s):\n  - ` + errs.join('\n  - '));
log(`✓ turnaround map NGO matches the 3D airport (${g.spotsXYZ.length} spots, ${g.terminalsXYZ.length} buildings)`);
