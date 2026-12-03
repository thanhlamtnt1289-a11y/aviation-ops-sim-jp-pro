// T10–T12 gate — operations layout (dolly pools, GSE quick points, road graph). Run: node scripts/check_ngo_ops.mjs
import { NGO_STANDS, NGO_TAXIWAYS, NGO_ROADS, NGO_BUILDINGS, ngoStandEraBox, ngoSegBox } from '../src/data/ngoLayout.js';
import { NGO_DOLLY_POOLS, NGO_GSE_QUICK_POINTS, buildNgoRoadGraph } from '../src/data/ngoOpsLayout.js';
// runtime shim: Node ≥ 20 or Apple JavaScriptCore (jsc -m), so scripts/check_all.sh works on a Mac without node
const RT = globalThis.process?.versions?.node ? 'node' : 'jsc';
const _fs = RT === 'node' ? await import('node:fs') : null;
const readText = p => { try { return _fs ? _fs.readFileSync(p, 'utf8') : globalThis.readFile(p); } catch { return null; } };
const ARGS = RT === 'node' ? process.argv.slice(2) : [...(globalThis.scriptArgs || globalThis.arguments || [])];
const log = (...a) => (globalThis.console?.log ?? globalThis.print)(...a);
const fail = msg => { (globalThis.console?.error ?? globalThis.print)(msg); if (RT === 'node') process.exit(1); throw new Error('CHECK FAILED'); };
const errs = [];
const ov = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.z2, b.z2) - Math.max(a.z1, b.z1));
const ofz = f => ngoSegBox(f, (f.ofz ?? f.width / 2) - f.width / 2);
const inBox = (x, z, b, pad = 0) => x >= b.x1 - pad && x <= b.x2 + pad && z >= b.z1 - pad && z <= b.z2 + pad;
for (const p of NGO_DOLLY_POOLS) {
  for (const s of NGO_STANDS) if (ov(p, ngoStandEraBox(s)) > 0.5) errs.push(`pool ${p.id} overlaps stand ${s.no} ERA`);
  for (const b of NGO_BUILDINGS) if (ov(p, b) > 0.5) errs.push(`pool ${p.id} overlaps building ${b.id}`);
  for (const t of NGO_TAXIWAYS) if (ov(p, ofz(t)) > 0.5) errs.push(`pool ${p.id} inside ${t.id} OFZ`);
  for (const r of NGO_ROADS) if (ov(p, ngoSegBox(r)) > 0.5) errs.push(`pool ${p.id} on road ${r.id}`);
  const len = p.axis === 'z' ? p.z2 - p.z1 : p.x2 - p.x1, wid = p.axis === 'z' ? p.x2 - p.x1 : p.z2 - p.z1;
  if (wid < 7) errs.push(`pool ${p.id} narrower than a dolly train lane (${wid} m)`);
  if (Math.floor(len / 28) * Math.max(1, Math.floor(wid / 8)) < p.cap) errs.push(`pool ${p.id} cannot hold cap=${p.cap} trains of 3 (28 m each)`);
}
for (const q of NGO_GSE_QUICK_POINTS) {
  if (!NGO_ROADS.some(r => r.kind === 'road' && inBox(q.x, q.z, ngoSegBox(r)))) errs.push(`quick point ${q.id} is not on a road`);
  for (const s of NGO_STANDS) if (inBox(q.x, q.z, ngoStandEraBox(s), 3)) errs.push(`quick point ${q.id} within 3 m of stand ${s.no} ERA`);
}
const g = buildNgoRoadGraph();
// connectivity: every road node reachable from R1 west end
const start = [...g.values()].sort((a, b) => a.x - b.x).find(n => Math.abs(n.z - 50) < 1);
const seen = new Set([start.k]); const q = [start];
while (q.length) { const n = q.pop(); for (const e of n.edges) if (!seen.has(e.to)) { seen.add(e.to); q.push(g.get(e.to)); } }
const lonely = [...g.values()].filter(n => !seen.has(n.k));
if (lonely.length) errs.push(`${lonely.length} road-graph nodes unreachable from R1 (e.g. ${lonely.slice(0, 3).map(n => n.k).join(' ; ')})`);
log(`ops layout: ${NGO_DOLLY_POOLS.length} dolly pools, ${NGO_GSE_QUICK_POINTS.length} quick points, road graph ${g.size} nodes / ${[...g.values()].reduce((s, n) => s + n.edges.length, 0) / 2} edges`);
if (errs.length) fail('✗ ' + errs.length + ' problem(s):\n  - ' + errs.join('\n  - '));
log('✓ NGO ops layout OK');
