// Pure shared ERA / ESA / Spot 7 Standby layout geometry (zero Three.js / DOM dependencies)
// Imported by AirportScene3D.js, TurnaroundScene3D.js, and scripts/check_era_standby.mjs (T08 H3 / M4).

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

export function getSpotEraPolygon(spot) {
  const halfSpan = spot.wingHalf || 18;
  const halfL = spot.eraHalfL || (halfSpan > 20 ? 23.0 : 18.5);
  const ecz = spot.eraCz ?? spot.cz;
  const fuseR = halfSpan > 20 ? 2.6 : 1.9;
  const rearLocalZ = -32.8 - ecz;
  const leadOverride = spot.eraCz !== undefined && spot.eraCz < spot.cz
    ? { root: (spot.cz + 10.5) - ecz, tip: (spot.cz + 4.5) - ecz }
    : null;
  const localPts = computeWingHuggingEraPolyline(halfL, halfSpan, fuseR, rearLocalZ, leadOverride);
  return localPts.map(([lx, lz]) => [spot.cx + lx, ecz + lz]);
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

// Forward-of-wing ESA boxes for interactive spots (Spot 6, 7, 14)
export function computeSpotEsaBoxes(spot) {
  const halfSpan = spot.wingHalf || 18;
  const halfL = spot.eraHalfL || (halfSpan > 20 ? 23.0 : 18.5);
  const ecz = spot.eraCz ?? spot.cz;
  const fuseR = halfSpan > 20 ? 2.6 : 1.9;
  const bodyW = fuseR + 6.8;
  const wingW = halfSpan + 3.0;
  const fwdEsaZMin = Math.max(ecz + halfL * 0.745, spot.cz + 11.0);
  const fwdEsaZMax = Math.min(ecz + halfL + 11.5, 42.5);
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

// Spot 7 standby GSE positions & yaws (T08 H3: >= 1.2m pairwise Box3 gap, strictly inside ESA, >= 1.2m from GSE Spine Road z=43.5)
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

// Static worldDollies initial staging positions (T08 M4: ALL outside all 32 painted stand ERAs)
export const INITIAL_WORLD_DOLLIES = [
  { id: 'D_BULK', type: 'bulk', count: 3, x: -108, z: 12, heading: 0, coupled: false },
  { id: 'D_AKE',  type: 'ake',  count: 3, x: -120, z: 22, heading: 0, coupled: false },
  { id: 'D_AKH',  type: 'akh',  count: 2, x: -132, z: 32, heading: 0, coupled: false },
  { id: 'D_PMC',  type: 'pmc',  count: 2, x: 175,  z: 24, heading: 0, coupled: false },
  { id: 'D_SEMI', type: 'semi', count: 1, x: 162,  z: 30, heading: Math.PI, coupled: false }
];

// All 29 painted NGO stands (3 interactive + 5 Center Pier + 8 T1 + 8 Remote + 8 Cargo = 32; exact list from AirportScene3D.js)
export function getAllPaintedStandPolygons(interactiveSpots = []) {
  const out = [];
  for (const sp of interactiveSpots) {
    out.push({ id: `S${sp.ngoNo}`, poly: getSpotEraPolygon(sp) });
  }
  const addRot = (sx, sz, no, rotY, halfL, halfSpan, fuseR, eraDist, rearWorldZ, rearLocalZ) => {
    const ecx = sx + (rotY !== 0 ? (rotY > 0 ? -eraDist : eraDist) : 0);
    const ecz = sz + (rotY === 0 ? -eraDist : 0);
    const rlz = rearWorldZ !== null ? (rearWorldZ - ecz) : (rearLocalZ ?? -(halfL + 4.5));
    const localPts = computeWingHuggingEraPolyline(halfL, halfSpan, fuseR, rlz);
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const poly = localPts.map(([lx, lz]) => [ecx + lx * c + lz * s, ecz - lx * s + lz * c]);
    out.push({ id: `Stand_${no}`, poly });
  };
  // Center Pier #8, #9, #10, #12, #13
  [[107, -68, '8', -Math.PI / 2], [107, -118, '9', -Math.PI / 2], [107, -168, '10', -Math.PI / 2],
   [-15, -95, '12', Math.PI / 2], [-15, -152, '13', Math.PI / 2]].forEach(([sx, sz, no, ry]) => {
    addRot(sx, sz, no, ry, 19, 18, 2.1, -4, null, -23.5);
  });
  // T1 North Domestic (#2-#5) & South Int'l (#16-#24)
  [[210, 28, '5'], [285, 28, '4'], [360, 28, '3'], [420, 28, '2'],
   [-185, 28, '16'], [-265, 28, '19'], [-345, 28, '22'], [-415, 28, '24']].forEach(([sx, sz, no]) => {
    addRot(sx, sz, no, 0, 21, 21, 2.3, 18, -32.8, null);
  });
  // Remote Stands (#201-#601)
  [[230, -110, '201'], [315, -110, '203'], [405, -110, '206'],
   [-260, -110, '301'], [-380, -110, '303'], [-560, -110, '401'], [-740, -110, '501'], [-910, -110, '601']].forEach(([rx, rz, no]) => {
    addRot(rx, rz, no, 0, 20, 18.5, 2.0, 22, null, -25.0);
  });
  // North Cargo Stands (#101-#119)
  [[575, 22, '101'], [665, 22, '103'], [765, 22, '105'], [875, 22, '107'],
   [990, 22, '109'], [1110, 22, '112'], [1235, 22, '115'], [1365, 22, '119']].forEach(([cx, cz, no]) => {
    addRot(cx, cz, no, 0, 26, 25, 2.7, 20, -32.8, null);
  });
  return out;
}
