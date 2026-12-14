// Real-Geo 5-Airport Three.js 3D Engine + Authentic Textbook ERA/ESA/PBB Markings
// + Realistic GSE Staging, 5m Brake-Check, Mechanical Lifts/Hoses/ULDs + Articulated 3D Ground Crew
import * as THREE from 'three';
import { getSpotEraPolygon, isInsideEra } from './spotLayout.js';
export { getSpotEraPolygon, isInsideEra };
import { convertAirportToCartesian, ngoAircraftCenterXYZ } from '../data/airport_geo_data.js';
import { AIRCRAFT_PROFILES } from '../data/aircraft.js';
import { createDetailedAirliner3D } from './aircraftBuilder3D.js';
import { registerProceduralFallback, createFleetAircraft3D } from './aircraft_3d_models.js';
registerProceduralFallback(createDetailedAirliner3D);
import {
  AIRCRAFT_3D_SPECS,
  AIRLINE_LIVERIES,
  createProceduralAirliner3D,
  createJetBlastHazardZone3D,
  animateJetBlastZone3D,
  animateAircraft3D,
  resolveAircraft3DType
} from './aircraft_3d_models.js';
import {
  createOpenCabTowingTractor3D,
  createBaggageCart3D,
  createArticulatedCrew3D,
  animateCrewSignal
} from './crewBuilder3D.js';
import { buildTurnaroundGseMesh } from './gseLibrary3D.js';
import { applySkyEnvironment } from './envLighting.js';
import { makeApronConcreteTexture, applyGroundWeathering, ensureContactShadows, buildRidgeSilhouettes, APRON_TILE_M } from './realism3D.js';

// =====================================================================
// PROCEDURAL PBR TEXTURES (RUNWAY, CONCRETE, GLASS, SPOT SIGN)
// =====================================================================
function makeGeoRunwayTexture(rwyPair = '36/18', isSnow = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 2048;
  const ctx = c.getContext('2d');
  const [rA = '36', rB = '18'] = String(rwyPair).split('/');

  ctx.fillStyle = isSnow ? '#374151' : '#252B34';
  ctx.fillRect(0, 0, 512, 2048);

  for (let i = 0; i < 6000; i++) {
    const g = (isSnow ? 48 : 30) + ((i * 23) % 24);
    ctx.fillStyle = `rgb(${g},${g + 3},${g + 7})`;
    ctx.fillRect((i * 53) % 512, (i * 97) % 2048, 2, 3);
  }
  if (isSnow) {
    ctx.fillStyle = 'rgba(235,244,255,0.52)';
    ctx.fillRect(0, 0, 26, 2048);
    ctx.fillRect(486, 0, 26, 2048);
  }

  const drawSkid = (y0, y1) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(8,10,14,0)');
    g.addColorStop(0.35, 'rgba(8,10,14,0.72)');
    g.addColorStop(0.75, 'rgba(8,10,14,0.4)');
    g.addColorStop(1, 'rgba(8,10,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(110, y0, 292, y1 - y0);
  };
  drawSkid(260, 680);
  drawSkid(1368, 1788);

  ctx.fillStyle = '#E8EEF5';
  ctx.fillRect(22, 0, 12, 2048);
  ctx.fillRect(478, 0, 12, 2048);

  for (let x = 58; x <= 434; x += 38) {
    ctx.fillRect(x, 28, 20, 96);
    ctx.fillRect(x, 1924, 20, 96);
  }

  const drawNum = (yPos, rot, txt) => {
    ctx.save();
    ctx.fillStyle = '#F8FAFC';
    ctx.font = txt.length > 2 ? '900 96px "Arial Black", sans-serif' : '900 112px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(256, yPos);
    ctx.rotate(rot);
    ctx.fillText(txt, 0, 0);
    ctx.restore();
  };
  drawNum(205, Math.PI, rA);
  drawNum(1843, 0, rB);

  ctx.fillStyle = '#E5ECF4';
  ctx.fillRect(96, 360, 56, 130);
  ctx.fillRect(360, 360, 56, 130);
  ctx.fillRect(96, 1558, 56, 130);
  ctx.fillRect(360, 1558, 56, 130);

  for (let y = 300; y < 1740; y += 92) {
    ctx.fillRect(248, y, 16, 48);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeApronConcreteTex() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#B8C3D0';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    const v = 168 + ((i * 19) % 24);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
    ctx.fillRect((i * 59) % 512, (i * 83) % 512, 3, 3);
  }
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.28)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 64) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 20);
  return tex;
}

function makeTerminalGlassTex() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#336599');
  g.addColorStop(0.5, '#649ACA');
  g.addColorStop(1, '#264C73');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = 'rgba(255, 240, 190, 0.28)';
  ctx.fillRect(0, 44, 512, 22);
  ctx.fillRect(0, 154, 512, 22);
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 4;
  for (let x = 0; x <= 512; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke(); }
  for (let y = 0; y <= 256; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  return tex;
}

function makeSpotNumberTexture(spotLabel) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 144);
  ctx.fillStyle = '#FACC15';
  ctx.font = '900 76px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(spotLabel).replace(/^S/, ''), 128, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =====================================================================
// AUTHENTIC TEXTBOOK ERA + ESA + PBB + UTILITY PIT MARKINGS BUILDER
// Pure ERA polygon/math helpers live in ./spotLayout.js (re-exported at top).
// =====================================================================

function populateTextbookSpotMarkings(group, opts = {}) {
  const halfL = opts.halfL || 32.0;
  const halfSpan = opts.halfSpan || 30.5;
  const fuseR = opts.fuseR || 2.9;
  const hasPbb = opts.hasPbb !== false;
  const spotLabel = opts.spotLabel || '07';

  const redEraMat = new THREE.MeshBasicMaterial({
    color: 0xef233c,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6
  });
  const eraTintMat = new THREE.MeshBasicMaterial({
    color: 0xef233c,
    transparent: true,
    opacity: 0.055,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5
  });
  const whiteLineMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6
  });
  const yellowLineMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6
  });

  const addSeg = (ax, az, bx, bz, thick, mat, yOff = 0.01) => {
    const len = Math.hypot(bx - ax, bz - az);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(thick, len + thick * 0.35), mat);
    m.rotation.x = -Math.PI / 2;
    const w = new THREE.Group();
    w.position.set((ax + bx) * 0.5, yOff, (az + bz) * 0.5);
    w.rotation.y = Math.atan2(bx - ax, bz - az);
    m.renderOrder = 6;
    w.add(m);
    group.add(w);
  };

  const addDashedRect = (x1, z1, x2, z2, mat, dash = 2.0, gap = 1.4, thick = 0.28) => {
    const drawDashed = (ax, az, bx, bz) => {
      const total = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / total, dz = (bz - az) / total;
      for (let d = 0; d < total; d += dash + gap) {
        const dEnd = Math.min(total, d + dash);
        addSeg(ax + dx * d, az + dz * d, ax + dx * dEnd, az + dz * dEnd, thick, mat, 0.012);
      }
    };
    drawDashed(x1, z1, x2, z1);
    drawDashed(x2, z1, x2, z2);
    drawDashed(x2, z2, x1, z2);
    drawDashed(x1, z2, x1, z1);
  };

  // T10 R6: ERA, ABL & lead-in paint now come from shared g.standMarkingsXYZ (ngoStandMarkings).
  // This helper draws ONLY active-spot operational overlays (compact forward ESA, PBB cross-hatch & placard),
  // kept strictly within the stand envelope so nothing crosses a neighbour's ERA.
  const bodyW = fuseR + 5.8;
  const wingW = Math.min(halfSpan, 24.0);
  const fwdEsaZMin = Math.max(halfL * 0.56, halfL * 0.42 + 3.0);
  // Starboard-Forward ESA (ahead of right wing leading edge, outside red ERA, compact width)
  addDashedRect(-(wingW + 1.5), fwdEsaZMin, -(bodyW + 2.0), halfL + 7.5, whiteLineMat);
  // Port-Forward ESA (ahead of left wing & PBB zone, outside red ERA, compact width)
  addDashedRect(bodyW + 2.0, halfL + 1.2, wingW + 1.5, halfL + 7.5, whiteLineMat);

  // Port (+X) PBB Red Cross-Hatched Movement Zone (PBB稼働区域) + White [ ] Standby Box (PBB待機位置)
  if (hasPbb) {
    const pbbZ = halfL - 7.5;
    const xIn = fuseR + 2.2;
    const xOut = Math.min(bodyW + 11.5, wingW + 1.0);
    addSeg(xIn, pbbZ - 4.5, xOut, pbbZ - 4.5, 0.30, redEraMat, 0.013);
    addSeg(xIn, pbbZ + 4.5, xOut, pbbZ + 4.5, 0.30, redEraMat, 0.013);
    addSeg(xIn, pbbZ - 4.5, xIn, pbbZ + 4.5, 0.30, redEraMat, 0.013);
    addSeg(xOut, pbbZ - 4.5, xOut, pbbZ + 4.5, 0.30, redEraMat, 0.013);
    for (let hx = xIn + 2.2; hx < xOut - 1.5; hx += 3.2) {
      addSeg(hx - 1.6, pbbZ - 4.3, hx + 1.6, pbbZ + 4.3, 0.24, redEraMat, 0.012);
    }
    // White [ ] PBB Standby Wheel Box outside ERA (別添3 No.6)
    const sbX = xOut - 2.2;
    addDashedRect(sbX - 2.2, pbbZ - 2.4, sbX + 2.2, pbbZ + 2.4, whiteLineMat, 1.4, 0.6, 0.32);
  }

  // Spot Number Placard ahead of Nose Apex
  const numPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(8.6, 5.4),
    new THREE.MeshBasicMaterial({ map: makeSpotNumberTexture(spotLabel), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7 })
  );
  numPlane.rotation.x = -Math.PI / 2;
  numPlane.position.set(0, 0.03, halfL + 10.2);
  numPlane.renderOrder = 7;
  group.add(numPlane);
}

// =====================================================================
// REALISTIC ARTICULATED 3D GSE VEHICLE BUILDERS (WITH ANIMATED LIFTS, OUTRIGGERS, HOSES, BELTS & ULDS!)
// =====================================================================
// GSE: dựng bằng thư viện chung gseLibrary3D.js (đồng nhất với cảnh Sân bay 3D NGO)
export { buildTurnaroundGseMesh };

