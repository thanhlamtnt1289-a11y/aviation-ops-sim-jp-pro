// T11 gate — airport traffic simulation. Run: node scripts/check_ngo_traffic.mjs [minutes=30]
// Contract (T11): src/sim/ngoTraffic.js exports createNgoTraffic({ seed, level }) → { step(dt), agents() }.
// agents(): [{ id, kind:'aircraft'|'vehicle', type, x, z, yaw, length, width, speed (m/s), state,
//              stand?: '7' (stand it is parked at / servicing), towing?: n carts, coupledTo?: id, lane?: road id }]
// state for aircraft: 'parked'|'pushback'|'taxi'|'hold'|'takeoff'|'landing'|'rollout'
// state for vehicles: 'drive'|'wait'|'servicing'|'parked'
// T11 round 2 (lifecycle, after Claude's review of PR #27): in MIN sim-minutes the airport must actually WORK —
//   • arrivals complete  landing → … → parked on a stand, departures complete  parked → pushback → … → takeoff
//     (peak ≥ 4 + 4, normal ≥ 2 + 2 per 30 min, scaled by MIN) — and the airport never freezes: EVERY 30-min window
//     (after the first 10 min) has ≥ half of that (round 3: Claude found a permanent freeze after ~60 min)
//   • no deadlock: no aircraft stopped in taxi/hold > 6 min, no vehicle in 'wait' > 5 min
//   • no teleport: an agent moves ≤ max(speed)·dt + 0.5 m per step; aircraft appear only in 'landing' and vanish only
//     after 'takeoff'; vehicles appear / vanish only standing still in a dolly pool or at a road end
//   • nothing slides sideways: moving agents travel within 25° of their yaw (or yaw + 180° when reversing / pushback)
//   • turnaround order on every stand that receives an arrival: service vehicles start ≥ 30 s after the aircraft parks,
//     the pushback tug is the last to arrive, and every other service vehicle has left before the pushback starts
import { NGO_FRAME, NGO_STANDS, NGO_TAXIWAYS, NGO_ROADS, NGO_BUILDINGS, NGO_TRAFFIC_RULES, ngoStand, ngoStandEraBox, ngoStandFwd, ngoSegBox } from '../src/data/ngoLayout.js';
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
const onAircraftPavement = (x, z) => pave.some(b => inBox(x, z, b, 1)) || LEADIN.some(e => distToSeg(x, z, e.a, e.b) <= 12.5) ||
  NGO_RAPID_EXITS.some(e => distToSeg(x, z, e.a, e.b) <= e.width / 2 + 1) || NGO_CROSSOVERS.some(e => distToSeg(x, z, e.a, e.b) <= e.width / 2 + 1);
// aircraft taxi ON the yellow centre line (not keep-left like cars): every centre line an aircraft may follow
// T11 round 2 (Antigravity's question, PR #27): every stand's LEAD-IN — from the stand checkpoint straight back (−heading)
// to the first taxilane / taxiway centre line it meets — is aircraft pavement and a centre line to follow.
// lead-in = ray from the stop position straight back along −ngoStandFwd(st) (T13: ≈45° for the fan stands #8, #18)
// to the first taxilane / taxiway centre line it meets
const twyCl = NGO_TAXIWAYS.filter(t => t.kind !== 'runway');
const LEADIN = NGO_STANDS.map(st => {
  const [fx, fz] = ngoStandFwd(st), ox = st.x, oz = st.z, dx = -fx, dz = -fz; let best = null;
  for (const t of twyCl) {
    const [[ax, az], [bx, bz]] = t.cl, ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
    const d = ((ax - ox) * ez - (az - oz) * ex) / den, u = ((ax - ox) * dz - (az - oz) * dx) / den;
    if (d > 0 && u >= -0.01 && u <= 1.01 && (!best || d < best.d)) best = { d, end: [ox + dx * d, oz + dz * d] };
  }
  return best && best.d < 260 ? { no: st.no, a: [st.x + fx * NGO_FRAME.noseAheadOfCheckpoint, st.z + fz * NGO_FRAME.noseAheadOfCheckpoint], b: best.end } : null;
}).filter(Boolean);
const CL = [...twyCl.map(t => ({ a: t.cl[0], b: t.cl[1] })), ...NGO_RAPID_EXITS, ...NGO_CROSSOVERS, ...LEADIN].map(e => ({ a: e.a, b: e.b }));
// painted junction fillets: within 45 m of a point where two centre lines meet, a curve may cut the corner (≤ 13 m off either line)
const segX = (p, q) => { const [[x1, z1], [x2, z2]] = [p.a, p.b], [[x3, z3], [x4, z4]] = [q.a, q.b], d = (x1 - x2) * (z3 - z4) - (z1 - z2) * (x3 - x4); if (Math.abs(d) < 1e-9) return null;
  const t = ((x1 - x3) * (z3 - z4) - (z1 - z3) * (x3 - x4)) / d, u = -((x1 - x2) * (z1 - z3) - (z1 - z2) * (x1 - x3)) / d; return t >= -0.02 && t <= 1.02 && u >= -0.02 && u <= 1.02 ? [x1 + t * (x2 - x1), z1 + t * (z2 - z1)] : null; };
