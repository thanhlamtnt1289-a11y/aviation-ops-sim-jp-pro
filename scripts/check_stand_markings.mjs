// T10 R6 gate — stand paint (red ERA, yellow lead-in, stop bar) is a property of the STAND, identical in both 3D scenes,
// never sized by the aircraft currently parked, and never drawn across a neighbour's ERA (Lâm IMG_2103: crossing red lines).
//  1. convertAirportToCartesian('NGO').standMarkingsXYZ has one entry per NGO_STANDS (same order, same no)
//  2. mapped back to the NGO scene frame, no red ERA segment of stand A enters the ERA box of any other stand B
//     (MARS partners exempt) and, for non-interactive stands, every ERA vertex lies inside A's own ERA box
//  3. (R7) the turnaround aircraft is parked like the 3D airport: nose = checkpoint + NGO_FRAME.noseAheadOfCheckpoint, and every
//     code envelope up to the stand's maxCode (nose → tail, ± span/2) stays inside the stand's ERA box
//  T13: fanned corner stands (#8, #18): paint, lead-in and parked aircraft follow ngoStandFwd (≈45°), not the wing normal —
//      every ERA vertex must lie in the stand's ROTATED ERA rectangle (ngoStandEraPoly), the lead-in runs along −fwd
//  4. TurnaroundScene3D draws g.standMarkingsXYZ, AirportScene3D uses ngoStandMarkings(), and neither scene keeps
//     its own aircraft-sized ERA or the old per-stand "ABL ± (halfSpan + 10)" line
// Run: node scripts/check_stand_markings.mjs  (or jsc -m)
import { NGO_FRAME, NGO_AC_CODES, NGO_STANDS, NGO_INTERACTIVE_STANDS, ngoStandEraBox, ngoStandEraPoly, ngoStandFwd, ngoStand } from '../src/data/ngoLayout.js';
import * as GEO from '../src/data/airport_geo_data.js';
const { convertAirportToCartesian } = GEO;
// runtime shim: Node ≥ 20 or Apple JavaScriptCore (jsc -m), so scripts/check_all.sh works on a Mac without node
const RT = globalThis.process?.versions?.node ? 'node' : 'jsc';
const _fs = RT === 'node' ? await import('node:fs') : null;
const readText = p => { try { return _fs ? _fs.readFileSync(p, 'utf8') : globalThis.readFile(p); } catch { return null; } };
const log = (...a) => (globalThis.console?.log ?? globalThis.print)(...a);
const fail = msg => { (globalThis.console?.error ?? globalThis.print)(msg); if (RT === 'node') process.exit(1); throw new Error('CHECK FAILED'); };
const errs = [];
const g = convertAirportToCartesian('NGO'), M = g.standMarkingsXYZ || [];
if (M.length !== NGO_STANDS.length) errs.push(`standMarkingsXYZ has ${M.length} entries, NGO_STANDS has ${NGO_STANDS.length}`);
// scene (x, z) → turnaround XYZ is affine: fit it on the turnaround spots (spot pos = stand checkpoint), then invert
const pairs = g.spotsXYZ.map(sp => [ngoStand(sp.id.replace(/^S0?/, '')), sp.pos]).filter(([st]) => st);
const fit = k => {           // least squares  k = a·x + b·z + c  over the spot pairs
  let Sxx = 0, Sxz = 0, Szz = 0, Sx = 0, Sz = 0, n = 0, Sxk = 0, Szk = 0, Sk = 0;
  for (const [st, p] of pairs) { const x = st.x, z = st.z, v = p[k]; Sxx += x * x; Sxz += x * z; Szz += z * z; Sx += x; Sz += z; n++; Sxk += x * v; Szk += z * v; Sk += v; }
  const A = [[Sxx, Sxz, Sx], [Sxz, Szz, Sz], [Sx, Sz, n]], B = [Sxk, Szk, Sk];
  const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(A); return [0, 1, 2].map(c => det(A.map((row, r) => row.map((v, j) => (j === c ? B[r] : v)))) / D);
};
const [ax, bx, cx] = fit('x'), [az, bz, cz] = fit('z'), DET = ax * bz - bx * az;
const back = p => { const X = p.x - cx, Z = p.z - cz; return [(bz * X - bx * Z) / DET, (-az * X + ax * Z) / DET]; };
const resid = Math.max(...pairs.map(([st, p]) => { const [x, z] = back(p); return Math.hypot(x - st.x, z - st.z); }));
if (!(resid < 1)) errs.push(`turnaround spots are not an affine copy of NGO_STANDS (max residual ${resid.toFixed(2)} m)`);
const inter = new Set(Object.values(NGO_INTERACTIVE_STANDS));
const inPoly = ([x, z], P, tol = 0.3) => P.every(([x1, z1], i) => { const [x2, z2] = P[(i + 1) % P.length], l = Math.hypot(x2 - x1, z2 - z1); return ((x2 - x1) * (z - z1) - (z2 - z1) * (x - x1)) / l >= -tol; }) ||
  P.every(([x1, z1], i) => { const [x2, z2] = P[(i + 1) % P.length], l = Math.hypot(x2 - x1, z2 - z1); return ((x2 - x1) * (z - z1) - (z2 - z1) * (x - x1)) / l <= tol; });