// =====================================================================
// MAIN TURNAROUND 3D ENGINE CLASS (5 REAL AIRPORTS + TEXTBOOK GSE & CREW)
// =====================================================================
export class TurnaroundScene3D {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.disposed = false;
    this.airportCode = opts.airportCode || 'NGO';
    this.aircraftType = resolveAircraft3DType(opts.aircraftType || 'B789');
    this.liveryId = opts.liveryId || AIRCRAFT_3D_SPECS[this.aircraftType].defaultLivery;
    this.spotId = opts.spotId || null;
    this.cameraPreset = 'spot';
    this.doneSteps = new Set();
    this.showBlastZone = true;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this._onCtxLost = e => { e.preventDefault(); this.stop(); };
    this._onCtxRestored = () => { this.start(); };
    canvas.addEventListener('webglcontextlost', this._onCtxLost);
    canvas.addEventListener('webglcontextrestored', this._onCtxRestored);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9bc5e8);
    this.scene.fog = new THREE.FogExp2(0xb8d7f0, 0.00018);
    applySkyEnvironment(this.renderer, this.scene, 'day');

    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 2.0, 16000);

    this.sunLight = new THREE.DirectionalLight(0xfff7e8, 2.2);
    this.sunLight.position.set(600, 950, 450);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 100;
    this.sunLight.shadow.camera.far = 3000;
    const sd = 240;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xdde7f1, 0x6b665e, 0.55);
    this.scene.add(this.hemiLight);

    this.airportGroup = new THREE.Group();
    this.scene.add(this.airportGroup);

    this.spotOpsGroup = new THREE.Group();
    this.scene.add(this.spotOpsGroup);

    this.texConcrete = makeApronConcreteTex();
    // T16: same real 5 m slab concrete as the NGO scene. Extruded caps use metre UVs → repeat = 1 / tile size.
    this.texApron = makeApronConcreteTexture();
    this.texApron.repeat.set(1 / APRON_TILE_M, 1 / APRON_TILE_M);
    this.texGlass = makeTerminalGlassTex();
    this.waterUniforms = { uTime: { value: 0 }, uDeep: { value: new THREE.Color(0x0c4a6e) }, uShallow: { value: new THREE.Color(0x1d709c) } };

    this.orbit = {
      target: new THREE.Vector3(),
      goalTarget: new THREE.Vector3(),
      spherical: { radius: 110, theta: 0.75, phi: 1.05 },
      goalSpherical: { radius: 110, theta: 0.75, phi: 1.05 },
      dragging: false,
      rightDrag: false,
      lastX: 0,
      lastY: 0
    };
    this._bindOrbitControls();

    this.geoData = null;
    this.activeSpot = null;
    this.aircraftMesh = null;
    this.chocksGroup = null;
    this.pbbActor = null;
    this.gseActors = {};
    this.crewActors = {};
    this.pushbackProgress = 0;
    this.pushbackActive = false;
    this.radarDish = null;
    this.rafId = null;
    this.lastTime = 0;

    this.loadAirport(this.airportCode, this.spotId);
  }

  _bindOrbitControls() {
    const el = this.canvas;
    this._onDown = e => {
      this.orbit.dragging = true;
      this.orbit.rightDrag = e.button === 2 || e.shiftKey;
      this.orbit.lastX = e.clientX;
      this.orbit.lastY = e.clientY;
    };
    this._onMove = e => {
      if (!this.orbit.dragging) return;
      const dx = e.clientX - this.orbit.lastX;
      const dy = e.clientY - this.orbit.lastY;
      this.orbit.lastX = e.clientX;
      this.orbit.lastY = e.clientY;
      if (this.orbit.rightDrag) {
        const panScale = this.orbit.goalSpherical.radius * 0.0014;
        const forward = new THREE.Vector3();
        this.camera.getWorldDirection(forward);
        forward.y = 0;
        forward.normalize();
        const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
        this.orbit.goalTarget.addScaledVector(right, -dx * panScale);
        this.orbit.goalTarget.addScaledVector(forward, dy * panScale);
      } else {
        this.orbit.goalSpherical.theta -= dx * 0.0065;
        this.orbit.goalSpherical.phi = Math.max(0.14, Math.min(1.48, this.orbit.goalSpherical.phi - dy * 0.0055));
      }
    };
    this._onUp = () => { this.orbit.dragging = false; };
    this._onWheel = e => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.12 : 0.89;
      this.orbit.goalSpherical.radius = Math.max(24, Math.min(6500, this.orbit.goalSpherical.radius * factor));
    };
    this._onContext = e => e.preventDefault();

    el.addEventListener('pointerdown', this._onDown);
    window.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);
    el.addEventListener('wheel', this._onWheel, { passive: false });
    el.addEventListener('contextmenu', this._onContext);
  }

  loadAirport(airportCode, spotId = null) {
    this.airportCode = airportCode || 'NGO';
    this.geoData = convertAirportToCartesian(this.airportCode);
    this.activeSpot = this.geoData.spotsXYZ.find(s => s.id === spotId) || this.geoData.spotsXYZ[0];
    this.spotId = this.activeSpot.id;

    while (this.airportGroup.children.length) this.airportGroup.remove(this.airportGroup.children[0]);
    this._buildAirportTerrainAndInfra();
    this._rebuildSpotAircraftAndGse();
    this.setCameraPreset(this.cameraPreset, true);
  }

  setSpot(spotId) {
    if (!this.geoData) return;
    const sp = this.geoData.spotsXYZ.find(s => s.id === spotId);
    if (!sp) return;
    this.activeSpot = sp;
    this.spotId = sp.id;
    this._rebuildSpotAircraftAndGse();
    this.setCameraPreset(this.cameraPreset, false);
  }

  _getActiveSpotCenter() {
    const sp = this.activeSpot;
    if (!sp) return { x: 0, y: 0, z: 0 };
    if (this.airportCode === 'NGO') {
      const spec = AIRCRAFT_3D_SPECS[this.aircraftType];
      return ngoAircraftCenterXYZ(sp, (spec && spec.lengthM) || 37.6);
    }
    return sp.pos;
  }

  setAircraftAndLivery(acType, liveryId) {
    this.aircraftType = resolveAircraft3DType(acType || this.aircraftType);
    this.liveryId = liveryId || this.liveryId || AIRCRAFT_3D_SPECS[this.aircraftType].defaultLivery;
    this._rebuildSpotAircraftAndGse();
    if (this.cameraPreset === 'spot') this.setCameraPreset('spot', false);
  }

  syncTurnaroundSteps(doneStepIds = []) {
    this.doneSteps = new Set(doneStepIds);
    const has = id => this.doneSteps.has(id);
    const pushing = has('pushback');
    this.pushbackActive = pushing;
    if (!pushing) this.pushbackProgress = 0;

    const setActor = (id, active) => {
      if (this.gseActors[id]) this.gseActors[id].active = Boolean(active) && !pushing;
    };

    if (this.chocksGroup) {
      this.chocksGroup.visible = has('chock') && !pushing;
    }
    if (this.pbbActor) {
      this.pbbActor.active = (has('unload') || has('clean') || has('board')) && !pushing;
    }

    setActor('gpu', has('gpu'));
    setActor('stairsL1', has('unload') || has('clean') || has('board'));
    setActor('cateringR1', has('clean'));
    setActor('cabinCleanL4', has('clean'));
    setActor('cargoFwd', has('unload') || has('load'));
    setActor('dollyFwd', has('unload') || has('load'));
    setActor('cargoAft', has('load'));
    setActor('bulkBelt', has('unload') || has('load'));
    setActor('dollyBulk', has('unload') || has('load'));
    setActor('fuel', has('fuel'));
    setActor('lav', has('lav'));
    setActor('water', has('water'));

    if (this.gseActors.tug) {
      this.gseActors.tug.active = pushing;
    }
  }

  setCameraPreset(preset = 'spot', instant = false) {
    this.cameraPreset = preset;
    if (!this.geoData || !this.activeSpot) return;
    const sp = this._getActiveSpotCenter();

    if (preset === 'overview') {
      const rwys = this.geoData.runwaysXYZ || [];
      let midX = sp.x * 0.35, midZ = sp.z * 0.35;
      if (rwys.length > 1) {
        midX = rwys.reduce((s, r) => s + r.cx, 0) / rwys.length;
        midZ = rwys.reduce((s, r) => s + r.cz, 0) / rwys.length;
      }
      this.orbit.goalTarget.set(midX, 0, midZ);
      this.orbit.goalSpherical.radius = this.geoData.overviewRadius || 2450;
      this.orbit.goalSpherical.theta = 0.72;
      this.orbit.goalSpherical.phi = 0.86;
    } else if (preset === 'tower') {
      const tw = this.geoData.atcTowerXYZ;
      const dx = sp.x - tw.pos.x;
      const dz = sp.z - tw.pos.z;
      const dist = Math.max(120, Math.hypot(dx, dz));
      const thetaFromSpot = Math.atan2(tw.pos.x - sp.x, tw.pos.z - sp.z);
      this.orbit.goalTarget.set(sp.x, 8, sp.z);
      this.orbit.goalSpherical.radius = Math.min(620, dist);
      this.orbit.goalSpherical.theta = thetaFromSpot;
      this.orbit.goalSpherical.phi = Math.max(0.85, Math.min(1.38, Math.atan2(dist, tw.heightM)));
    } else {
      const rotY = this.activeSpot.rotY;
      this.orbit.goalTarget.set(sp.x, 5.5, sp.z);
      this.orbit.goalSpherical.radius = this.aircraftType === 'B77W' || this.aircraftType === 'B789' ? 105 : 80;
      this.orbit.goalSpherical.theta = rotY - 0.88;
      this.orbit.goalSpherical.phi = 1.06;
    }

    if (instant) {
      this.orbit.target.copy(this.orbit.goalTarget);
      this.orbit.spherical.radius = this.orbit.goalSpherical.radius;
      this.orbit.spherical.theta = this.orbit.goalSpherical.theta;
      this.orbit.spherical.phi = this.orbit.goalSpherical.phi;
    }
  }

  // -------------------------------------------------------------------
  // BUILD REAL-GEO 3D AIRPORT TERRAIN, WATER SHADER, RUNWAYS & SPOTS
  // -------------------------------------------------------------------
  _buildAirportTerrainAndInfra() {
    const g = this.geoData;
    const isIsland = g.terrainType === 'bay_island';
    const isSnow = g.hasSnow;

    this.scene.background = new THREE.Color(isSnow ? 0xcadbee : 0x8cc0ea);
    this.scene.fog = new THREE.FogExp2(isSnow ? 0xd2e1ef : 0xb3d5f2, 0.00014);

    if (isIsland) {
      this.waterUniforms.uDeep.value.setHex(g.waterColor);
      this.waterUniforms.uShallow.value.setHex(g.waterColor).offsetHSL(0.01, 0.05, 0.14);
      const waterMat = new THREE.ShaderMaterial({
        uniforms: this.waterUniforms,
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uDeep;
          uniform vec3 uShallow;
          varying vec3 vWorldPos;
          void main() {
            float w1 = sin(vWorldPos.x * 0.018 + uTime * 0.9) * cos(vWorldPos.z * 0.021 - uTime * 0.7);
            float w2 = sin((vWorldPos.x + vWorldPos.z) * 0.035 - uTime * 1.25);
            float wave = (w1 + w2) * 0.5;
            vec3 col = mix(uDeep, uShallow, 0.42 + wave * 0.16);
            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            float fresnel = pow(1.0 - max(viewDir.y, 0.0), 3.0);
            col = mix(col, vec3(0.62, 0.78, 0.9), fresnel * 0.42);
            float glint = smoothstep(0.78, 0.99, wave + fresnel * 0.35);
            col += vec3(0.95, 0.97, 1.0) * glint * 0.03;
            gl_FragColor = vec4(col, 1.0);
            // T16: colours are linear (Color.setHex converts) → tone-map + sRGB encode like every other material
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `
      });
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000), waterMat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.y = -3.0;
      sea.renderOrder = 0;
      this.airportGroup.add(sea);
    } else {
      const landMat = new THREE.MeshStandardMaterial({
        color: g.landColor,
        roughness: isSnow ? 0.62 : 0.92,
        metalness: 0.04
      });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000), landMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -1.2;
      ground.receiveShadow = true;
      ground.renderOrder = 0;
      this.airportGroup.add(ground);

      const hillCol = isSnow ? 0xb4c8dc : 0x3b6340;
      const hillMat = new THREE.MeshStandardMaterial({ color: hillCol, roughness: 0.92 });
      [
        [-2800, -3600, 950, 260], [2200, -4200, 1200, 320],
        [-3200, 2600, 1100, 220], [4600, 2200, 980, 210]
      ].forEach(([hx, hz, hr, hh]) => {
        const hill = new THREE.Mesh(new THREE.ConeGeometry(hr, hh, 12), hillMat);
        hill.position.set(hx, hh * 0.45 - 5, hz);
        this.airportGroup.add(hill);
      });
    }

    // T16: hazy distant ridge line on the horizon (aerial perspective) for every airport.
    this.airportGroup.add(buildRidgeSilhouettes({
      center: [0, 0], angleFrom: -Math.PI * 0.95, angleTo: Math.PI * 0.35,
      baseColor: isSnow ? 0x8fa3ba : 0x4a5e70, hazeColor: isSnow ? 0xcadbee : 0xb8d2ea,
      layers: [{ dist: 9000, height: 420, rough: 0.55, haze: 0.6, seed: 31 }, { dist: 7800, height: 240, rough: 0.75, haze: 0.42, seed: 47 }]
    }));

    const addExtrudedPoly = (ptsXYZ, height, yBase, mat) => {
      if (!ptsXYZ || ptsXYZ.length < 3) return null;
      const shape = new THREE.Shape();
      shape.moveTo(ptsXYZ[0].x, -ptsXYZ[0].z);
      for (let i = 1; i < ptsXYZ.length; i++) shape.lineTo(ptsXYZ[i].x, -ptsXYZ[i].z);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = yBase;
      mesh.receiveShadow = true;
      this.airportGroup.add(mesh);
      return mesh;
    };

    const islandMat = new THREE.MeshStandardMaterial({ color: g.landColor, roughness: isSnow ? 0.58 : 0.88 });
    const isl1 = addExtrudedPoly(g.boundaryXYZ, isIsland ? 3.0 : 1.2, isIsland ? -3.0 : -1.2, islandMat);
    if (isl1) isl1.renderOrder = 1;
    if (g.secondaryIslandXYZ) {
      const isl2 = addExtrudedPoly(g.secondaryIslandXYZ, 3.0, -3.0, islandMat);
      if (isl2) isl2.renderOrder = 1;
    }

    if (g.bridgeXYZ && g.bridgeXYZ.length >= 2) {
      const p0 = g.bridgeXYZ[0], p1 = g.bridgeXYZ[1];
      const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(28, 4.5, len),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.5, metalness: 0.25 })
      );
      bridge.position.set((p0.x + p1.x) * 0.5, 9, (p0.z + p1.z) * 0.5);
      bridge.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z);
      this.airportGroup.add(bridge);
    }

    // RUNWAYS
    const edgeLightMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
    const papiRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const papiWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    for (const rwy of g.runwaysXYZ) {
      const rwyTex = makeGeoRunwayTexture(rwy.label, isSnow);
      const rwyMat = new THREE.MeshStandardMaterial({
        map: rwyTex,
        roughness: 0.72,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3
      });
      const rwyGroup = new THREE.Group();
      rwyGroup.position.set(rwy.cx, 0.42, rwy.cz);
      rwyGroup.rotation.y = rwy.rotY;

      const strip = new THREE.Mesh(new THREE.PlaneGeometry(rwy.widthM, rwy.actualLen), rwyMat);
      strip.rotation.x = -Math.PI / 2;
      strip.receiveShadow = true;
      strip.renderOrder = 4;
      rwyGroup.add(strip);

      const halfL = rwy.actualLen * 0.48;
      const halfW = rwy.widthM * 0.5 + 2.2;
      const step = 120;
      const count = Math.floor((halfL * 2) / step) * 2 + 4;
      const lightGeo = new THREE.SphereGeometry(1.15, 6, 6);
      const instLights = new THREE.InstancedMesh(lightGeo, edgeLightMat, count);
      const dummy = new THREE.Object3D();
      let idx = 0;
      for (let z = -halfL; z <= halfL; z += step) {
        for (const sx of [-halfW, halfW]) {
          if (idx >= count) break;
          dummy.position.set(sx, 0.9, z);
          dummy.updateMatrix();
          instLights.setMatrixAt(idx++, dummy.matrix);
        }
      }
      instLights.count = idx;
      rwyGroup.add(instLights);

      for (const endSign of [-1, 1]) {
        for (let p = 0; p < 4; p++) {
          const papi = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.4), p < 2 ? papiWhiteMat : papiRedMat);
          papi.position.set(-(halfW + 12 + p * 4.5) * endSign, 0.7, endSign * (halfL - 280));
          rwyGroup.add(papi);
        }
      }
      this.airportGroup.add(rwyGroup);
    }

    // TAXIWAYS
    const twyMat = new THREE.MeshStandardMaterial({
      color: 0x3b4453,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    const yellowMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5
    });
    const blackEdgeMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
    const redBoundMat = new THREE.MeshBasicMaterial({
      color: 0xef233c,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5
    });
    for (const tw of g.taxiwaysXYZ) {
      const isTaxilane = tw.kind === 'taxilane';
      for (let i = 0; i < tw.pointsXYZ.length - 1; i++) {
        const a = tw.pointsXYZ[i], b = tw.pointsXYZ[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.1) continue;
        const rot = Math.atan2(b.x - a.x, b.z - a.z);
        const twGrp = new THREE.Group();
        twGrp.position.set((a.x + b.x) * 0.5, isTaxilane ? 0.32 : 0.22, (a.z + b.z) * 0.5);
        twGrp.rotation.y = rot;
        if (!isTaxilane) {
          const seg = new THREE.Mesh(new THREE.PlaneGeometry(tw.widthM, len + tw.widthM * 0.4), twyMat);
          seg.rotation.x = -Math.PI / 2;
          seg.receiveShadow = true;
          seg.renderOrder = 2;
          twGrp.add(seg);
        } else {
          // Solid red boundary lines on both sides of concrete taxilanes (T09 R1 / T10 A4)
          [-tw.widthM * 0.5, tw.widthM * 0.5].forEach(ox => {
            const rb = new THREE.Mesh(new THREE.PlaneGeometry(0.42, len), redBoundMat);
            rb.rotation.x = -Math.PI / 2;
            rb.position.set(ox, 0.06, 0);
            rb.renderOrder = 5;
            twGrp.add(rb);
          });
        }
        // T10 C1: Yellow 0.15 m centerline with 0.15 m black border on each side (0.45 m total black backing)
        const blk = new THREE.Mesh(new THREE.PlaneGeometry(0.45, len), blackEdgeMat);
        blk.rotation.x = -Math.PI / 2;
        blk.position.y = 0.07;
        blk.renderOrder = 5;
        twGrp.add(blk);
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.15, len), yellowMat);
        line.rotation.x = -Math.PI / 2;
        line.position.y = 0.09;
        line.renderOrder = 6;
        twGrp.add(line);
        this.airportGroup.add(twGrp);
      }
    }

    // CONCRETE APRONS
    const apronMat = applyGroundWeathering(new THREE.MeshStandardMaterial({
      map: this.texApron,
      color: 0xeceeee,
      roughness: 0.82,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    }), { tag: 'apron_ta', strength: 1.0 });
    for (const apr of g.apronsXYZ) {
      const m = addExtrudedPoly(apr.pointsXYZ, 0.14, 0.14, apronMat);
      if (m) m.renderOrder = 3;
    }

    // GSE SERVICE ROAD
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
    const whiteMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6
    });
    // GSE SERVICE ROADS (T10 A4/C2: use full NGO gseRoadsXYZ when present, else legacy gseServiceRoadXYZ)
    const roadList = (g.gseRoadsXYZ && g.gseRoadsXYZ.length)
      ? g.gseRoadsXYZ
      : [{ widthM: 12, pointsXYZ: g.gseServiceRoadXYZ }];
    for (const rd of roadList) {
      const pts = rd.pointsXYZ || [];
      const rw = rd.widthM || 12;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.1) continue;
        const rot = Math.atan2(b.x - a.x, b.z - a.z);
        const rdGrp = new THREE.Group();
        rdGrp.position.set((a.x + b.x) * 0.5, 0.42, (a.z + b.z) * 0.5);
        rdGrp.rotation.y = rot;
        const rMesh = new THREE.Mesh(new THREE.PlaneGeometry(rw, len), roadMat);
        rMesh.rotation.x = -Math.PI / 2;
        rMesh.receiveShadow = true;
        rMesh.renderOrder = 4;
        rdGrp.add(rMesh);

        const cl = new THREE.Mesh(new THREE.PlaneGeometry(0.32, len), whiteMat);
        cl.rotation.x = -Math.PI / 2;
        cl.position.y = 0.05;
        cl.renderOrder = 6;
        rdGrp.add(cl);
        this.airportGroup.add(rdGrp);
      }
    }

    // TERMINALS
    for (const tm of g.terminalsXYZ) {
      const tg = new THREE.Group();
      tg.position.set(tm.pos.x, 0, tm.pos.z);
      tg.rotation.y = -(tm.rotDeg * Math.PI) / 180;

      const wallMat = new THREE.MeshStandardMaterial({ map: this.texGlass, color: 0xdbeafe, roughness: 0.25, metalness: 0.45 });
      const roofMat = new THREE.MeshStandardMaterial({ color: tm.color || 0xe2e8f0, roughness: 0.48, metalness: 0.22 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(tm.widthM, tm.heightM, tm.depthM), [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]);
      body.position.y = tm.heightM * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      tg.add(body);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(tm.widthM + 8, 2.2, tm.depthM + 8), roofMat);
      roof.position.y = tm.heightM + 1.1;
      roof.castShadow = true;
      tg.add(roof);

      this.airportGroup.add(tg);
    }

    // ATC CONTROL TOWER
    const tw = g.atcTowerXYZ;
    const towerGroup = new THREE.Group();
    towerGroup.position.set(tw.pos.x, 0, tw.pos.z);
    const shaftH = tw.heightM - 10;
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(5.5, 8.2, shaftH, 12),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 })
    );
    shaft.position.y = shaftH * 0.5;
    shaft.castShadow = true;
    towerGroup.add(shaft);

    const cab = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 8.5, 8.5, 8),
      new THREE.MeshPhysicalMaterial({ color: 0x0f2b4c, roughness: 0.1, metalness: 0.82, clearcoat: 1.0 })
    );
    cab.position.y = shaftH + 4.2;
    towerGroup.add(cab);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(12.2, 12.2, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
    );
    cap.position.y = shaftH + 9.2;
    towerGroup.add(cap);

    const radar = new THREE.Mesh(
      new THREE.BoxGeometry(7.5, 1.6, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
    );
    radar.position.y = shaftH + 12.5;
    towerGroup.add(radar);
    this.radarDish = radar;
    this.airportGroup.add(towerGroup);

    // T10 R6: ALL 99 STAND MARKINGS FROM g.standMarkingsXYZ (batched into 4 merged BufferGeometries — identical to 3D Airport!)
    if (g.standMarkingsXYZ && g.standMarkingsXYZ.length) {
      const redQuads = [];
      const blkQuads = [];
      const yelQuads = [];
      const bluQuads = [];
      const pushQ = (arr, a, b, thick, y) => {
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.05) return;
        arr.push({ cx: (a.x + b.x) * 0.5, cz: (a.z + b.z) * 0.5, w: thick, d: len + thick * 0.3, rotY: Math.atan2(b.x - a.x, b.z - a.z), y });
      };
      const buildMerged = (quads, color, renderOrder, polyOff) => {
        const n = quads.length;
        if (!n) return;
        const pos = new Float32Array(n * 12);
        const idx = new (n * 4 > 65535 ? Uint32Array : Uint16Array)(n * 6);
        for (let i = 0; i < n; i++) {
          const q = quads[i], hw = q.w * 0.5, hd = q.d * 0.5;
          const s = Math.sin(q.rotY), c = Math.cos(q.rotY);
          const cs = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
          for (let k = 0; k < 4; k++) {
            const [lx, lz] = cs[k], v = (i * 4 + k) * 3;
            pos[v] = q.cx + lx * c + lz * s;
            pos[v + 1] = q.y;
            pos[v + 2] = q.cz - lx * s + lz * c;
          }
          const b = i * 4, o = i * 6;
          idx[o] = b; idx[o + 1] = b + 2; idx[o + 2] = b + 1;
          idx[o + 3] = b; idx[o + 4] = b + 3; idx[o + 5] = b + 2;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        const mat = new THREE.MeshBasicMaterial({ color, depthWrite: false, polygonOffset: true, polygonOffsetFactor: polyOff, polygonOffsetUnits: polyOff });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = renderOrder;
        this.airportGroup.add(mesh);
      };

      for (const mk of g.standMarkingsXYZ) {
        if (mk.mars) {
          if (mk.lead && mk.lead.length === 2) pushQ(bluQuads, mk.lead[0], mk.lead[1], 0.36, 0.514);
          if (mk.stopBar && mk.stopBar.length === 2) pushQ(bluQuads, mk.stopBar[0], mk.stopBar[1], 0.55, 0.516);
          continue;
        }
        if (mk.lead && mk.lead.length === 2) {
          pushQ(blkQuads, mk.lead[0], mk.lead[1], 0.52, 0.509);
          pushQ(yelQuads, mk.lead[0], mk.lead[1], 0.22, 0.512);
        }
        if (mk.stopBar && mk.stopBar.length === 2) {
          pushQ(yelQuads, mk.stopBar[0], mk.stopBar[1], 0.48, 0.514);
        }
        if (mk.era && mk.era.length >= 2) {
          for (let i = 0; i < mk.era.length - 1; i++) {
            pushQ(redQuads, mk.era[i], mk.era[i + 1], 0.42, 0.516);
          }
        }
      }
      buildMerged(blkQuads, 0x0f172a, 5, -5);
      buildMerged(yelQuads, 0xfacc15, 6, -6);
      buildMerged(bluQuads, 0x3b82f6, 6, -6);
      buildMerged(redQuads, 0xef233c, 6, -7);
    } else {
      // Non-NGO airports (HND/NRT/KIX/CTS): compact operational markings per non-active stand
      for (const sp of g.spotsXYZ) {
        if (this.activeSpot && sp.id === this.activeSpot.id) continue;
        const sg = new THREE.Group();
        sg.position.set(sp.pos.x, 0.50, sp.pos.z);
        sg.rotation.y = sp.rotY;
        const isWb = sp.widebodyCapable !== false;
        populateTextbookSpotMarkings(sg, {
          halfL: isWb ? 33.5 : 22.0,
          halfSpan: isWb ? 31.5 : 18.0,
          fuseR: isWb ? 2.95 : 1.95,
          hasPbb: sp.hasPbb !== false,
          spotLabel: sp.id
        });
        this.airportGroup.add(sg);
      }
    }

    // LIVE AMBIENT AIRSIDE & TAXIWAY TRAFFIC + PARKED NEIGHBOR FLEET (T10 R8: exact shared parkedFleetXYZ on NGO!)
    this.ambientTraffic = [];
    if (g.parkedFleetXYZ && g.parkedFleetXYZ.length) {
      const activeStandNo = this.activeSpot ? String(this.activeSpot.standNo || this.activeSpot.id.replace(/^S0?/, '')) : '';
      g.parkedFleetXYZ.forEach(pf => {
        if (String(pf.no) === activeStandNo) return;
        const prof = AIRCRAFT_PROFILES[pf.prof] || AIRCRAFT_PROFILES.A320;
        const spec = AIRCRAFT_3D_SPECS[pf.prof] || AIRCRAFT_3D_SPECS.A320;
        const parked = createFleetAircraft3D(pf.prof, pf.liveryId, prof.visual3d);
        const ctr = ngoAircraftCenterXYZ(pf, (spec && spec.lengthM) || 37.6);
        parked.position.set(ctr.x, 0.30, ctr.z);
        parked.rotation.y = pf.rotY;
        this.airportGroup.add(parked);
      });
    } else {
      const nonActiveSpots = g.spotsXYZ.filter(s => !this.activeSpot || s.id !== this.activeSpot.id);
      nonActiveSpots.filter((_, i) => i % 2 === 1).slice(0, 5).forEach((sp, idx) => {
        const profKey = sp.terminal === 'CARGO' ? 'B77F' : 'B738';
        const prof = AIRCRAFT_PROFILES[profKey] || AIRCRAFT_PROFILES.B738;
        const liv = idx % 2 === 0 ? 'ANA' : 'JAL';
        const parked = createFleetAircraft3D(prof.id || 'A320', liv, prof.visual3d);
        parked.position.set(sp.pos.x, 0.30, sp.pos.z);
        parked.rotation.y = sp.rotY;
        this.airportGroup.add(parked);
      });
    }

    if (g.taxiwaysXYZ && g.taxiwaysXYZ.length > 0 && g.taxiwaysXYZ[0].pointsXYZ.length >= 2) {
      const twyJet = createFleetAircraft3D('A320', 'ANA');
      this.airportGroup.add(twyJet);
      this.ambientTraffic.push({
        mesh: twyJet,
        pts: g.taxiwaysXYZ[0].pointsXYZ,
        speed: 0.0085,
        offset: 0.18,
        y: 0.30,
        latOff: 0
      });
    }
    if (g.gseServiceRoadXYZ && g.gseServiceRoadXYZ.length >= 2) {
      [
        { mesh: buildTurnaroundGseMesh('dolly_train', 1.0), speed: 0.014, offset: 0.12, latOff: -2.8, rev: false },
        { mesh: buildTurnaroundGseMesh('dolly_train', 1.0), speed: 0.013, offset: 0.62, latOff: 2.8, rev: true },
        { mesh: buildTurnaroundGseMesh('fuel', 2.4), speed: 0.019, offset: 0.45, latOff: -2.8, rev: false }
      ].forEach(cfg => {
        const pts = cfg.rev ? [...g.gseServiceRoadXYZ].reverse() : g.gseServiceRoadXYZ;
        this.airportGroup.add(cfg.mesh);
        this.ambientTraffic.push({
          mesh: cfg.mesh,
          pts,
          speed: cfg.speed,
          offset: cfg.offset,
          y: 0.50,
          latOff: cfg.latOff
        });
      });
    }
  }

  // -------------------------------------------------------------------
  // REBUILD ACTIVE AIRCRAFT + TEXTBOOK ERA/ESA/PBB + GSE FLEET + 3D CREW
  // -------------------------------------------------------------------
  _rebuildSpotAircraftAndGse() {
    while (this.spotOpsGroup.children.length) this.spotOpsGroup.remove(this.spotOpsGroup.children[0]);
    this.gseActors = {};
    this.crewActors = {};
    this.pbbActor = null;

    const sp = this.activeSpot;
    if (!sp) return;

    const ctr = this._getActiveSpotCenter();
    this.spotOpsGroup.position.set(ctr.x, 0.30, ctr.z);
    this.spotOpsGroup.rotation.y = sp.rotY;

    this.sunLight.target.position.set(ctr.x, 0, ctr.z);
    this.sunLight.position.set(ctr.x + 260, 390, ctr.z + 220);

    const spec = AIRCRAFT_3D_SPECS[this.aircraftType];
    const ap = spec.attachPoints;
    const halfL = spec.lengthM * 0.5;
    const halfSpan = spec.wingspanM * 0.5;
    const fuseR = spec.fuseRadius;
    const hasPbb = sp.hasPbb !== false;

    // 1. Active Spot Textbook Markings (Wing-hugging Open-Back ERA + White-Dashed ESA + PBB Hatched Zone + 4 Color Pits!)
    const markGrp = new THREE.Group();
    markGrp.position.y = 0.20;
    populateTextbookSpotMarkings(markGrp, {
      halfL,
      halfSpan,
      fuseR,
      hasPbb,
      spotLabel: sp.id
    });

    // 4 Official Color-Coded Apron Utility Pits (別添2 p.131: White=Hydrant, Red=Earth, Blue=GPU, Yellow=PC-Air)
    const addPit = (x, z, col, size = 1.15) => {
      const p = new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({ color: col, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7 })
      );
      p.rotation.x = -Math.PI / 2;
      p.position.set(x, 0.025, z);
      p.renderOrder = 7;
      markGrp.add(p);
    };
    addPit(ap.fuelPort.x + 1.1, ap.fuelPort.z - 0.8, 0xf8fafc, 1.35);  // White Hydrant Fuel Pit!
    addPit(ap.fuelPort.x - 1.2, ap.fuelPort.z + 1.4, 0xef4444, 0.72);  // Red Bonding/Earth Point!
    addPit(-2.8, ap.noseGear.z + 1.6, 0xef4444, 0.68);                 // Nose Earth Point!
    addPit(ap.gpuPort.dockX - 0.6, ap.gpuPort.z + 1.2, 0x2563eb, 1.05);// Blue GPU Pit!
    addPit(fuseR + 3.8, ap.doorL1.z - 2.0, 0xfacc15, 1.05);            // Yellow PC-Air Pit!
    this.spotOpsGroup.add(markGrp);

    // 2. Real Sculpted GLB Airliner (Flush Livery + Openable Cargo/Galley Doors) + Jet Blast Danger Zone
    this.aircraftMesh = createProceduralAirliner3D(this.aircraftType, this.liveryId);
    this.blastZone = createJetBlastHazardZone3D(spec);
    this.aircraftMesh.add(this.blastZone);
    this.spotOpsGroup.add(this.aircraftMesh);

    // 3. Wheel Chocks (Nose + Left/Right Main Gear) & Textbook 6-Point Safety Cones
    const chocks = new THREE.Group();
    const chockMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
    const addChock = (x, z) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.32), chockMat);
      c.position.set(x, 0.14, z);
      chocks.add(c);
    };
    addChock(0, ap.noseGear.z + 0.68);
    addChock(0, ap.noseGear.z - 0.68);
    addChock(-spec.mainGearTrackX, spec.mainGearZOffset + 1.35);
    addChock(-spec.mainGearTrackX, spec.mainGearZOffset - 1.35);
    addChock(spec.mainGearTrackX, spec.mainGearZOffset + 1.35);
    addChock(spec.mainGearTrackX, spec.mainGearZOffset - 1.35);

    [
      [0, halfL + 2.2], [0, -(halfL + 2.2)],
      [halfSpan + 1.5, -halfSpan * 0.22], [-(halfSpan + 1.5), -halfSpan * 0.22],
      [spec.engineSpanX, spec.engineZOffset + 4.2], [-spec.engineSpanX, spec.engineZOffset + 4.2]
    ].forEach(([cx, cz]) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.08, 8), coneMat);
      cone.position.set(cx, 0.54, cz);
      chocks.add(cone);
    });
    chocks.visible = false;
    this.chocksGroup = chocks;
    this.spotOpsGroup.add(chocks);

    // 4. Articulated Telescoping 3D Passenger Boarding Bridge (PBB / 搭乗橋) on PBB-equipped Stands!
    const bodyW = fuseR + 6.8;
    const wingW = halfSpan + 3.8;
    if (hasPbb) {
      const rotX = bodyW + 14.2;
      const rotZ = ap.doorL1.z + 2.2;
      const doorX = ap.doorL1.x;
      const doorZ = ap.doorL1.z;
      const doorH = ap.doorL1.y;

      const pbbGrp = new THREE.Group();
      const rotunda = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.2, doorH + 3.2, 16),
        new THREE.MeshStandardMaterial({ color: 0xdbe4ef, roughness: 0.35, metalness: 0.25 })
      );
      rotunda.position.set(rotX, (doorH + 3.2) * 0.5, rotZ);
      rotunda.castShadow = true;
      pbbGrp.add(rotunda);

      // Fixed walkway linking Rotunda toward Terminal
      const linkWalk = new THREE.Mesh(
        new THREE.BoxGeometry(8.5, 3.0, 3.2),
        new THREE.MeshStandardMaterial({ map: this.texGlass, color: 0xdbeafe, roughness: 0.25, metalness: 0.45 })
      );
      linkWalk.position.set(rotX + 4.5, doorH + 1.35, rotZ + 1.8);
      linkWalk.rotation.y = -0.35;
      pbbGrp.add(linkWalk);

      const tunnel = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 2.85, 1.0),
        new THREE.MeshStandardMaterial({ map: this.texGlass, color: 0xe2e8f0, roughness: 0.22, metalness: 0.45 })
      );
      tunnel.castShadow = true;
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(2.78, 3.05, 0.95),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
      );
      const bogie = new THREE.Group();
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, doorH + 0.4, 10),
        new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5 })
      );
      leg.position.y = (doorH + 0.4) * 0.5;
      const bWheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
      [-0.65, 0.65].forEach(wz => {
        const bw = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.28, 12), bWheelMat);
        bw.position.set(0, 0.45, wz);
        bogie.add(bw);
      });
      bogie.add(leg);
      pbbGrp.add(tunnel, canopy, bogie);
      this.spotOpsGroup.add(pbbGrp);

      this.pbbActor = {
        group: pbbGrp,
        tunnel,
        canopy,
        bogie,
        rotX,
        rotZ,
        doorX,
        doorZ,
        doorH,
        standbyX: bodyW + 11.2,
        standbyZ: ap.doorL1.z,
        ext: 0,
        active: false
      };
      this._updateSpotPbb(0);
    }

    // 5. Register All Authentic GSE Vehicles — Staged VISIBLY in White-Dashed ESA Bays Outside Red ERA!
    const registerGse = (id, kind, targetY, waypoints, finalYaw, extra = {}) => {
      const mesh = buildTurnaroundGseMesh(kind, targetY, extra);
      mesh.position.set(waypoints[0].x, 0, waypoints[0].z);
      mesh.rotation.y = extra.stageYaw ?? finalYaw;
      mesh.visible = true; // Visible inside ESA staging box outside ERA just like a real ramp!
      this.spotOpsGroup.add(mesh);
      this.gseActors[id] = {
        id,
        kind,
        mesh,
        waypoints,
        finalYaw,
        stageYaw: extra.stageYaw ?? finalYaw,
        progress: 0,
        brakeHoldTimer: 0,
        active: false
      };
    };

    // All GSE staged strictly in Forward-of-Wing ESA bays (z >= wingRootLeadZ + 3.5, outside red ERA).
    // Aft-docking vehicles route wide around the wingtips (clearX = ±(halfSpan + 5.8)) ONLY after chocks & beacon OFF.
    const stbdInnerX = -(bodyW + 6.0);
    const stbdMidX = -(bodyW + 13.5);
    const stbdOuterX = -(wingW + 4.5);
    const portInnerX = bodyW + 6.5;
    const portOuterX = bodyW + 15.0;
    const clearStbdX = -(halfSpan + 5.8);
    const clearPortX = halfSpan + 5.8;
    const fwdZTop = halfL + 8.0;
    const fwdZMid = Math.max(halfL * 0.62, halfL * 0.36 + 5.5);
    const fwdZLow = Math.max(halfL * 0.48, halfL * 0.36 + 3.8);

    // Only spawn Passenger Stairs on remote/LCC non-PBB stands!
    if (!hasPbb) {
      registerGse('stairsL1', 'stairs', ap.doorL1.y, [
        { x: portInnerX, z: halfL + 4.8 },
        { x: ap.doorL1.x + 9.2, z: ap.doorL1.z },
        { x: ap.doorL1.x + 3.55, z: ap.doorL1.z }
      ], -Math.PI / 2, { stageYaw: -Math.PI / 2 });
    }

    // GPU Cart -> Starboard Nose (gpuPort)
    registerGse('gpu', 'gpu', ap.gpuPort.y, [
      { x: stbdInnerX, z: fwdZTop },
      { x: -(fuseR + 6.8), z: ap.gpuPort.z + 2.8 },
      { x: -(fuseR + 3.2), z: ap.gpuPort.z + 1.2 }
    ], Math.PI * 0.36, { stageYaw: Math.PI * 0.5 });

    // Catering Food Loader -> Starboard Forward Galley Door R1
    registerGse('cateringR1', 'catering', ap.doorR1.y, [
      { x: stbdInnerX, z: fwdZTop - 4.2 },
      { x: ap.doorR1.x - 9.2, z: ap.doorR1.z },
      { x: ap.doorR1.x - 3.72, z: ap.doorR1.z }
    ], Math.PI / 2, { stageYaw: Math.PI / 2 });

    // Cabin Cleaning Lift Truck -> Port Aft Door L4 (staged in Port-Forward ESA, routes around Port wingtip!)
    registerGse('cabinCleanL4', 'cabinClean', ap.doorL4.y, [
      { x: portOuterX, z: halfL + 5.2 },
      { x: clearPortX, z: halfL + 5.2 },
      { x: clearPortX, z: ap.doorL4.z },
      { x: ap.doorL4.x + 3.72, z: ap.doorL4.z }
    ], -Math.PI / 2, { stageYaw: -Math.PI / 2 });

    // Forward Cargo Loader -> cargoFwd
    const cargoKind = ap.cargoFwd.gseKind || 'belt';
    const fwdDockDist = cargoKind === 'highloader' ? 4.15 : 3.35;
    registerGse('cargoFwd', cargoKind, ap.cargoFwd.y, [
      { x: stbdInnerX, z: fwdZMid },
      { x: ap.cargoFwd.x - 9.5, z: ap.cargoFwd.z },
      { x: ap.cargoFwd.x - fwdDockDist, z: ap.cargoFwd.z }
    ], Math.PI / 2, { stageYaw: Math.PI / 2, uldCode: spec.uldCode });

    // TT Tractor + 2 Container Dollies behind Fwd Loader
    if (cargoKind === 'highloader') {
      registerGse('dollyFwd', 'dolly_train', 1.0, [
        { x: stbdMidX, z: fwdZTop - 1.0 },
        { x: ap.cargoFwd.x - 11.5, z: ap.cargoFwd.z + 6.0 },
        { x: ap.cargoFwd.x - 9.8, z: ap.cargoFwd.z - 0.5 }
      ], 0, { stageYaw: 0 });
    }

    // Aft Cargo Loader -> cargoAft (staged in Starboard-Forward ESA, routes around Starboard wingtip!)
    registerGse('cargoAft', cargoKind, ap.cargoAft.y, [
      { x: stbdMidX, z: fwdZLow + 1.0 },
      { x: clearStbdX, z: fwdZLow + 1.0 },
      { x: clearStbdX, z: ap.cargoAft.z },
      { x: ap.cargoAft.x - fwdDockDist, z: ap.cargoAft.z }
    ], Math.PI / 2, { stageYaw: Math.PI / 2, uldCode: spec.uldCode });

    // Aft Bulk Belt Loader + TT Baggage Cart Train -> bulkDoor (staged forward of wing, routes around wingtip!)
    registerGse('bulkBelt', 'belt', ap.bulkDoor.y, [
      { x: stbdOuterX, z: fwdZTop - 3.5 },
      { x: clearStbdX, z: ap.bulkDoor.z - 1.5 },
      { x: ap.bulkDoor.x - 3.35, z: ap.bulkDoor.z - 0.6 }
    ], Math.PI * 0.44, { stageYaw: Math.PI / 2 });

    registerGse('dollyBulk', 'dolly_train', 1.0, [
      { x: stbdOuterX - 4.5, z: fwdZTop - 1.0 },
      { x: clearStbdX, z: ap.bulkDoor.z - 5.5 },
      { x: ap.bulkDoor.x - 8.6, z: ap.bulkDoor.z - 1.2 }
    ], 0, { stageYaw: 0 });

    // Hydrant Fuel Servicer -> Under Starboard Wing (staged forward of wing, routes around wingtip!)
    registerGse('fuel', 'fuel', ap.fuelPort.y, [
      { x: stbdOuterX, z: fwdZMid },
      { x: clearStbdX, z: ap.fuelPort.z - 8.5 },
      { x: ap.fuelPort.x, z: ap.fuelPort.z + 1.85 }
    ], 0, { stageYaw: 0 });

    // Lavatory Truck (Starboard Tailcone) & Potable Water Truck (Port Aft) — staged forward of wings!
    registerGse('lav', 'lav', ap.lavPort.y, [
      { x: stbdOuterX, z: fwdZLow },
      { x: clearStbdX, z: ap.lavPort.z },
      { x: ap.lavPort.x - 3.35, z: ap.lavPort.z }
    ], Math.PI / 2, { stageYaw: Math.PI / 2 });

    registerGse('water', 'water', ap.waterPort.y, [
      { x: portOuterX + 5.5, z: halfL + 5.2 },
      { x: clearPortX, z: ap.waterPort.z },
      { x: ap.waterPort.x + 3.35, z: ap.waterPort.z }
    ], -Math.PI / 2, { stageYaw: -Math.PI / 2 });

    // Pushback Tractor + Towbar -> Staged in Port-Forward ESA until pushback!
    registerGse('tug', 'tug', 0.6, [
      { x: portInnerX, z: halfL + 8.5 },
      { x: 0, z: halfL + 9.5 },
      { x: 0, z: ap.noseGear.z + 7.15 }
    ], Math.PI, { stageYaw: -Math.PI / 2 });

    // 6. Articulated 3D Ground Crew Team (strictly outside ERA & wing-sweep corridor during aircraft movement!)
    const addCrew = (id, role, x, z, yaw) => {
      const c = createArticulatedCrew3D(role);
      c.position.set(x, 0, z);
      c.rotation.y = yaw;
      this.spotOpsGroup.add(c);
      this.crewActors[id] = c;
    };
    addCrew('marshaller', 'marshaller', 0, halfL + 8.8, Math.PI);
    addCrew('watchmanL',  'watchman',   halfSpan + 4.8, -2.5, Math.PI);
    addCrew('watchmanR',  'watchman',  -(halfSpan + 4.8), -2.5, Math.PI);
    addCrew('headset',    'headset',   -(bodyW + 2.8), halfL + 2.8, Math.PI * 0.65);
    addCrew('guidemanFwd','guideman',   ap.cargoFwd.x - 6.2, ap.cargoFwd.z + 3.2, -Math.PI / 2);
    addCrew('guidemanCat','guideman',   ap.doorR1.x - 5.8, ap.doorR1.z + 2.8, -Math.PI / 2);
    addCrew('loadmaster', 'loadmaster', ap.cargoFwd.x - 8.2, (ap.cargoFwd.z + ap.cargoAft.z) * 0.5, Math.PI / 2);
    addCrew('fueler',     'fueler',     ap.fuelPort.x - 3.2, ap.fuelPort.z + 1.5, Math.PI * 0.5);

    this.syncTurnaroundSteps(Array.from(this.doneSteps));
  }

  _updateSpotPbb(ext) {
    const p = this.pbbActor;
    if (!p) return;
    p.ext = ext;
    const tipX = p.standbyX + (p.doorX + 0.55 - p.standbyX) * ext;
    const tipZ = p.standbyZ + (p.doorZ - p.standbyZ) * ext;
    const dx = tipX - p.rotX;
    const dz = tipZ - p.rotZ;
    const len = Math.max(3.5, Math.hypot(dx, dz));
    const yaw = Math.atan2(dx, dz);
    p.tunnel.scale.z = len;
    p.tunnel.position.set((p.rotX + tipX) * 0.5, p.doorH + 1.32, (p.rotZ + tipZ) * 0.5);
    p.tunnel.rotation.y = yaw;
    p.canopy.position.set(tipX, p.doorH + 1.38, tipZ);
    p.canopy.rotation.y = yaw;
    p.bogie.position.set(tipX + (p.rotX - tipX) * 0.22, 0, tipZ + (p.rotZ - tipZ) * 0.22);
  }

  _samplePolyline(pts, t) {
    if (pts.length === 1) return { x: pts[0].x, z: pts[0].z, yaw: 0 };
    const segLens = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
      segLens.push(l);
      total += l;
    }
    const targetDist = Math.max(0, Math.min(1, t)) * total;
    let accum = 0;
    for (let i = 0; i < segLens.length; i++) {
      if (accum + segLens[i] >= targetDist || i === segLens.length - 1) {
        const localT = segLens[i] > 0.001 ? (targetDist - accum) / segLens[i] : 1;
        const a = pts[i], b = pts[i + 1];
        return {
          x: a.x + (b.x - a.x) * localT,
          z: a.z + (b.z - a.z) * localT,
          yaw: Math.atan2(b.x - a.x, b.z - a.z)
        };
      }
      accum += segLens[i];
    }
    const last = pts[pts.length - 1];
    return { x: last.x, z: last.z, yaw: 0 };
  }

  start() {
    if (this.rafId || this.disposed) return;
    this.lastTime = performance.now();
    const tick = now => {
      if (this.disposed) { this.rafId = null; return; }
      const dt = Math.min(0.05, (now - this.lastTime) * 0.001);
      this.lastTime = now;
      this.update(dt, now * 0.001);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setShowBlastZone(flag) {
    this.showBlastZone = Boolean(flag);
  }

  update(dt, timeSec) {
    const w = this.canvas.clientWidth || 720;
    const h = this.canvas.clientHeight || 400;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }

    this.waterUniforms.uTime.value = timeSec;
    if (this.radarDish) this.radarDish.rotation.y += dt * 1.4;
    if (this.ambientTraffic && this.ambientTraffic.length) {
      for (const item of this.ambientTraffic) {
        const u = (timeSec * item.speed + item.offset) % 1.0;
        const pose = this._samplePolyline(item.pts, u);
        const nx = pose.x + Math.cos(pose.yaw) * (item.latOff || 0);
        const nz = pose.z - Math.sin(pose.yaw) * (item.latOff || 0);
        item.mesh.position.set(nx, item.y || 0.3, nz);
        item.mesh.rotation.y = pose.yaw;
      }
    }

    const has = id => this.doneSteps.has(id);
    const beaconOn = !has('chock') || this.pushbackActive;
    const cargoOpen = (has('unload') || has('load')) && !this.pushbackActive;
    const galleyOpen = has('clean') && !this.pushbackActive;

    animateAircraft3D(this.aircraftMesh, timeSec, {
      dt,
      enginesRunning: !has('chock') || this.pushbackProgress > 0.45,
      beaconOn,
      strobeOn: this.pushbackProgress > 0.55,
      cargoOpen,
      galleyOpen
    });
    if (this.blastZone) {
      animateJetBlastZone3D(this.blastZone, timeSec, this.showBlastZone && beaconOn);
    }

    // Animate PBB Docking / Retracting onto Port L1 Door
    if (this.pbbActor) {
      const targetExt = this.pbbActor.active ? 1.0 : 0.0;
      const nextExt = this.pbbActor.ext + Math.sign(targetExt - this.pbbActor.ext) * Math.min(Math.abs(targetExt - this.pbbActor.ext), dt * 0.35);
      this._updateSpotPbb(nextExt);
    }

    // Update All GSE Vehicles: ESA Staging -> Approach -> Mandatory 5m Brake-Check Pause -> Final Slow Dock -> Mechanical Operations!
    for (const actor of Object.values(this.gseActors)) {
      const targetP = actor.active ? 1 : 0;
      if (actor.active && actor.progress < 1) {
        // Mandatory 5m Brake-Check Full Stop at waypoint 1 (progress ~ 0.68)!
        if (actor.progress >= 0.66 && actor.progress <= 0.70 && actor.brakeHoldTimer < 0.75 && actor.kind !== 'dolly_train') {
          actor.brakeHoldTimer += dt;
        } else {
          // ≤15 km/h outside 5m, creeping ≤10 km/h inside 5m!
          const spd = actor.progress > 0.68 ? 0.20 : 0.34;
          actor.progress = Math.min(1, actor.progress + dt * spd);
        }
      } else if (!actor.active && actor.progress > 0) {
        actor.brakeHoldTimer = 0;
        actor.progress = Math.max(0, actor.progress - dt * 0.38);
      }

      const m = actor.mesh;
      const ud = m.userData || {};
      const docked = actor.active && actor.progress >= 0.98;

      if (!(actor.id === 'tug' && this.pushbackProgress > 0.01)) {
        const pose = this._samplePolyline(actor.waypoints, actor.progress);
        m.position.set(pose.x, 0, pose.z);
        if (actor.progress <= 0.02) {
          m.rotation.y = actor.stageYaw;
        } else if (actor.progress >= 0.94) {
          m.rotation.y = actor.finalYaw;
        } else {
          m.rotation.y = pose.yaw;
        }
      }

      // Spin GSE wheels while driving
      const moving = actor.progress > 0.02 && actor.progress < 0.98 && !(actor.brakeHoldTimer > 0 && actor.brakeHoldTimer < 0.75);
      if (ud.wheels && moving) {
        ud.wheels.forEach(wh => { wh.rotation.x += dt * 4.5; });
      }

      // Deploy Outriggers & Mechanical Lifts / Hoses / Suitcases / ULDs when Docked!
      if (ud.outriggers) {
        ud.outriggers.forEach(rg => {
          rg.group.visible = docked;
          const targetSc = docked ? 1.0 : 0.01;
          rg.group.scale.x += (targetSc - rg.group.scale.x) * Math.min(1, dt * 6);
        });
      }
      if (actor.kind === 'catering' || actor.kind === 'cabinClean') {
        const goalY = docked ? ud.dockFloorY : ud.restY;
        ud.vanGroup.position.y += (goalY - ud.vanGroup.position.y) * Math.min(1, dt * 2.8);
        ud.scissorPivot.scale.y = Math.max(0.25, (ud.vanGroup.position.y - 0.92));
      } else if (actor.kind === 'highloader') {
        const bridgeGoal = docked ? ud.sillY : 0.85;
        ud.bridgeGroup.position.y += (bridgeGoal - ud.bridgeGroup.position.y) * Math.min(1, dt * 3.2);
        if (docked) {
          // Realistic ULD Loading / Offloading Cycle: Lift platform rises to sillY -> ULD rolls across bridge -> lowers to dolly!
          const cyc = (timeSec * 0.22 + (actor.id === 'cargoAft' ? 0.5 : 0)) % 1.0;
          let liftFrac = 0, uldZ = 0;
          if (cyc < 0.32) {
            liftFrac = cyc / 0.32;
            uldZ = has('load') ? -0.3 : 2.8;
          } else if (cyc < 0.62) {
            liftFrac = 1.0;
            const slide = (cyc - 0.32) / 0.30;
            uldZ = has('load') ? (-0.3 + slide * 3.8) : (3.5 - slide * 3.8);
          } else if (cyc < 0.88) {
            liftFrac = 1.0 - (cyc - 0.62) / 0.26;
            uldZ = has('load') ? 3.5 : -0.3;
          } else {
            liftFrac = 0;
            uldZ = -0.3;
          }
          const platY = 0.62 + liftFrac * (ud.sillY - 0.62);
          ud.mainPlat.position.y = platY;
          ud.scissorMesh.scale.y = Math.max(0.25, platY - 0.42);
          ud.scissorMesh.position.y = 0.42 + ud.scissorMesh.scale.y * 0.5;
          ud.uldGrp.visible = !(has('load') && cyc >= 0.62);
          ud.uldGrp.position.z = uldZ;
        } else {
          ud.mainPlat.position.y += (0.68 - ud.mainPlat.position.y) * Math.min(1, dt * 4);
          ud.scissorMesh.scale.y = 0.35;
          ud.uldGrp.visible = true;
          ud.uldGrp.position.z = 0;
        }
      } else if (actor.kind === 'belt') {
        const goalAng = docked ? ud.dockAng : ud.restAng;
        const curAng = -ud.boomGroup.rotation.x;
        ud.boomGroup.rotation.x = -(curAng + (goalAng - curAng) * Math.min(1, dt * 3.5));
        ud.bags.forEach((bag, bi) => {
          bag.visible = docked;
          if (docked) {
            const dir = has('load') ? 1 : -1;
            const raw = ((bi * 0.25 + timeSec * 0.26 * dir) % 1.0 + 1.0) % 1.0;
            bag.position.z = 0.55 + raw * (ud.boomLen - 1.1);
          }
        });
      } else if (actor.kind === 'fuel') {
        const goalDeck = docked ? ud.dockDeckY : 1.55;
        ud.liftDeck.position.y += (goalDeck - ud.liftDeck.position.y) * Math.min(1, dt * 3.0);
        ud.fuelHookups.visible = docked;
      } else if (actor.kind === 'gpu') {
        ud.cableGrp.visible = docked;
      } else if (actor.kind === 'lav' || actor.kind === 'water') {
        const goalL = docked ? ud.dockLiftY : 1.05;
        ud.serviceLift.position.y += (goalL - ud.serviceLift.position.y) * Math.min(1, dt * 3.0);
        ud.serviceHose.visible = docked;
      } else if (actor.kind === 'tug' && ud.beacon) {
        ud.beacon.visible = !actor.active || Math.floor(timeSec * 4) % 2 === 0;
      }
    }

    // Physical Pushback Animation + Articulated Ground Crew Choreography!
    const spec = AIRCRAFT_3D_SPECS[this.aircraftType];
    const ap = spec.attachPoints;
    const halfL = spec.lengthM * 0.5;
    const halfSpan = spec.wingspanM * 0.5;
    const bodyW = spec.fuseRadius + 6.8;

    let acX = 0, acZ = 0, acYaw = 0;
    if (this.pushbackActive && this.gseActors.tug && this.gseActors.tug.progress >= 0.98) {
      this.pushbackProgress = Math.min(1, this.pushbackProgress + dt * 0.12);
      const pb = this.pushbackProgress;
      const straightBack = Math.min(pb * 1.55, 1) * 28;
      const turnPhase = Math.max(0, (pb - 0.36) / 0.64);
      acYaw = turnPhase * 1.18;
      acX = -Math.sin(acYaw) * turnPhase * 22;
      acZ = -straightBack - turnPhase * 24;

      if (this.aircraftMesh) {
        this.aircraftMesh.position.set(acX, 0, acZ);
        this.aircraftMesh.rotation.y = acYaw;
      }
      const tugDist = ap.noseGear.z + 7.15;
      const tugMesh = this.gseActors.tug.mesh;
      if (pb < 0.86) {
        tugMesh.position.set(acX + Math.sin(acYaw) * tugDist, 0, acZ + Math.cos(acYaw) * tugDist);
        tugMesh.rotation.y = acYaw + Math.PI;
      } else {
        // Towbar disconnected — Tug pulls safely clear ahead-right while Headset Man shows Red Bypass Pin on Captain's Left!
        const sep = (pb - 0.86) / 0.14;
        tugMesh.position.set(acX + Math.sin(acYaw) * (tugDist + sep * 7.5) - sep * 3.5, 0, acZ + Math.cos(acYaw) * (tugDist + sep * 7.5));
        tugMesh.rotation.y = acYaw + Math.PI;
      }
    } else if (this.aircraftMesh) {
      this.aircraftMesh.position.set(0, 0, 0);
      this.aircraftMesh.rotation.y = 0;
    }

    // Update Authentic 3D Ground Crew Positions & Hand Signals per Active Step!
    this._updateCrewChoreography(timeSec, acX, acZ, acYaw, spec, ap, halfL, halfSpan, bodyW);

    // Smoothly damp OrbitControls camera
    // Exponential damping; theta takes the SHORTEST way round (no 300° spins when switching presets)
    const damp = this.orbit.dragging ? 1 : 1 - Math.exp(-dt * 6.0);
    const g = this.orbit.goalSpherical;
    let dTheta = g.theta - this.orbit.spherical.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    g.theta = this.orbit.spherical.theta + dTheta;
    // Large jumps (spot ↔ island overview): zoom in log-space so the camera doesn't skim across the island
    const r0 = this.orbit.spherical.radius, r1 = g.radius;
    this.orbit.target.lerp(this.orbit.goalTarget, damp);
    this.orbit.spherical.radius = Math.exp(Math.log(r0) + (Math.log(r1) - Math.log(r0)) * damp);
    this.orbit.spherical.theta += dTheta * damp;
    this.orbit.spherical.phi += (this.orbit.goalSpherical.phi - this.orbit.spherical.phi) * damp;

    const { radius, theta, phi } = this.orbit.spherical;
    const sinPhi = Math.sin(phi);
    const camY = Math.max(2.5, this.orbit.target.y + radius * Math.cos(phi));
    this.camera.position.set(
      this.orbit.target.x + radius * sinPhi * Math.sin(theta),
      camY,
      this.orbit.target.z + radius * sinPhi * Math.cos(theta)
    );
    const desiredNear = Math.max(1.8, Math.min(45, camY * 0.018));
    if (Math.abs(this.camera.near - desiredNear) > 0.5) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.orbit.target);

    if (!this._csNext || timeSec >= this._csNext) { this._csNext = (timeSec || 0) + 1.5; ensureContactShadows(this.scene); }
    this.renderer.render(this.scene, this.camera);
  }

  _updateCrewChoreography(timeSec, acX, acZ, acYaw, spec, ap, halfL, halfSpan, bodyW) {
    const c = this.crewActors;
    if (!c.marshaller) return;
    const has = id => this.doneSteps.has(id);
    const pb = this.pushbackProgress;
    const sinY = Math.sin(acYaw), cosY = Math.cos(acYaw);
    const acToSpot = (lx, lz) => [acX + lx * cosY + lz * sinY, acZ - lx * sinY + lz * cosY];

    if (this.pushbackActive) {
      // Departure Phase:
      //  - Marshaller stands clear in Port ESA
      c.marshaller.position.set(bodyW + 3.5, 0, halfL + 6.5);
      c.marshaller.rotation.y = Math.PI;
      animateCrewSignal(c.marshaller, pb > 0.82 ? 'wave_off' : 'm_allclear', timeSec);

      if (pb < 0.84) {
        // Headset Man walks alongside Nose Gear; Watchmen L/R walk alongside Wingtips (>5m clear of engines!)
        const [hx, hz] = acToSpot(4.8, ap.noseGear.z + 2.5);
        c.headset.position.set(hx, 0, hz);
        c.headset.rotation.y = acYaw + Math.PI;
        animateCrewSignal(c.headset, pb > 0.02 ? 'walk_escort' : 'point_and_call', timeSec);

        const [wlx, wlz] = acToSpot(halfSpan + 4.8, -2.0);
        c.watchmanL.position.set(wlx, 0, wlz);
        c.watchmanL.rotation.y = acYaw + Math.PI;
        animateCrewSignal(c.watchmanL, pb > 0.02 ? 'walk_escort' : 'watchman_clear', timeSec);

        const [wrx, wrz] = acToSpot(-(halfSpan + 4.8), -2.0);
        c.watchmanR.position.set(wrx, 0, wrz);
        c.watchmanR.rotation.y = acYaw + Math.PI;
        animateCrewSignal(c.watchmanR, pb > 0.02 ? 'walk_escort' : 'watchman_clear', timeSec);
      } else {
        // Bypass Pin Display on Captain's Forward-Left (+X side of aircraft nose!) & Ramp Team Wave-Off (お見送り)!
        const [pinX, pinZ] = acToSpot(8.5, halfL - 2.0);
        c.headset.position.set(pinX, 0, pinZ);
        c.headset.rotation.y = Math.atan2(acX - pinX, acZ - pinZ);
        animateCrewSignal(c.headset, 'bypass_pin_salute', timeSec);

        // Ramp Team lines up safely in Port-Forward ESA (strictly outside ERA & never in rear taxiway!)
        c.watchmanL.position.set(bodyW + 5.5, 0, halfL + 4.5);
        c.watchmanL.rotation.y = Math.atan2(acX - (bodyW + 5.5), acZ - (halfL + 4.5));
        animateCrewSignal(c.watchmanL, 'wave_off', timeSec);

        c.watchmanR.position.set(bodyW + 8.0, 0, halfL + 4.5);
        c.watchmanR.rotation.y = Math.atan2(acX - (bodyW + 8.0), acZ - (halfL + 4.5));
        animateCrewSignal(c.watchmanR, 'wave_off', timeSec);
      }

      c.loadmaster.position.set(bodyW + 10.5, 0, halfL + 4.5);
      c.loadmaster.rotation.y = Math.atan2(acX - (bodyW + 10.5), acZ - (halfL + 4.5));
      animateCrewSignal(c.loadmaster, pb > 0.78 ? 'wave_off' : 'point_and_call', timeSec);
      c.guidemanFwd.visible = false;
      c.guidemanCat.visible = false;
      c.fueler.visible = false;
      return;
    }

    // Arrival & Turnaround Servicing Phases:
    if (!has('chock')) {
      // Step 1 (Marshalling): Marshaller on lead-in line ahead of nose; L/R Watchmen 3.8m outside wingtips (>5m clear of engines!)
      c.marshaller.position.set(0, 0, halfL + 8.8);
      c.marshaller.rotation.y = Math.PI;
      animateCrewSignal(c.marshaller, has('marshal') ? 'm_stop' : 'm_straight', timeSec);

      c.watchmanL.position.set(halfSpan + 4.8, 0, -2.5);
      c.watchmanL.rotation.y = Math.PI;
      animateCrewSignal(c.watchmanL, 'watchman_clear', timeSec);

      c.watchmanR.position.set(-(halfSpan + 4.8), 0, -2.5);
      c.watchmanR.rotation.y = Math.PI;
      animateCrewSignal(c.watchmanR, 'watchman_clear', timeSec);

      // Chock/Headset mechanic & other crew wait strictly OUTSIDE red ERA line!
      c.headset.position.set(-(bodyW + 2.2), 0, halfL + 2.5);
      c.headset.rotation.y = Math.PI * 0.6;
      animateCrewSignal(c.headset, 'm_stop', timeSec);

      c.guidemanFwd.visible = false;
      c.guidemanCat.visible = false;
      c.loadmaster.visible = false;
      c.fueler.visible = false;
    } else {
      // On-Block & Ground Handling Active!
      c.marshaller.position.set(bodyW + 3.8, 0, halfL + 5.5);
      c.marshaller.rotation.y = -Math.PI * 0.5;
      animateCrewSignal(c.marshaller, !has('arrcheck') ? 'm_chocks' : 'point_and_call', timeSec);

      // Walkaround / Nose Mechanic performing 指差呼称 at Nose Gear & Starboard GPU
      if (!has('arrcheck')) {
        const wkAng = timeSec * 0.55;
        const wx = Math.sin(wkAng) * (spec.fuseRadius + 4.5);
        const wz = Math.cos(wkAng) * (halfL * 0.72);
        c.headset.position.set(wx, 0, wz);
        c.headset.rotation.y = Math.atan2(-wx, -wz);
        animateCrewSignal(c.headset, 'point_and_call', timeSec);
      } else {
        c.headset.position.set(-(spec.fuseRadius + 2.6), 0, ap.gpuPort.z - 0.8);
        c.headset.rotation.y = Math.PI * 0.35;
        animateCrewSignal(c.headset, 'point_and_call', timeSec);
      }

      // Watchmen transition to Aft Bulk & Port Water/Safety Supervision
      c.watchmanL.position.set(ap.waterPort.x + 2.8, 0, ap.waterPort.z + 2.2);
      c.watchmanL.rotation.y = -Math.PI * 0.75;
      animateCrewSignal(c.watchmanL, has('water') ? 'point_and_call' : 'spotter_clear', timeSec);

      c.watchmanR.position.set(ap.bulkDoor.x - 2.6, 0, ap.bulkDoor.z + 2.2);
      c.watchmanR.rotation.y = Math.PI * 0.75;
      animateCrewSignal(c.watchmanR, (has('unload') || has('load')) ? 'guideman_beckon' : 'point_and_call', timeSec);

      // Forward Cargo Loader Guideman (offset safely 3.0m forward of loader path — NEVER between loader & fuselage!)
      const fwdAct = this.gseActors.cargoFwd;
      c.guidemanFwd.visible = Boolean(fwdAct && fwdAct.progress > 0.05);
      if (c.guidemanFwd.visible) {
        c.guidemanFwd.position.set(ap.cargoFwd.x - 4.2, 0, ap.cargoFwd.z + 3.4);
        c.guidemanFwd.rotation.y = -Math.PI * 0.75;
        const sig = (fwdAct.progress >= 0.65 && fwdAct.progress <= 0.72) ? 'guideman_hold' : (fwdAct.progress < 0.98 ? 'guideman_beckon' : 'point_and_call');
        animateCrewSignal(c.guidemanFwd, sig, timeSec);
      }

      // Catering Food Loader Guideman (offset safely ahead of R1 catering truck!)
      const catAct = this.gseActors.cateringR1;
      c.guidemanCat.visible = Boolean(catAct && catAct.progress > 0.05);
      if (c.guidemanCat.visible) {
        c.guidemanCat.position.set(ap.doorR1.x - 3.8, 0, ap.doorR1.z + 3.0);
        c.guidemanCat.rotation.y = -Math.PI * 0.75;
        const sig = (catAct.progress >= 0.65 && catAct.progress <= 0.72) ? 'guideman_hold' : (catAct.progress < 0.98 ? 'guideman_beckon' : 'point_and_call');
        animateCrewSignal(c.guidemanCat, sig, timeSec);
      }

      // Loadmaster holding LIR Clipboard supervising Starboard Cargo & W&B!
      c.loadmaster.visible = has('unload') || has('load');
      if (c.loadmaster.visible) {
        c.loadmaster.position.set(ap.cargoFwd.x - 7.8, 0, ap.cargoFwd.z - 4.5);
        c.loadmaster.rotation.y = Math.PI * 0.35;
        animateCrewSignal(c.loadmaster, 'point_and_call', timeSec);
      }

      // HazMat Class 4 Fuel Operator beside Hydrant Pit & Red Bonding Point!
      const fuelAct = this.gseActors.fuel;
      c.fueler.visible = Boolean(fuelAct && fuelAct.progress > 0.1);
      if (c.fueler.visible) {
        c.fueler.position.set(ap.fuelPort.x - 3.0, 0, ap.fuelPort.z - 0.8);
        c.fueler.rotation.y = Math.PI * 0.45;
        animateCrewSignal(c.fueler, fuelAct.progress < 0.96 ? 'guideman_beckon' : 'point_and_call', timeSec);
      }
    }
  }

  getActiveGseSummary() {
    const list = Object.values(this.gseActors)
      .filter(a => a.active || a.progress > 0.05)
      .map(a => ({ id: a.id, kind: a.kind, pct: Math.round(a.progress * 100) }));
    if (this.pbbActor && (this.pbbActor.active || this.pbbActor.ext > 0.05)) {
      list.unshift({ id: 'pbb', kind: 'pbb', pct: Math.round(this.pbbActor.ext * 100) });
    }
    return list;
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.canvas.removeEventListener('pointerdown', this._onDown);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    this.canvas.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('contextmenu', this._onContext);
    this.renderer.dispose();
  }
}
