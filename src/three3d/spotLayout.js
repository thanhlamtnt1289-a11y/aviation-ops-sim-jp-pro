// Pure shared ERA / ESA / Standby GSE layout geometry (zero Three.js / DOM dependencies)
// Imported by AirportScene3D.js, TurnaroundScene3D.js, and scripts/check_era_standby.mjs (T08 H3 / M4 + T09 B2–B4).
import { NGO_STANDS, NGO_FRAME, NGO_AC_CODES, ngoStandEraBox } from '../data/ngoLayout.js';

export function spotHeadingYaw(heading = '+z') {
  if (heading === '+x') return Math.PI / 2;
  if (heading === '-x') return -Math.PI / 2;
  if (heading === '-z') return Math.PI;
  return 0; // '+z'
}

// Single transform from stand-local frame (nose = +z, port = +x, starboard = -x) to world (x, z) (T09 B2)
export function spotLocalToWorld(sp, lx, lz) {
  const rotY = spotHeadingYaw(sp && sp.heading);
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [sp.cx + lx * c + lz * s, sp.cz - lx * s + lz * c];
}

export function computeWingHuggingEraPolyline(halfL = 31.4, halfSpan = 30.0, fuseR = 2.88, rearZOverride = null, leadZOverride = null) {
  const bodyW = fuseR + 6.8;         // >= 7.5m clearance along fuselage waist
  const noseShoulderW = fuseR + 5.0; // Tapered shoulder beside radome
  const wingW = halfSpan + 3.0;      // >= 3.0m clearance outside wingtips
  const noseApexZ = halfL + 7.5;     // Pointed nose chevron apex
  const noseShoulderZ = halfL + 2.2;
  const wingRootLeadZ = leadZOverride ? leadZOverride.root : halfL * 0.56;
  const wingTipLeadZ = leadZOverride ? leadZOverride.tip : halfL * 0.22;
  const wingTipTrailZ = -halfSpan * 0.32 - 4.8;
  const rearClearZ = rearZOverride !== null
    ? rearZOverride
    : Math.min(-(halfL + 4.5), wingTipTrailZ - 30.0);

  return [
    [ wingW,          rearClearZ],     // 0: Port (+X) rear open corridor end
    [ wingW,          wingTipLeadZ],   // 1: Port wingtip leading corner
    [ bodyW,          wingRootLeadZ],  // 2: Port forward fuselage shoulder
    [ noseShoulderW,  noseShoulderZ],  // 3: Port nose shoulder
    [ 0,              noseApexZ],      // 4: Nose Diamond Chevron Apex
    [-noseShoulderW,  noseShoulderZ],  // 5: Starboard (-X) nose shoulder
    [-bodyW,          wingRootLeadZ],  // 6: Starboard forward fuselage shoulder
    [-wingW,          wingTipLeadZ],   // 7: Starboard wingtip leading corner
    [-wingW,          rearClearZ]      // 8: Starboard (-X) rear open corridor end
  ];
}

// World-space ERA polygon for any interactive spot (supports '+z', '+x', '-x', '-z' via spotLocalToWorld)
// Heading '+z' on Spot 7 produces the EXACT same coordinates as before T09 (diff = 0).
export function getSpotEraPolygon(spot) {
  const halfSpan = spot.wingHalf || 18;
  const halfL = spot.eraHalfL || (halfSpan > 20 ? 23.0 : 18.5);
  const fuseR = halfSpan > 20 ? 2.6 : 1.9;
  const localEcz = spot.eraLocalZ !== undefined
    ? spot.eraLocalZ
    : ((spot.eraCz ?? spot.cz) - spot.cz);
  const rearLocalZ = spot.rearLocalZ !== undefined
    ? (spot.rearLocalZ - localEcz)
    : (-32.8 - (spot.eraCz ?? spot.cz));
  const leadOverride = localEcz < 0 && spot.heading !== '+x'
    ? { root: 10.5 - localEcz, tip: 4.5 - localEcz }
    : null;
  const localPts = computeWingHuggingEraPolyline(halfL, halfSpan, fuseR, rearLocalZ, leadOverride);
  return localPts.map(([lx, lz]) => spotLocalToWorld(spot, lx, localEcz + lz));
}

