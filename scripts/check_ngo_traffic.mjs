// T11 gate — airport traffic simulation. Run: node scripts/check_ngo_traffic.mjs [minutes=30]
// Contract (T11): src/sim/ngoTraffic.js exports createNgoTraffic({ seed, level }) → { step(dt), agents() }.
// agents(): [{ id, kind:'aircraft'|'vehicle', type, x, z, yaw, length, width, speed (m/s), state,
//              stand?: '7' (stand it is parked at / servicing), towing?: n carts, coupledTo?: id, lane?: road id }]
// state for aircraft: 'parked'|'pushback'|'taxi'|'hold'|'takeoff'|'landing'|'rollout'
// state for vehicles: 'drive'|'wait'|'servicing'|'parked'
import { NGO_FRAME, NGO_STANDS, NGO_TAXIWAYS, NGO_ROADS, NGO_BUILDINGS, NGO_TRAFFIC_RULES, ngoStand, ngoStandEraBox, ngoSegBox } from '../src/data/ngoLayout.js';
import { NGO_DOLLY_POOLS, NGO_RAPID_EXITS, NGO_CROSSOVERS, distToSeg } from '../src/data/ngoOpsLayout.js';
import { createNgoTraffic } from '../src/sim/ngoTraffic.js';
// runtime shim: Node ≥ 20 or Apple JavaScriptCore (jsc -m), so scripts/check_all.sh works on a Mac without node
const RT = globalThis.process?.versions?.node ? 'node' : 'jsc';
const _fs = RT === 'node' ? await import('node:fs') : null;
const readText = p => { try { return _fs ? _fs.readFileSync(p, 'utf8') : globalThis.readFile(p); } catch { return null; } };
const ARGS = RT === 'node' ? process.argv.slice(2) : [...(globalThis.scriptArgs || globalThis.arguments || [])];
const log = (...a) => (globalThis.console?.log ?? globalThis.print)(...a);
const fail = msg => { (globalThis.console?.error ?? globalThis.print)(msg); if (RT === 'node') process.exit(1); throw new Error('CHECK FAILED'); };
const MIN = +(ARGS[0] || 30), DT = 0.25, LEVEL = ARGS[1] || 'peak';
const inBox = (x, z, b, pad = 0) => x >= b.x1 - pad && x <= b.x2 + pad && z >= b.z1 - pad && z <= b.z2 + pad;
const pave = [...NGO_TAXIWAYS.map(t => ngoSegBox(t))];
const onAircraftPavement = (x, z) => pave.some(b => inBox(x, z, b, 1)) ||
  NGO_RAPID_EXITS.some(e => distToSeg(x, z, e.a, e.b) <= e.width / 2 + 1) || NGO_CROSSOVERS.some(e => distToSeg(x, z, e.a, e.b) <= e.width / 2 + 1);
// aircraft taxi ON the yellow centre line (not keep-left like cars): every centre line an aircraft may follow
const CL = [...NGO_TAXIWAYS.filter(t => t.kind !== 'runway').map(t => ({ a: t.cl[0], b: t.cl[1] })), ...NGO_RAPID_EXITS, ...NGO_CROSSOVERS].map(e => ({ a: e.a, b: e.b }));
const clDist = (x, z) => Math.min(...CL.map(e => distToSeg(x, z, e.a, e.b)));
const roads = NGO_ROADS.map(r => ({ ...r, box: ngoSegBox(r) }));
const crossings = roads.filter(r => r.kind === 'crossing');
const obb = a => { const c = Math.cos(a.yaw), s = Math.sin(a.yaw), hl = a.length / 2, hw = a.width / 2;
  return [[hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw]].map(([u, v]) => [a.x + u * c - v * s, a.z + u * s + v * c]); };
const sepAxisOverlap = (P, Q, buf = 0) => { for (const poly of [P, Q]) for (let i = 0; i < 4; i++) {
  const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % 4], nx = z1 - z2, nz = x2 - x1, L = Math.hypot(nx, nz);
  const pr = p => p.map(([x, z]) => (x * nx + z * nz) / L); const a = pr(P), b = pr(Q);
  if (Math.max(...a) + buf < Math.min(...b) || Math.max(...b) + buf < Math.min(...a)) return false; } return true; };
