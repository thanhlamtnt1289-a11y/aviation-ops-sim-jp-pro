// Pure data module for NGO drive/free-cam world bounds & static aircraft colliders (T10 R1–R2).
// Imports ONLY from src/data/* (no Three.js, no DOM) so scripts/check_drive_world.mjs can verify directly.
import { NGO_FRAME, NGO_STANDS, NGO_TAXIWAYS, NGO_ROADS, NGO_BUILDINGS, NGO_AC_CODES, ngoStand } from './ngoLayout.js';
import { A3D_SPOTS, NGO_DEMO_PARKED } from './airports.js';
import { AIRCRAFT_PROFILES } from './aircraft.js';

const _rwyFeat = NGO_TAXIWAYS.find(t => t.kind === 'runway');
export const NGO_RWY_EXTENTS = _rwyFeat
  ? { x1: Math.min(_rwyFeat.cl[0][0], _rwyFeat.cl[1][0]), x2: Math.max(_rwyFeat.cl[0][0], _rwyFeat.cl[1][0]), z: NGO_FRAME.RWY_Z }
  : { x1: -1750, x2: 1750, z: NGO_FRAME.RWY_Z };

// T10 R1: Initialize ±Infinity and sweep ALL NGO_TAXIWAYS (incl. runway), NGO_ROADS, NGO_STANDS, NGO_BUILDINGS + 50 m margin.
export const NGO_WORLD_BOUNDS = (() => {
  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  const expand = (x, z) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  };
  for (const seg of [...NGO_TAXIWAYS, ...NGO_ROADS]) {
    for (const [x, z] of seg.cl) expand(x, z);
  }
  for (const st of NGO_STANDS) expand(st.x, st.z);
  for (const b of NGO_BUILDINGS) {
    expand(b.x1, b.z1);
    expand(b.x2, b.z2);
  }
  return {
    minX: Math.floor(minX - 50),
    maxX: Math.ceil(maxX + 50),
    minZ: Math.floor(minZ - 50),
    maxZ: Math.ceil(maxZ + 50)
  };
})();

function _headingVec(h) {
  if (h === '+x') return [1, 0];
  if (h === '-x') return [-1, 0];
  if (h === '+z') return [0, 1];
  if (h === '-z') return [0, -1];
  return [Math.cos(h || 0), Math.sin(h || 0)];
}

export function _makeAcBox(cx, cz, heading, lenM, name) {
  const [fx, fz] = _headingVec(heading);
  const noseX = cx + fx * NGO_FRAME.noseAheadOfCheckpoint;
  const noseZ = cz + fz * NGO_FRAME.noseAheadOfCheckpoint;
  const tailX = cx + fx * (NGO_FRAME.noseAheadOfCheckpoint - lenM);
  const tailZ = cz + fz * (NGO_FRAME.noseAheadOfCheckpoint - lenM);
  const hw = 4.5;
  return {
    x1: Math.min(noseX, tailX) - (Math.abs(fz) * hw + 0.8),
    x2: Math.max(noseX, tailX) + (Math.abs(fz) * hw + 0.8),
    z1: Math.min(noseZ, tailZ) - (Math.abs(fx) * hw + 0.8),
    z2: Math.max(noseZ, tailZ) + (Math.abs(fx) * hw + 0.8),
    name
  };
}

// T11 N3: Real wingspan + fuselage 2-box collider (fuselage + wing box) so engines & wingtips are solid too
function _makeAcFullBoxes(cx, cz, heading, lenM, spanM, name) {
  const fuse = _makeAcBox(cx, cz, heading, lenM, name);
  if (!spanM || spanM <= 12) return [fuse];
  const [fx, fz] = _headingVec(heading);
  const wingCenterBack = NGO_FRAME.noseAheadOfCheckpoint - lenM * 0.48;
  const wx = cx + fx * wingCenterBack;
  const wz = cz + fz * wingCenterBack;
  const halfSpan = spanM * 0.5;
  const halfChord = Math.min(6.0, lenM * 0.12);
  const wing = {
    x1: wx - (Math.abs(fz) * halfSpan + Math.abs(fx) * halfChord),
    x2: wx + (Math.abs(fz) * halfSpan + Math.abs(fx) * halfChord),
    z1: wz - (Math.abs(fx) * halfSpan + Math.abs(fz) * halfChord),
    z2: wz + (Math.abs(fx) * halfSpan + Math.abs(fz) * halfChord),
    name: `${name} (Wing)`
  };
  return [fuse, wing];
}

export const NGO_STATIC_AC_COLLIDERS = [
  ...A3D_SPOTS.filter(sp => sp.ngoNo !== '7').flatMap(sp => {
    const lenM = sp.fuseLen || (NGO_AC_CODES.D ? NGO_AC_CODES.D.len : 45);
    const spanM = (sp.wingHalf ? sp.wingHalf * 2 : 36);
    return _makeAcFullBoxes(sp.cx, sp.cz, sp.heading, lenM, spanM, `Spot ${sp.ngoNo} Aircraft`);
  }),
  ...NGO_DEMO_PARKED.flatMap(p => {
    const st = ngoStand(p.no);
    if (!st) return [];
    const prof = AIRCRAFT_PROFILES[p.prof];
    const lenM = (prof && prof.lengthM) || (NGO_AC_CODES[st.maxCode] ? NGO_AC_CODES[st.maxCode].len : 42);
    const spanM = (prof && prof.wingspanM) || (NGO_AC_CODES[st.maxCode] ? NGO_AC_CODES[st.maxCode].span : 36);
    return _makeAcFullBoxes(st.x, st.z, st.heading, lenM, spanM, `Spot ${st.no} Aircraft`);
  })
];