export function isPointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    const intersect = ((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi + 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isInsideEra(x, z, spot) {
  return isPointInPoly(x, z, getSpotEraPolygon(spot));
}

// T10 R6: Single source of truth for stand ground paint (red ERA, yellow lead-in, stop bar, blue MARS)
// Shared by BOTH AirportScene3D.js and TurnaroundScene3D.js (via convertAirportToCartesian().standMarkingsXYZ).
// Stand paint is strictly a property of the STAND (never resized by the currently selected aircraft).
export function ngoStandMarkings(st, interactiveSpot = null) {
  const isMarsSec = Boolean(st.mars && /[A-Z]$/.test(st.no));
  const toW = (lx, lz) => spotLocalToWorld({ cx: st.x, cz: st.z, heading: st.heading }, lx, lz);
  const codeSpec = NGO_AC_CODES[st.maxCode] || NGO_AC_CODES.C;

  if (interactiveSpot) {
    const halfSpan = interactiveSpot.wingHalf || 18;
    const halfL = interactiveSpot.eraHalfL || (halfSpan > 20 ? 23.0 : 18.5);
    const localEcz = interactiveSpot.eraLocalZ !== undefined
      ? interactiveSpot.eraLocalZ
      : ((interactiveSpot.eraCz ?? interactiveSpot.cz) - interactiveSpot.cz);
    const toI = (lx, lz) => spotLocalToWorld(interactiveSpot, lx, lz);
    return {
      no: st.no,
      mars: false,
      era: getSpotEraPolygon(interactiveSpot),
      lead: [toI(0, -52), toI(0, Math.min(localEcz + halfL - 2, 22))],
      stopBar: [toI(-3.6, localEcz + halfL - 3.5), toI(3.6, localEcz + halfL - 3.5)],
      stopBarB: [toI(-2.8, localEcz + halfL - 5.5), toI(2.8, localEcz + halfL - 5.5)]
    };
  }

  if (isMarsSec) {
    return {
      no: st.no,
      mars: true,
      era: [],
      lead: [toW(0, -codeSpec.len * 0.65), toW(0, 2)],
      stopBar: [toW(-4.0, 0), toW(4.0, 0)]
    };
  }

  const box = ngoStandEraBox(st);
  const leadBack = codeSpec.len + 18;
  const halfSpan = codeSpec.span * 0.5;
  const halfL = Math.max(6, (codeSpec.len - 6) * 0.5);
  const noseLocalZ = NGO_FRAME.noseAheadOfCheckpoint + NGO_FRAME.eraMargin;
  const tailLocalZ = NGO_FRAME.noseAheadOfCheckpoint - codeSpec.len - NGO_FRAME.eraMargin;
  const centerLocalZ = (noseLocalZ + tailLocalZ) * 0.5;
  const fuseR = halfSpan > 22 ? 2.6 : (halfSpan > 14 ? 1.9 : 1.2);
  const rawLocal = computeWingHuggingEraPolyline(halfL, halfSpan, fuseR, tailLocalZ - centerLocalZ);
  const era = rawLocal.map(([lx, lz]) => {
    const [wx, wz] = toW(lx, centerLocalZ + lz);
    return [
      Math.max(box.x1, Math.min(box.x2, wx)),
      Math.max(box.z1, Math.min(box.z2, wz))
    ];
  });
  return {
    no: st.no,
    mars: false,
    era,
    lead: [toW(0, -leadBack), toW(0, NGO_FRAME.noseAheadOfCheckpoint)],
    stopBar: [toW(-4.2, 0), toW(4.2, 0)]
  };
}

// ESA staging bays for interactive spots (Spot 6, 7 forward-of-wing; Spot 14 pier side-of-stand — T09 B2–B4)
export function computeSpotEsaBoxes(spot) {
  if (spot.heading === '+x') {
    // Pier South (Spot 14): GSE stage beside the stand between ERA nose (x=-277.2) and R2S (x=-259.4)
    return [
      { minX: spot.cx + 10.2, maxX: spot.cx + 25.4, minZ: spot.cz + 2.0,  maxZ: spot.cz + 33.0 }, // Starboard (+Z)
      { minX: spot.cx + 10.2, maxX: spot.cx + 25.4, minZ: spot.cz - 39.5, maxZ: spot.cz - 16.0 }  // Port/Pier-tip (-Z)
    ];
  }
  const halfSpan = spot.wingHalf || 18;
  const halfL = spot.eraHalfL || (halfSpan > 20 ? 23.0 : 18.5);
  const ecz = spot.eraCz ?? spot.cz;
  const fuseR = halfSpan > 20 ? 2.6 : 1.9;
  const bodyW = fuseR + 6.8;
  const wingW = halfSpan + 3.0;
  const fwdEsaZMin = Math.max(ecz + halfL * 0.745, spot.cz + 11.0);
  const fwdEsaZMax = 42.5;
  const stbd = {
    minX: spot.cx - (wingW - 0.5),
    maxX: spot.cx - (bodyW + 1.8),
    minZ: fwdEsaZMin,
    maxZ: fwdEsaZMax
  };
  const port = {
    minX: spot.cx + (bodyW + 3.0),
    maxX: spot.cx + (wingW - 0.5),
    minZ: Math.min(ecz + halfL - 1.0, 30.0),
    maxZ: fwdEsaZMax
  };
  return [stbd, port];
}

// Spot 7 standby GSE positions & yaws (T08 H3 — preserved 100% unchanged, diff = 0!)
export function computeSpot7StandbyPositions(X0 = -10) {
  const PI = Math.PI;
  return {
    gpu:         { x: X0 - 16.0, z: 40.2, yaw: PI * 0.5 },
    catering:    { x: X0 - 16.0, z: 35.8, yaw: PI * 0.5 },
    loader:      { x: X0 - 16.0, z: 31.0, yaw: PI * 0.5 },
    belt:        { x: X0 - 16.5, z: 26.6, yaw: PI * 0.5 },
    lav:         { x: X0 - 16.0, z: 22.8, yaw: PI * 0.5 },
    dollyTrain:  { x: X0 - 24.0, z: 26.8, yaw: 0 },
    beltTractor: { x: X0 - 29.2, z: 26.8, yaw: 0 },
    hydrant:     { x: X0 - 27.0, z: 39.8, yaw: PI * 0.5 },
    tug:         { x: X0 + 20.5, z: 36.2, yaw: -PI * 0.5 },
    water:       { x: X0 + 31.0, z: 36.2, yaw: -PI * 0.5 }
  };
}

// Unified standby GSE positions for ALL 3 interactive spots (Spot 7, Spot 6, Spot 14 — T09 B3 & B4)
export function computeSpotStandbyPositions(spot) {
  const PI = Math.PI;
  if (String(spot.ngoNo) === '7') return computeSpot7StandbyPositions(spot.cx);
  if (String(spot.ngoNo) === '6') {
    // Spot 6 (B737-800 at x=54.9, z=4.2, +z): stbd ESA [34.4, 44.4]x[18.0, 42.5], port ESA [66.6, 75.4]x[21.7, 42.5]
    return {
      gpu:      { x: spot.cx - 16.2, z: 39.8, yaw: PI * 0.5 },
      catering: { x: spot.cx - 16.0, z: 34.5, yaw: PI * 0.5 },
      belt:     { x: spot.cx - 16.2, z: 28.8, yaw: PI * 0.5 },
      lav:      { x: spot.cx - 16.0, z: 23.2, yaw: PI * 0.5 },
      tug:      { x: spot.cx + 16.2, z: 34.0, yaw: 0 },
      water:    { x: spot.cx + 16.2, z: 26.2, yaw: -PI * 0.5 }
    };
  }
  if (String(spot.ngoNo) === '14') {
    // Spot 14 (B787-8 at x=-286.2, z=-310.2, +x on Pier South): side ESA x ∈ [-276.0, -260.8], clear of R2S (x=-259.4) & Stand 15 (z=-272.5)
    return {
      loader:   { x: spot.cx + 17.5, z: spot.cz + 26.5, yaw: PI * 0.5 },
      belt:     { x: spot.cx + 17.5, z: spot.cz + 20.5, yaw: PI * 0.5 },
      catering: { x: spot.cx + 17.5, z: spot.cz + 14.5, yaw: PI * 0.5 },
      gpu:      { x: spot.cx + 17.5, z: spot.cz + 8.5,  yaw: PI * 0.5 },
      tug:      { x: spot.cx + 17.5, z: spot.cz - 22.0, yaw: -PI * 0.5 },
      water:    { x: spot.cx + 17.5, z: spot.cz - 29.0, yaw: -PI * 0.5 }
    };
  }
  return {};
}

// Static worldDollies initial staging positions (T09: outside ALL 99 AIP stand ERAs, roads, buildings & OFZs)
export const INITIAL_WORLD_DOLLIES = [
  { id: 'D_BULK', type: 'bulk', count: 3, x: -58,  z: 24, heading: 0, coupled: false },
  { id: 'D_AKE',  type: 'ake',  count: 3, x: -68,  z: 24, heading: 0, coupled: false },
  { id: 'D_AKH',  type: 'akh',  count: 2, x: -78,  z: 24, heading: 0, coupled: false },
  { id: 'D_PMC',  type: 'pmc',  count: 2, x: -378, z: 26, heading: 0, coupled: false },
  { id: 'D_SEMI', type: 'semi', count: 1, x: -392, z: 26, heading: Math.PI, coupled: false }
];

// All 99 NGO AIP stand ERA polygons derived directly from NGO_STANDS (T09 A8 / M4)
export function getAllPaintedStandPolygons(interactiveSpots = []) {
  const out = [];
  const interactiveNos = new Set();
  for (const sp of interactiveSpots) {
    interactiveNos.add(String(sp.ngoNo));
    out.push({ id: `S${sp.ngoNo}`, poly: getSpotEraPolygon(sp) });
  }
  for (const st of NGO_STANDS) {
    if (interactiveNos.has(st.no)) continue;
    const b = ngoStandEraBox(st);
    out.push({
      id: `Stand_${st.no}`,
      poly: [[b.x1, b.z1], [b.x2, b.z1], [b.x2, b.z2], [b.x1, b.z2]]
    });
  }
  return out;
}