const JUNC = []; for (let i = 0; i < CL.length; i++) for (let j = i + 1; j < CL.length; j++) { const p = segX(CL[i], CL[j]); if (p) JUNC.push(p); }
const clDistRaw = (x, z) => Math.min(...CL.map(e => distToSeg(x, z, e.a, e.b)));
const clDist = (x, z) => { const d = clDistRaw(x, z); return JUNC.some(([jx, jz]) => Math.hypot(x - jx, z - jz) < 45) ? Math.max(0, d - 10.5) : d; };
const roads = NGO_ROADS.map(r => ({ ...r, box: ngoSegBox(r) }));
const crossings = roads.filter(r => r.kind === 'crossing');
const obb = a => { const c = Math.cos(a.yaw), s = Math.sin(a.yaw), hl = a.length / 2, hw = a.width / 2;
  return [[hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw]].map(([u, v]) => [a.x + u * c - v * s, a.z + u * s + v * c]); };
const sepAxisOverlap = (P, Q, buf = 0) => { for (const poly of [P, Q]) for (let i = 0; i < 4; i++) {
  const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % 4], nx = z1 - z2, nz = x2 - x1, L = Math.hypot(nx, nz);
  const pr = p => p.map(([x, z]) => (x * nx + z * nz) / L); const a = pr(P), b = pr(Q);
  if (Math.max(...a) + buf < Math.min(...b) || Math.max(...b) + buf < Math.min(...a)) return false; } return true; };