const box = Object.fromEntries(NGO_STANDS.map(s => [s.no, ngoStandEraBox(s)]));
const mars = (a, b) => (a.mars || []).includes(b.no) || (b.mars || []).includes(a.no);
const segHitsBox = ([x1, z1], [x2, z2], b, sh = 0.3) => {           // Liang–Barsky against the box shrunk by sh
  const bx1 = b.x1 + sh, bx2 = b.x2 - sh, bz1 = b.z1 + sh, bz2 = b.z2 - sh; let t0 = 0, t1 = 1; const dx = x2 - x1, dz = z2 - z1;
  for (const [p, q] of [[-dx, x1 - bx1], [dx, bx2 - x1], [-dz, z1 - bz1], [dz, bz2 - z1]]) {
    if (p === 0) { if (q < 0) return false; } else { const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } }
  } return t0 < t1;
};
for (const m of M) {
  const st = ngoStand(m.no); if (!st) { errs.push(`unknown stand ${m.no}`); continue; }
  if (m.mars) continue;
  const P = (m.era || []).map(back);
  if (P.length < 9) { errs.push(`stand ${m.no}: ERA polyline has ${P.length} points`); continue; }
  if (!inter.has(m.no)) { const EP = ngoStandEraPoly(st); for (const v of P) if (!inPoly(v, EP)) { errs.push(`stand ${m.no}: ERA vertex (${v[0].toFixed(1)}, ${v[1].toFixed(1)}) outside its own ERA rectangle${st.fan ? ' (fan stand: paint must be rotated along ngoStandFwd)' : ''}`); break; } }
  if (m.lead && m.lead.length === 2) { const [a, b] = m.lead.map(back), [fx, fz] = ngoStandFwd(st), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    if (l > 1 && Math.abs(dx * fz - dz * fx) / l > 0.05) errs.push(`stand ${m.no}: lead-in not along the stand's nose direction${st.fan ? ' (fan stand ≈45°)' : ''}`); }
  for (const o of NGO_STANDS) {
    if (o.no === m.no || mars(o, st)) continue;
    for (let i = 0; i < P.length - 1; i++) if (segHitsBox(P[i], P[i + 1], box[o.no])) { errs.push(`stand ${m.no}: red ERA line crosses stand ${o.no}'s ERA`); break; }
  }
}
// R7 — aircraft placement on the turnaround spot (same rule as AirportScene3D / ngoStandEraBox)
const RANK = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6 }, HV = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
if (typeof GEO.ngoAircraftCenterXYZ !== 'function') errs.push('airport_geo_data.js does not export ngoAircraftCenterXYZ(spotXYZ, lengthM)');
else for (const sp of g.spotsXYZ) {
  const st = ngoStand(sp.id.replace(/^S0?/, '')); if (!st) continue;
  const h = sp.headingDeg * Math.PI / 180, fw = [Math.sin(h), -Math.cos(h)], sd = [-fw[1], fw[0]], hv = ngoStandFwd(st), EP = ngoStandEraPoly(st);
  for (const [code, env] of Object.entries(NGO_AC_CODES)) {
    if (RANK[code] > RANK[st.maxCode]) continue;
    const c = GEO.ngoAircraftCenterXYZ(sp, env.len);
    const [nx, nz] = back({ x: c.x + fw[0] * env.len / 2, z: c.z + fw[1] * env.len / 2 });
    const ex = st.x + hv[0] * NGO_FRAME.noseAheadOfCheckpoint, ez = st.z + hv[1] * NGO_FRAME.noseAheadOfCheckpoint;
    if (Math.hypot(nx - ex, nz - ez) > 0.5) { errs.push(`spot ${sp.id} code ${code}: nose ${Math.hypot(nx - ex, nz - ez).toFixed(1)} m off the stop position (checkpoint + ${NGO_FRAME.noseAheadOfCheckpoint} m)`); continue; }
    let out = false;
    for (let a = 0; a <= env.len && !out; a += 2) for (const s of [-env.span / 2, 0, env.span / 2]) {
      const [x, z] = back({ x: c.x + fw[0] * (env.len / 2 - a) + sd[0] * s, z: c.z + fw[1] * (env.len / 2 - a) + sd[1] * s });
      if (!inPoly([x, z], EP, 0.5)) { out = true; break; }
    }
    if (out) errs.push(`spot ${sp.id} code ${code}: aircraft envelope leaves stand ${st.no}'s ERA rectangle${st.fan ? ' (fan stand: park along ngoStandFwd ≈45°)' : ''}`);
  }
}
const ta = readText('src/three3d/TurnaroundScene3D.js') || '', as = readText('src/three3d/AirportScene3D.js') || '';
if (!/standMarkingsXYZ/.test(ta)) errs.push('TurnaroundScene3D.js does not draw g.standMarkingsXYZ');
if (/halfSpan\s*\+\s*10/.test(ta)) errs.push('TurnaroundScene3D.js still draws the per-stand ABL ± (halfSpan + 10)');
if (/computeWingHuggingEraPolyline\s*\(/.test(ta)) errs.push('TurnaroundScene3D.js still builds its own ERA (must come from ngoStandMarkings via standMarkingsXYZ)');
if (!/ngoStandMarkings\s*\(/.test(as)) errs.push('AirportScene3D.js does not use ngoStandMarkings() for the stand paint');
if (!/(ngo|spot)AircraftCenterXYZ\s*\(/.test(ta)) errs.push('TurnaroundScene3D.js does not place the aircraft / spot-ops group with spotAircraftCenterXYZ()');
if (errs.length) fail(`✗ ${errs.length} stand-marking problem(s):\n  - ` + errs.slice(0, 40).join('\n  - '));
log(`✓ stand markings OK — ${M.length} stands, same paint in both scenes (affine residual ${resid.toFixed(2)} m)`);