const errs = new Map(); const bad = (k, msg) => { if (!errs.has(k)) errs.set(k, { n: 0, msg }); errs.get(k).n++; };
const sim = createNgoTraffic({ seed: 1, level: LEVEL });
let samples = 0, sumMovingVeh = 0, sumMovingAc = 0, sumParkedAc = 0, maxRwy = 0;
const runwayBox = ngoSegBox(NGO_TAXIWAYS.find(t => t.kind === 'runway'));
for (let t = 0; t < MIN * 60; t += DT) {
  sim.step(DT); if (Math.round(t / DT) % 4) continue; samples++;
  const A = sim.agents(); const ac = A.filter(a => a.kind === 'aircraft'), veh = A.filter(a => a.kind === 'vehicle');
  const occupied = new Set(ac.filter(a => a.state === 'parked' && a.stand).map(a => a.stand));
  sumMovingVeh += veh.filter(v => v.speed > 0.3).length; sumMovingAc += ac.filter(a => a.speed > 0.3).length; sumParkedAc += occupied.size;
  maxRwy = Math.max(maxRwy, ac.filter(a => inBox(a.x, a.z, runwayBox, 40) && a.state !== 'parked').length);
  for (const a of ac) {
    if (a.state === 'parked' || a.state === 'pushback') { const st = ngoStand(a.stand); if (!st || !inBox(a.x, a.z, ngoStandEraBox(st), 2)) bad('acStand' + a.id, `aircraft ${a.id} ${a.state} outside its stand ERA`); }
    else if (!['landing', 'takeoff'].includes(a.state) || a.z > NGO_FRAME.RWY_Z + 40)
      if (!onAircraftPavement(a.x, a.z) && !(a.stand && inBox(a.x, a.z, ngoStandEraBox(ngoStand(a.stand)), 2))) bad('acOff' + a.id, `aircraft ${a.id} (${a.state}) left taxiway/taxilane pavement at (${a.x.toFixed(0)}, ${a.z.toFixed(0)})`);
    if (['taxi', 'hold'].includes(a.state) && !(a.stand && inBox(a.x, a.z, ngoStandEraBox(ngoStand(a.stand)), 30)) && clDist(a.x, a.z) > 2.5)
      bad('acCl' + a.id, `aircraft ${a.id} taxiing ${clDist(a.x, a.z).toFixed(1)} m off the yellow centre line (max 2.5 m)`);
  }
  for (let i = 0; i < ac.length; i++) for (let j = i + 1; j < ac.length; j++) {
    const a = ac[i], b = ac[j]; if (a.state === 'parked' && b.state === 'parked') continue;
    if (sepAxisOverlap(obb(a), obb(b), 15)) bad(`acSep${a.id}|${b.id}`, `aircraft ${a.id} & ${b.id} closer than 15 m wingtip/nose-tail buffer (${a.state}/${b.state})`);
  }
  for (const v of veh) {
    const onRoad = roads.some(r => inBox(v.x, v.z, r.box, 0.5)), inPool = NGO_DOLLY_POOLS.some(p => inBox(v.x, v.z, p, 0.5));
    const svc = v.state === 'servicing' && v.stand && inBox(v.x, v.z, ngoStandEraBox(ngoStand(v.stand)), 25);
    if (!onRoad && !inPool && !svc) bad('vOff' + v.id, `vehicle ${v.id} (${v.type}, ${v.state}) off roads/pools at (${v.x.toFixed(0)}, ${v.z.toFixed(0)})`);
    if (!svc) for (const s of NGO_STANDS) if (occupied.has(s.no) && inBox(v.x, v.z, ngoStandEraBox(s), -1) && v.stand !== s.no) bad(`vEra${v.id}${s.no}`, `vehicle ${v.id} inside occupied stand ${s.no} ERA`);
    for (const b of NGO_BUILDINGS) if (inBox(v.x, v.z, b, -0.5) && !/Centre Pier/.test(b.id)) bad('vBld' + v.id, `vehicle ${v.id} inside building ${b.id}`);
    const lim = (v.towing ? NGO_TRAFFIC_RULES.speedKmh.towingCarts : NGO_TRAFFIC_RULES.speedKmh.gseLanes) / 3.6;
    if (v.speed > lim * 1.1) bad('vSpd' + v.id, `vehicle ${v.id} ${(v.speed * 3.6).toFixed(0)} km/h > ${(lim * 3.6).toFixed(0)}`);
    if ((v.towing || 0) > NGO_TRAFFIC_RULES.maxTowedCarts) bad('vTow' + v.id, `vehicle ${v.id} tows ${v.towing} > ${NGO_TRAFFIC_RULES.maxTowedCarts}`);
    const cr = crossings.find(r => inBox(v.x, v.z, r.box, 0.5));
    if (cr) {
      if (cr.throughStands && cr.throughStands.some(no => occupied.has(no))) bad('vE34' + v.id + cr.id, `vehicle ${v.id} on "${cr.id}" while a through-stand is occupied`);
      if (ac.some(a => a.speed > 0.5 && Math.hypot(a.x - v.x, a.z - v.z) < NGO_TRAFFIC_RULES.serviceLane.minDistanceBehindMovingAircraftM)) bad('vCr' + v.id, `vehicle ${v.id} on a service-lane crossing with a moving aircraft < 100 m away`);
    }
  }
  for (let i = 0; i < veh.length; i++) for (let j = i + 1; j < veh.length; j++) {
    const a = veh[i], b = veh[j]; if (a.coupledTo === b.id || b.coupledTo === a.id) continue;
    if (sepAxisOverlap(obb(a), obb(b), 0)) bad(`vv${a.id}|${b.id}`, `vehicles ${a.id} & ${b.id} overlap`);
  }
  for (const v of veh) for (const a of ac) {
    if (v.state === 'servicing' && v.stand === a.stand && a.state === 'parked') continue;
    if (sepAxisOverlap(obb(v), obb(a), 0)) bad(`va${v.id}|${a.id}`, `vehicle ${v.id} overlaps aircraft ${a.id} (${a.state})`);
  }
}
const avgV = sumMovingVeh / samples, avgA = sumMovingAc / samples, avgP = sumParkedAc / samples;
if (maxRwy > 1) bad('rwy', `runway occupied by ${maxRwy} aircraft at once`);
if (LEVEL === 'peak') {
  if (avgV < 25) bad('busyV', `peak traffic too thin: ${avgV.toFixed(1)} moving vehicles on average (need ≥ 25)`);
  if (avgA < 4) bad('busyA', `peak traffic too thin: ${avgA.toFixed(1)} moving aircraft on average (need ≥ 4)`);
  if (avgP < 25) bad('busyP', `peak too few parked aircraft: ${avgP.toFixed(1)} (need ≥ 25)`);
}
log(`traffic ${LEVEL}: ${MIN} sim-min, ${samples} samples · avg moving vehicles ${avgV.toFixed(1)}, moving aircraft ${avgA.toFixed(1)}, parked ${avgP.toFixed(1)}, max on runway ${maxRwy}`);
if (errs.size) fail(`✗ ${errs.size} distinct problem(s):\n  - ` + [...errs.values()].slice(0, 40).map(e => `${e.msg} (×${e.n})`).join('\n  - '));
log('✓ NGO traffic OK');
