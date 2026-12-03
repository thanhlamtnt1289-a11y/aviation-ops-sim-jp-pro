// T09 gate — NGO real apron layout. Run: node scripts/check_ngo_layout.mjs [--data-only]
// --data-only : checks the data file alone (AIP fidelity + zero conflicts). Default: also checks that the 3D scene uses it.
import fs from 'node:fs';
globalThis.document ??= { createElement: () => ({ getContext: () => null, style: {} }) };
const L = await import('../src/data/ngoLayout.js');
const { NGO_FRAME: FR, NGO_STANDS, NGO_TAXIWAYS, NGO_ROADS, NGO_BUILDINGS, ngoStandEraBox, ngoStandEraPoly, ngoSegBox } = L;
const dataOnly = process.argv.includes('--data-only');
const errs = [], warn = [];
const ov = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.z2, b.z2) - Math.max(a.z1, b.z1));
const EPS = 0.5; // m² tolerance (touching edges are fine)

// 1. AIP fidelity: recompute every stand from its DMS strings (same projection as the generator)
const dms = s => { const v = s.slice(0, -1), [w, f = '0'] = v.split('.'); return +w.slice(0, -4) + +w.slice(-4, -2) / 60 + parseFloat(w.slice(-2) + '.' + f) / 3600; };
const t18 = FR.thr18.map(dms), t36 = FR.thr36.map(dms), lat0 = (t18[0] + t36[0]) / 2, lon0 = (t18[1] + t36[1]) / 2, r = Math.PI / 180;
const mLat = 111132.92 - 559.82 * Math.cos(2 * lat0 * r) + 1.175 * Math.cos(4 * lat0 * r), mLon = 111412.84 * Math.cos(lat0 * r) - 93.5 * Math.cos(3 * lat0 * r);
const en = (la, lo) => [(lo - lon0) * mLon, (la - lat0) * mLat];
const [e18, n18] = en(...t18), len = Math.hypot(e18, n18), ux = e18 / len, uy = n18 / len;
if (Math.abs(2 * len - 3500) > 2) errs.push(`runway length from THR coords = ${(2 * len).toFixed(1)} m (AIP 3500)`);
for (const s of NGO_STANDS) {
  const [e, n] = en(dms(s.lat), dms(s.lon)), x = e * ux + n * uy - FR.OX, z = e * uy - n * ux - FR.OZ;
  if (Math.hypot(x - s.x, z - s.z) > 0.15) errs.push(`stand ${s.no}: x/z (${s.x}, ${s.z}) ≠ AIP DMS → (${x.toFixed(1)}, ${z.toFixed(1)})`);
}
if (NGO_STANDS.length !== 99) errs.push(`expected 99 AIP stands, found ${NGO_STANDS.length}`);
const st7 = NGO_STANDS.find(s => s.no === '7');
if (!st7 || Math.hypot(st7.x + 10, st7.z - 10) > 0.2) errs.push('frame anchor broken: AIP stand 7 must be at (−10, 10)');
const mars = (a, b) => (a.mars || []).includes(b.no) || (b.mars || []).includes(a.no);

// 2. conflicts
const era = Object.fromEntries(NGO_STANDS.map(s => [s.no, ngoStandEraBox(s)]));
// T13: fanned corner stands (#8, #18) have a rotated ERA — test the real rectangles (separating axis), not their bounds
const eraP = Object.fromEntries(NGO_STANDS.map(s => [s.no, ngoStandEraPoly(s)]));
const boxP = b => [[b.x1, b.z1], [b.x2, b.z1], [b.x2, b.z2], [b.x1, b.z2]];
const polyOv = (A, B) => { for (const P of [A, B]) for (let i = 0; i < P.length; i++) { const [x1, z1] = P[i], [x2, z2] = P[(i + 1) % P.length], l = Math.hypot(z2 - z1, x1 - x2), n = [(z2 - z1) / l, (x1 - x2) / l];
  const pa = A.map(p => p[0] * n[0] + p[1] * n[1]), pb = B.map(p => p[0] * n[0] + p[1] * n[1]); if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) <= 0.02) return false; } return true; };
