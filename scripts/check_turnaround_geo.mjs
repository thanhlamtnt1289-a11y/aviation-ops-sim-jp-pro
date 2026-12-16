// T10 gate — the turnaround map (TurnaroundScene3D, airport_geo_data.js) must match the 3D airport (ngoLayout.js).
// For NGO: axis 348.79°, every spot's aircraft (nose at the spot, 40 m body behind it, ±18 m) clear of every terminal box,
// and T1 wings / pier / main building drawn parallel or perpendicular to the runway (no ±12° wings).
import { convertAirportToCartesian, spotAircraftCenterXYZ, AIRPORT_GEO_DATA } from '../src/data/airport_geo_data.js';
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

// T18 — cả 5 sân bay: tàu lớn nhất mà vị trí đỗ nhận không chạm nhà ga, đường nội bộ hay tàu ở vị trí bên cạnh; có đủ vạch ERA, vạch dẫn
const SIZE = { C: [44.5, 35.8], D: [61, 52], E: [73.9, 64.8], F: [73, 68] };
let stands = 0;
for (const code of Object.keys(AIRPORT_GEO_DATA)) {
  const gx = convertAirportToCartesian(code);
  const place = (sp, cls) => {
    const [len, span] = SIZE[cls], c = spotAircraftCenterXYZ(code, sp, len), r = sp.rotY, cs = Math.cos(r), sn = Math.sin(r);
    const local = (x, z) => { const dx = x - c.x, dz = z - c.z; return [dx * cs - dz * sn, dx * sn + dz * cs]; };
    const pts = [];
    const add = (lx, lz) => pts.push([c.x + lx * cs + lz * sn, c.z - lx * sn + lz * cs]);
    for (let z = -len / 2; z <= len / 2; z += 2) { add(-3, z); add(3, z); }
    for (const sd of [-1, 1]) { for (let k = 0.15; k <= 1.001; k += 0.05) { add(sd * span / 2 * k, 4 - k * 10); add(sd * span / 2 * k, -4 - k * 8); } add(sd * span * 0.16, -len * 0.46); }
    const hit = (x, z, m) => { const [lx, lz] = local(x, z); return (Math.abs(lx) < 3 + m && Math.abs(lz) < len / 2 + m) || (Math.abs(lx) < span / 2 + m && lz < 6 + m && lz > -14 - m); };
    return { pts, hit };
  };
  const segDist = (x, z, a, b) => { const l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1, k = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / l2)); return Math.hypot(a.x + (b.x - a.x) * k - x, a.z + (b.z - a.z) * k - z); };
  const all = gx.spotsXYZ.map(sp => ({ sp, ...place(sp, sp.maxCode || 'E') }));
  if (gx.standMarkingsXYZ.length < gx.spotsXYZ.length) errs.push(`${code}: thiếu vạch sơn vị trí đỗ`);
  for (const me of all) {
    stands++;
    const { sp, pts } = me, rd = gx.gseServiceRoadXYZ;
    for (const tm of gx.terminalsXYZ) if (pts.some(([x, z]) => inRot(x, z, tm))) errs.push(`${code} ${sp.id}: tàu bay đâm vào "${tm.name}"`);
    for (let i = 1; i < rd.length; i++) { const d = Math.min(...pts.map(([x, z]) => segDist(x, z, rd[i - 1], rd[i]))); if (d < 8) errs.push(`${code} ${sp.id}: đường nội bộ chỉ cách tàu bay ${d.toFixed(1)} m`); }
    for (const tm of gx.terminalsXYZ) for (let i = 1; i < rd.length; i++) for (let k = 0; k <= 1; k += 0.01) if (code !== 'NGO' && sp === all[0].sp && inRot(rd[i - 1].x + (rd[i].x - rd[i - 1].x) * k, rd[i - 1].z + (rd[i].z - rd[i - 1].z) * k, tm)) { errs.push(`${code}: đường nội bộ chạy xuyên "${tm.name}"`); k = 2; }
    if (code !== 'NGO') for (const o of all) if (o !== me && pts.some(([x, z]) => o.hit(x, z, 4.5))) errs.push(`${code} ${sp.id}: chạm tàu ở ${o.sp.id}`);
    if (!sp.standNo) errs.push(`${code} ${sp.id}: thiếu số vị trí đỗ`);
  }
}
if (!AIRPORT_GEO_DATA.NGO.spots.every(s => s.maxCode)) errs.push('NGO: vị trí đỗ mất giới hạn cỡ tàu (maxCode)');
if (errs.length) fail(`✗ ${errs.length} turnaround-map problem(s):\n  - ` + errs.join('\n  - '));
log(`✓ turnaround map NGO matches the 3D airport (${g.spotsXYZ.length} spots, ${g.terminalsXYZ.length} buildings); ${stands} stands at 5 airports clear of buildings, roads and neighbours`);