const errs = new Map(); const bad = (k, msg) => { if (!errs.has(k)) errs.set(k, { n: 0, msg }); errs.get(k).n++; };
const scaleN = n => Math.max(1, Math.round(n * MIN / 30));
const NEED = LEVEL === 'peak' ? 4 : LEVEL === 'normal' ? 2 : 0;
const roadEnds = NGO_ROADS.flatMap(r => r.cl);
const nearRoadEnd = (x, z) => roadEnds.some(([ex, ez]) => Math.hypot(x - ex, z - ez) < 6);
const inPool = (x, z) => NGO_DOLLY_POOLS.some(p => inBox(x, z, p, 0.5));
const EV = { arr: [], dep: [] };
const L = { prev: new Map(), seq: new Map(), stopT: new Map(), waitT: new Map(), parkT: new Map(), pushT: new Map(), svc: new Map(), arrived: new Set() };
const angDiff = (a, b) => { const d = Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); return d; };
function lifeStep(t, A) {
  const cur = new Map(A.map(a => [a.id, a]));
  for (const a of A) {
    const p = L.prev.get(a.id);
    // spawn rules
    if (!p && t > DT * 1.5) {
      if (a.kind === 'aircraft' && a.state !== 'landing') bad('spawnA' + a.id, `aircraft ${a.id} appeared in state '${a.state}' (only 'landing' aircraft may appear)`);
      if (a.kind === 'vehicle' && !(a.speed < 0.3 && (inPool(a.x, a.z) || nearRoadEnd(a.x, a.z)))) bad('spawnV' + a.id, `vehicle ${a.id} (${a.type}) appeared at (${a.x.toFixed(0)}, ${a.z.toFixed(0)}) — only standing still in a dolly pool or at a road end`);
    }
    if (p) {
      const d = Math.hypot(a.x - p.x, a.z - p.z), allow = Math.max(a.speed, p.speed) * DT + 0.5;
      if (d > allow) bad('jump' + a.kind + a.type + p.state + a.state, `${a.kind} ${a.type} ${p.state}→${a.state} jumped ${d.toFixed(1)} m in one step (max ${allow.toFixed(1)})`);
      if (d > 0.3 && a.speed > 1) { const mv = Math.atan2(a.z - p.z, a.x - p.x), fw = angDiff(mv, a.yaw), bw = angDiff(mv, a.yaw + Math.PI);
        if (Math.min(fw, bw) > 25 * Math.PI / 180) bad('side' + a.kind + a.type + a.state, `${a.kind} ${a.type} (${a.state}) moves ${(Math.min(fw, bw) * 57.3).toFixed(0)}° off its yaw — sliding sideways`); }
    }
    // state sequence
    const sq = L.seq.get(a.id) || []; if (sq[sq.length - 1] !== a.state) { sq.push(a.state); L.seq.set(a.id, sq);
      if (a.kind === 'aircraft' && a.state === 'parked' && sq.includes('landing')) EV.arr.push(t);
      if (a.kind === 'aircraft' && a.state === 'takeoff' && sq.includes('pushback')) EV.dep.push(t); }
    if (a.kind === 'aircraft') {
      const stopped = a.speed < 0.3 && (a.state === 'taxi' || a.state === 'hold');
      if (stopped) { const t0 = L.stopT.get(a.id) ?? t; L.stopT.set(a.id, t0); if (t - t0 > 360) bad('dead' + a.id, `aircraft ${a.id} stopped in ${a.state} for > 6 min (deadlock)`); } else L.stopT.delete(a.id);
      if (a.state === 'parked' && a.stand) { const st = ngoStand(a.stand); if (st) { const [fx, fz] = ngoStandFwd(st); if (angDiff(a.yaw, Math.atan2(fz, fx)) > 5 * Math.PI / 180) bad('pyaw' + a.stand, `aircraft parked on stand ${a.stand}${st.fan ? ' (fan ≈45°)' : ''} with yaw ${(a.yaw * 57.3).toFixed(0)}° ≠ stand ${(Math.atan2(fz, fx) * 57.3).toFixed(0)}°`); } }
      if (a.state === 'parked' && a.stand && sq.includes('landing') && !L.parkT.has(a.id)) { L.parkT.set(a.id, { t, stand: a.stand }); L.arrived.add(a.stand); }
      if (a.state === 'pushback' && a.stand && p && p.state !== 'pushback') { const arr = L.pushT.get(a.stand) || []; arr.push(t); L.pushT.set(a.stand, arr); }   // every pushback, per stand (stands are reused)
    } else {
      if (a.state === 'wait') { const t0 = L.waitT.get(a.id) ?? t; L.waitT.set(a.id, t0); if (t - t0 > 300) bad('vdead' + a.id, `vehicle ${a.id} (${a.type}) waiting > 5 min (deadlock)`); } else L.waitT.delete(a.id);
      if (a.state === 'servicing' && a.stand) {          // one record per continuous service visit (a stand serves many turnarounds)
        const recs = L.svc.get(a.stand) || []; const open = recs.find(r => r.id === a.id && t - r.last <= 5);
        if (open) open.last = t; else recs.push({ id: a.id, type: a.type, first: t, last: t }); L.svc.set(a.stand, recs); }
    }
  }
  for (const [id, p] of L.prev) if (!cur.has(id)) {
    if (p.kind === 'aircraft' && p.state !== 'takeoff') bad('vanA' + id, `aircraft ${id} vanished in state '${p.state}' (only after 'takeoff')`);
    if (p.kind === 'vehicle' && !(p.speed < 0.3 && (inPool(p.x, p.z) || nearRoadEnd(p.x, p.z)))) bad('vanV' + id, `vehicle ${id} (${p.type}) vanished at (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`);
  }
  L.prev = cur;
}
const sim = createNgoTraffic({ seed: 1, level: LEVEL });
let samples = 0, sumMovingVeh = 0, sumMovingAc = 0, sumParkedAc = 0, maxRwy = 0;
const runwayBox = ngoSegBox(NGO_TAXIWAYS.find(t => t.kind === 'runway'));
for (let t = 0; t < MIN * 60; t += DT) {
  sim.step(DT); lifeStep(t, sim.agents());
  if (Math.round(t / DT) % 4) continue; samples++;
  const A = sim.agents(); const ac = A.filter(a => a.kind === 'aircraft'), veh = A.filter(a => a.kind === 'vehicle');
  const occupied = new Set(ac.filter(a => a.state === 'parked' && a.stand).map(a => a.stand));
  sumMovingVeh += veh.filter(v => v.speed > 0.3).length; sumMovingAc += ac.filter(a => a.speed > 0.3).length; sumParkedAc += occupied.size;
  maxRwy = Math.max(maxRwy, ac.filter(a => inBox(a.x, a.z, runwayBox, 40) && a.state !== 'parked').length);
  for (const a of ac) {
    if (a.state === 'parked' || a.state === 'pushback') { const st = ngoStand(a.stand); if (!st || !inBox(a.x, a.z, ngoStandEraBox(st), 2)) bad('acStand' + a.id, `aircraft ${a.id} ${a.state} outside its stand ERA`); }
    else if (!['landing', 'takeoff'].includes(a.state) || a.z > NGO_FRAME.RWY_Z + 40)
      if (!onAircraftPavement(a.x, a.z) && !(a.stand && inBox(a.x, a.z, ngoStandEraBox(ngoStand(a.stand)), 2))) bad('acOff' + a.id, `aircraft ${a.id} (${a.state}) left taxiway/taxilane pavement at (${a.x.toFixed(0)}, ${a.z.toFixed(0)})`);
    if (['taxi', 'hold'].includes(a.state) && !(a.stand && inBox(a.x, a.z, ngoStandEraBox(ngoStand(a.stand)), 30)) && clDist(a.x, a.z) > 2.5)
      bad('acCl' + a.id, `aircraft ${a.id} taxiing ${clDistRaw(a.x, a.z).toFixed(1)} m off the yellow centre line (max 2.5 m; 13 m inside a junction fillet)`);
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
const seqs = [...L.seq.entries()].filter(([id]) => true);
const hasOrder = (sq, ...st) => { let i = 0; for (const x of sq) if (x === st[i]) i++; return i === st.length; };
const arrivals = seqs.filter(([, sq]) => hasOrder(sq, 'landing', 'rollout', 'taxi', 'parked')).length;
const departures = seqs.filter(([, sq]) => hasOrder(sq, 'parked', 'pushback', 'taxi', 'takeoff')).length;
if (NEED && arrivals < scaleN(NEED)) bad('arr', `only ${arrivals} complete arrival(s) landing → rollout → taxi → parked in ${MIN} min (need ≥ ${scaleN(NEED)})`);
if (NEED && departures < scaleN(NEED)) bad('dep', `only ${departures} complete departure(s) parked → pushback → taxi → takeoff in ${MIN} min (need ≥ ${scaleN(NEED)})`);
if (NEED && MIN >= 40) {                 // liveness in every 30-min window (no freeze later in the run)
  const half = Math.ceil(NEED / 2);
  for (let w0 = 600; w0 + 1800 <= MIN * 60 + 1e-6; w0 += 900) {
    const na = EV.arr.filter(t => t >= w0 && t < w0 + 1800).length, nd = EV.dep.filter(t => t >= w0 && t < w0 + 1800).length;
    if (na < half || nd < half) bad('freeze' + w0, `airport froze: only ${na} arrival(s) / ${nd} departure(s) between minute ${w0 / 60} and ${(w0 + 1800) / 60} (need ≥ ${half} each)`);
  }
}
// turnaround order — judged per turnaround: window = [this arrival parks, next arrival parks on the same stand)
for (const [id, pk] of L.parkT) {
  const nextPark = Math.min(...[...L.parkT.values()].filter(q => q.stand === pk.stand && q.t > pk.t).map(q => q.t), Infinity);
  const recs = (L.svc.get(pk.stand) || []).filter(v => v.first < nextPark && v.last >= pk.t);
  if (!recs.length) { bad('nosvc' + pk.stand, `stand ${pk.stand}: arrival ${id} parked but no service vehicle came`); continue; }
  const tp = (L.pushT.get(pk.stand) || []).find(x => x > pk.t && x < nextPark);
  const tug = recs.filter(v => v.type === 'pushback'), others = recs.filter(v => v.type !== 'pushback');
  if (new Set(others.map(v => v.id)).size < 4) bad('fewsvc' + pk.stand, `stand ${pk.stand}: only ${new Set(others.map(v => v.id)).size} service vehicle(s) for arrival ${id} (need ≥ 4 besides the pushback tug)`);
  for (const v of recs) if (v.first < pk.t + 30) bad('early' + pk.stand + v.type, `stand ${pk.stand}: ${v.type} started servicing ${(v.first - pk.t).toFixed(0)} s after arrival ${id} parked (≥ 30 s: chocks / beacon off first)`);
  if (tug.length && others.length && Math.min(...tug.map(v => v.first)) < Math.max(...others.map(v => v.first))) bad('tugfirst' + pk.stand, `stand ${pk.stand}: pushback tug arrived before the other service vehicles (arrival ${id})`);
  if (tp !== undefined) for (const v of others) if (v.last >= tp) bad('late' + pk.stand + v.type, `stand ${pk.stand}: ${v.type} still servicing when ${id}'s pushback started`);
}
if (LEVEL === 'peak') {
  if (avgV < 25) bad('busyV', `peak traffic too thin: ${avgV.toFixed(1)} moving vehicles on average (need ≥ 25)`);
  if (avgA < 4) bad('busyA', `peak traffic too thin: ${avgA.toFixed(1)} moving aircraft on average (need ≥ 4)`);
  if (avgP < 25) bad('busyP', `peak too few parked aircraft: ${avgP.toFixed(1)} (need ≥ 25)`);
}
log(`traffic ${LEVEL}: ${MIN} sim-min, ${samples} samples · avg moving vehicles ${avgV.toFixed(1)}, moving aircraft ${avgA.toFixed(1)}, parked ${avgP.toFixed(1)}, max on runway ${maxRwy} · arrivals ${arrivals}, departures ${departures}`);
if (errs.size) fail(`✗ ${errs.size} distinct problem(s):\n  - ` + [...errs.values()].slice(0, 80).map(e => `${e.msg} (×${e.n})`).join('\n  - '));
log('✓ NGO traffic OK');