const eraHit = (s, b) => s.fan ? polyOv(eraP[s.no], boxP(b)) : ov(era[s.no], b) > EPS;
const ofz = f => ngoSegBox(f, (f.ofz ?? f.width / 2) - f.width / 2);
const roads = NGO_ROADS.filter(r => r.kind !== 'crossing');
const isPierBridge = (b, rd) => /Centre Pier/.test(b.id) && /^R1 /.test(rd.id);
for (let i = 0; i < NGO_STANDS.length; i++) for (let j = i + 1; j < NGO_STANDS.length; j++) {
  const a = NGO_STANDS[i], b = NGO_STANDS[j];
  if (!mars(a, b) && ((a.fan || b.fan) ? polyOv(eraP[a.no], eraP[b.no]) : ov(era[a.no], era[b.no]) > EPS)) errs.push(`ERA overlap: stand ${a.no} × ${b.no}`);
}
for (const s of NGO_STANDS) {
  for (const t of NGO_TAXIWAYS) if (eraHit(s, ofz(t))) errs.push(`ERA stand ${s.no} inside ${t.id} OFZ`);
  for (const rd of NGO_ROADS) if (!(rd.throughStands || []).includes(s.no) && eraHit(s, ngoSegBox(rd))) errs.push(`ERA stand ${s.no} on road ${rd.id}`);
  for (const b of NGO_BUILDINGS) if (eraHit(s, b)) errs.push(`ERA stand ${s.no} inside building ${b.id}`);
}
for (const rd of roads) for (const t of NGO_TAXIWAYS) if (ov(ngoSegBox(rd), ofz(t)) > EPS) errs.push(`road ${rd.id} enters ${t.id} OFZ (only kind:'crossing' may)`);
for (const c of NGO_ROADS.filter(r => r.kind === 'crossing')) for (const t of NGO_TAXIWAYS.filter(t => t.kind !== 'taxilane')) if (ov(ngoSegBox(c), ofz(t)) > EPS) errs.push(`crossing ${c.id} enters ${t.id} (crossings only over apron taxilanes)`);
for (const b of NGO_BUILDINGS) {
  for (const rd of NGO_ROADS) if (!isPierBridge(b, rd) && ov(b, ngoSegBox(rd)) > EPS) errs.push(`building ${b.id} on road ${rd.id}`);
  for (const t of NGO_TAXIWAYS) if (ov(b, ofz(t)) > EPS) errs.push(`building ${b.id} inside ${t.id} OFZ`);
}
for (let i = 0; i < NGO_BUILDINGS.length; i++) for (let j = i + 1; j < NGO_BUILDINGS.length; j++) if (ov(NGO_BUILDINGS[i], NGO_BUILDINGS[j]) > EPS) errs.push(`buildings overlap: ${NGO_BUILDINGS[i].id} × ${NGO_BUILDINGS[j].id}`);

// 3. the 3D app must actually use the layout
if (!dataOnly) {
  const { A3D_SPOTS, A3D_OBSTACLES } = await import('../src/data/airports.js');
  const { getSpotEraPolygon } = await import('../src/three3d/TurnaroundScene3D.js');
  for (const [id, no] of Object.entries(L.NGO_INTERACTIVE_STANDS)) {
    const sp = A3D_SPOTS.find(s => s.id === id), st = NGO_STANDS.find(s => s.no === no);
    if (!sp) { errs.push(`A3D_SPOTS ${id} missing`); continue; }
    if (Math.hypot(sp.cx - st.x, sp.cz - st.z) > 0.5) errs.push(`A3D_SPOTS ${id} (Spot ${no}) at (${sp.cx}, ${sp.cz}) ≠ AIP stand (${st.x}, ${st.z})`);
    if ((sp.heading ?? '+z') !== st.heading) errs.push(`A3D_SPOTS ${id} heading ${sp.heading ?? '+z'} ≠ AIP stand ${st.heading}`);
    const poly = getSpotEraPolygon(sp), bb = { x1: Math.min(...poly.map(p => p[0])), x2: Math.max(...poly.map(p => p[0])), z1: Math.min(...poly.map(p => p[1])), z2: Math.max(...poly.map(p => p[1])) };
    for (const t of NGO_TAXIWAYS) if (ov(bb, ofz(t)) > EPS) errs.push(`interactive Spot ${no} ERA inside ${t.id} OFZ`);
    for (const rd of NGO_ROADS) if (!(rd.throughStands || []).includes(no) && ov(bb, ngoSegBox(rd)) > EPS) errs.push(`interactive Spot ${no} ERA on road ${rd.id}`);
    for (const b of NGO_BUILDINGS) if (ov(bb, b) > EPS) errs.push(`interactive Spot ${no} ERA inside building ${b.id}`);
    for (const o of NGO_STANDS) if (o.no !== no && !mars(o, st) && (o.fan ? polyOv(boxP(bb), eraP[o.no]) : ov(bb, era[o.no]) > EPS)) errs.push(`interactive Spot ${no} ERA overlaps stand ${o.no}`);
  }
  const scene = fs.readFileSync(new URL('../src/three3d/AirportScene3D.js', import.meta.url), 'utf8');
  if (!/from ['"]\.\.\/data\/ngoLayout\.js['"]/.test(scene)) errs.push('AirportScene3D.js does not import ../data/ngoLayout.js');
  const legacy = scene.match(/\[\s*-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?\s*,\s*'\d{1,3}[A-Z]?'/g) || [];
  if (legacy.length) errs.push(`AirportScene3D.js still hard-codes ${legacy.length} stand marks (e.g. ${legacy[0]}) — draw them from NGO_STANDS`);
  if (/-580\b/.test(scene)) errs.push('AirportScene3D.js still uses the old runway z = −580 — use NGO_FRAME.RWY_Z');
  for (const o of A3D_OBSTACLES) for (const t of NGO_TAXIWAYS) if (ov(o, ofz(t)) > EPS) errs.push(`A3D_OBSTACLES ${o.id} inside ${t.id} OFZ`);
}
const codes = NGO_STANDS.reduce((m, s) => (m[s.maxCode] = (m[s.maxCode] || 0) + 1, m), {});
console.log(`NGO layout: ${NGO_STANDS.length} stands (${Object.entries(codes).map(([k, v]) => k + ':' + v).join(' ')}), ${NGO_TAXIWAYS.length} runway/taxiway/taxilane, ${NGO_ROADS.length} roads, ${NGO_BUILDINGS.length} buildings; verify-flagged: ${NGO_STANDS.filter(s => s.verify).length}`);
if (errs.length) { console.error(`✗ ${errs.length} problem(s):\n  - ` + [...new Set(errs)].join('\n  - ')); process.exit(1); }
console.log(dataOnly ? '✓ data OK (AIP fidelity + 0 conflicts)' : '✓ NGO layout OK — data + 3D scene');
