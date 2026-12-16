// Real-Geo 5-Airport Three.js 3D Engine + Authentic Textbook ERA/ESA/PBB Markings
// + Realistic GSE Staging, 5m Brake-Check, Mechanical Lifts/Hoses/ULDs + Articulated 3D Ground Crew
import * as THREE from 'three';
import { layoutStandGse, standEsaRects, activeGse, stepStand, poseOnPath, pushbackPose, DOCK_HOLD_S } from './standGseLayout.js';
export { getSpotEraPolygon, isInsideEra } from './spotLayout.js';
import { convertAirportToCartesian, spotAircraftCenterXYZ, SPOT_NOSE_M } from '../data/airport_geo_data.js';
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
  standEsaRects(halfL, fuseR).forEach(([x1, z1, x2, z2]) => addDashedRect(x1, z1, x2, z2, whiteLineMat));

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
    new THREE.MeshBasicMaterial({ map: makeSpotNumberTexture(spotLabel), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, userData: { ownMap: true } })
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
        this.orbit.panned = true;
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
      this.orbit.zoomed = true;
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

    this._clear(this.airportGroup);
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
    const spec = AIRCRAFT_3D_SPECS[this.aircraftType];
    return spotAircraftCenterXYZ(this.airportCode, sp, (spec && spec.lengthM) || 37.6);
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

    if (this.chocksGroup) this.chocksGroup.visible = has('chock') && !pushing;
    if (this.pbbActor) this.pbbActor.active = (has('unload') || has('clean') || has('board')) && !pushing;
    this.gseOn = activeGse(doneStepIds, Object.keys(this.gseActors));
  }

  setCameraPreset(preset = 'spot', instant = false) {
    this.cameraPreset = preset;
    this.orbit.panned = this.orbit.zoomed = false;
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
      this.orbit.goalSpherical.radius = AIRCRAFT_3D_SPECS[this.aircraftType].lengthM > 50 ? 105 : 80;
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
    const roadList = this._serviceRoads();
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
    }
    // Tàu đậu, ô ESA, biển số của từng vị trí đỗ. Vị trí đang làm việc thì ẩn đi, đổi vị trí thì hiện lại
    this.standProps = [];
    if (this.airportCode !== 'NGO') {
      for (const sp of g.spotsXYZ) {
        const sg = new THREE.Group(), wide = sp.widebodyCapable !== false, halfL = wide ? SPOT_NOSE_M : 19.75;
        const c = spotAircraftCenterXYZ(this.airportCode, sp, halfL * 2);
        sg.position.set(c.x, 0.50, c.z);
        sg.rotation.y = sp.rotY;
        populateTextbookSpotMarkings(sg, { halfL, halfSpan: wide ? 31.5 : 18.0, fuseR: wide ? 2.95 : 1.95, hasPbb: sp.hasPbb !== false, spotLabel: sp.id });
        this.airportGroup.add(sg);
        this.standProps.push({ no: sp.standNo, obj: sg });
      }
    }

    // LIVE AMBIENT AIRSIDE & TAXIWAY TRAFFIC + PARKED NEIGHBOR FLEET (T10 R8: exact shared parkedFleetXYZ on NGO!)
    this.ambientTraffic = [];
    const park = (type, liveryId, sp) => {
      const prof = AIRCRAFT_PROFILES[type] || AIRCRAFT_PROFILES.A320, spec = AIRCRAFT_3D_SPECS[type] || AIRCRAFT_3D_SPECS.A320;
      const parked = createFleetAircraft3D(type, liveryId, prof.visual3d), c = spotAircraftCenterXYZ(this.airportCode, sp, spec.lengthM);
      parked.position.set(c.x, 0.30, c.z);
      parked.rotation.y = sp.rotY;
      this.airportGroup.add(parked);
      this.standProps.push({ no: String(sp.standNo || sp.no), obj: parked });
    };
    if (g.parkedFleetXYZ && g.parkedFleetXYZ.length) g.parkedFleetXYZ.forEach(pf => park(pf.prof, pf.liveryId, pf));
    else g.spotsXYZ.filter((_, i) => i % 2 === 1).forEach((sp, i) => park('B738', i % 2 === 0 ? 'ANA' : 'JAL', sp));

    // Xe và tàu bay đang chạy: đi bên trái, đúng tốc độ (kéo dolly 15 km/h, xe nhiên liệu 25 km/h, tàu lăn khoảng 20 kt)
    const run = (mesh, pts, kmh, aheadM, latOff, y) => {
      let len = 0, near = 0, best = Infinity;
      const sp = this.activeSpot.pos;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const k = Math.max(0, Math.min(1, ((sp.x - a.x) * (b.x - a.x) + (sp.z - a.z) * (b.z - a.z)) / (l * l)));
        const d = Math.hypot(a.x + (b.x - a.x) * k - sp.x, a.z + (b.z - a.z) * k - sp.z);
        if (d < best) { best = d; near = len + k * l; }
        len += l;
      }
      const speed = kmh / 3.6 / len; // phần đường đi được mỗi giây
      this.airportGroup.add(mesh);
      this.ambientTraffic.push({ mesh, pts, speed, latOff, y, offset: (near + aheadM) / len - performance.now() * 0.001 * speed });
    };
    const twy = (g.taxiwaysXYZ || [])[0], road = g.gseServiceRoadXYZ;
    if (twy && twy.pointsXYZ.length >= 2) run(createFleetAircraft3D('A320', 'ANA'), twy.pointsXYZ, 36, -420, 0, 0.30);
    if (road && road.length >= 2) {
      const back = [...road].reverse(), L = 2.6; // +latOff = bên trái theo hướng chạy
      run(buildTurnaroundGseMesh('dolly_train', 1.0), road, 15, -70, L, 0.50);
      run(buildTurnaroundGseMesh('dolly_train', 1.0), road, 15, -330, L, 0.50);
      run(buildTurnaroundGseMesh('fuel', 2.4), back, 25, -160, L, 0.50);
      run(buildTurnaroundGseMesh('catering', 4.8), back, 25, -420, L, 0.50);
    }
  }

  // -------------------------------------------------------------------
  // REBUILD ACTIVE AIRCRAFT + TEXTBOOK ERA/ESA/PBB + GSE FLEET + 3D CREW
  // -------------------------------------------------------------------
  // Gỡ mọi vật trong nhóm và trả bộ nhớ đồ hoạ. Hình dùng chung (trong bộ nhớ đệm) tự nạp lại khi cần
  _clear(group) {
    for (const ch of [...group.children]) {
      group.remove(ch);
      ch.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && o.material.userData && o.material.userData.ownMap) { o.material.map.dispose(); o.material.dispose(); }
      });
    }
  }

  _rebuildSpotAircraftAndGse() {
    this._clear(this.spotOpsGroup);
    this.gseActors = {};
    this.crewActors = {};
    this.pbbActor = null;

    const sp = this.activeSpot;
    if (!sp) return;

    const no = String(sp.standNo || '');
    (this.standProps || []).forEach(p => { p.obj.visible = p.no !== no; });

    const ctr = this._getActiveSpotCenter();
    this.spotOpsGroup.position.set(ctr.x, 0.30, ctr.z);
    this.spotOpsGroup.rotation.y = sp.rotY;

    this.pushDepth = this._taxilaneBehind(ctr, sp.rotY);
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

    this.stand = layoutStandGse(spec, { hasPbb });
    this.stand.cones.forEach(({ x, z }) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 12), coneMat);
      cone.position.set(x, 0.45, z);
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

      // Sàn cầu cố định cao hơn xe chạy bên dưới; thân ống dốc từ đó xuống bậu cửa tàu
      const floorY = Math.max(4.6, doorH - 0.3);
      const pbbGrp = new THREE.Group();
      const pbbWhite = new THREE.MeshStandardMaterial({ color: 0xdbe4ef, roughness: 0.35, metalness: 0.25 });
      const rotunda = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 3.3, 20), pbbWhite);
      rotunda.position.set(rotX, floorY + 1.4, rotZ);
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, floorY, 14), pbbWhite);
      column.position.set(rotX, floorY * 0.5, rotZ);
      rotunda.castShadow = column.castShadow = true;
      pbbGrp.add(rotunda, column);

      const wall = this._nearestTerminalWall(rotX, rotZ) || { x: rotX, z: rotZ + 9 };
      const lx = wall.x - rotX, lz = wall.z - rotZ, linkLen = Math.hypot(lx, lz);
      const linkWalk = new THREE.Group();
      linkWalk.position.set(rotX, 0, rotZ);
      linkWalk.rotation.y = Math.atan2(lx, lz);
      const linkBox = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 2.6, linkLen),
        new THREE.MeshStandardMaterial({ map: this.texGlass, color: 0xdbeafe, roughness: 0.25, metalness: 0.45 })
      );
      linkBox.position.set(0, floorY + 1.4, linkLen * 0.5);
      linkBox.castShadow = true;
      linkWalk.add(linkBox);
      [[0.16, floorY + 0.02], [0.2, floorY + 2.78]].forEach(([h, y]) => { // dầm sàn và mái
        const m = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, linkLen), pbbWhite);
        m.position.set(0, y, linkLen * 0.5);
        linkWalk.add(m);
      });
      // Chân đỡ cách nhau khoảng 16 m, không đặt vào lòng đường xe chạy bên dưới
      for (let d = 13, last = 0; d < linkLen - 2; d += 1) {
        if (d - last < 13 || this._onServiceRoad(rotX + lx * d / linkLen, rotZ + lz * d / linkLen, 1.8)) continue;
        last = d;
        [-1.1, 1.1].forEach(x => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, floorY, 10), pbbWhite);
          leg.position.set(x, floorY * 0.5, d);
          linkWalk.add(leg);
        });
      }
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
        new THREE.CylinderGeometry(0.32, 0.32, 1, 10),
        new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5 })
      );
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
        leg,
        floorY,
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

    // 5. Xe phục vụ: ô chờ, đường vào và chỗ áp tàu do standGseLayout.js tính (scripts/check_stand_gse.mjs kiểm tra không chồng nhau)
    for (const v of Object.values(this.stand.gse)) {
      const mesh = buildTurnaroundGseMesh(v.kind, v.y, { uldCode: v.uldCode, carts: v.carts });
      const p = poseOnPath(v, 0);
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = p.yaw;
      this.spotOpsGroup.add(mesh);
      this.gseActors[v.id] = Object.assign(v, { mesh });
    }

    // 6. Articulated 3D Ground Crew Team (strictly outside ERA & wing-sweep corridor during aircraft movement!)
    const addCrew = (id, role, x, z, yaw) => {
      const c = createArticulatedCrew3D(role);
      c.position.set(x, 0, z);
      c.rotation.y = yaw;
      this.spotOpsGroup.add(c);
      this.crewActors[id] = c;
    };
    for (const [id, role] of [['marshaller', 'marshaller'], ['watchmanL', 'watchman'], ['watchmanR', 'watchman'], ['headset', 'headset'],
      ['guidemanFwd', 'guideman'], ['guidemanCat', 'guideman'], ['loadmaster', 'loadmaster'], ['fueler', 'fueler']]) addCrew(id, role, 0, halfL + 9, Math.PI);

    this.syncTurnaroundSteps(Array.from(this.doneSteps));
  }

  // Khoảng cách từ tâm tàu tới tim đường lăn chạy ngang phía sau vị trí đỗ (không có trong dữ liệu thì lấy mức thường gặp)
  _taxilaneBehind(c, rotY) {
    const fx = Math.sin(rotY), fz = Math.cos(rotY), halfL = AIRCRAFT_3D_SPECS[this.aircraftType].lengthM / 2;
    let best = Infinity;
    for (const t of this.geoData.taxiwaysXYZ || []) t.pointsXYZ.forEach((b, i, pts) => {
      if (!i) return;
      const a = pts[i - 1], ex = b.x - a.x, ez = b.z - a.z, el = Math.hypot(ex, ez) || 1;
      if (Math.abs(ex * fx + ez * fz) / el > 0.3) return;                                      // chỉ nhận đường lăn gần như vuông góc
      const nx = -ez / el, nz = ex / el, d = ((c.x - a.x) * nx + (c.z - a.z) * nz) / (fx * nx + fz * nz);
      const k = ((c.x - fx * d - a.x) * ex + (c.z - fz * d - a.z) * ez) / (el * el);
      if (d > halfL + 20 && d < 140 && k > -0.02 && k < 1.02) best = Math.min(best, d);
    });
    return best < Infinity ? best : halfL + 48;
  }

  _serviceRoads() {
    const g = this.geoData;
    return (g.gseRoadsXYZ && g.gseRoadsXYZ.length) ? g.gseRoadsXYZ : [{ widthM: 10, pointsXYZ: g.gseServiceRoadXYZ || [] }];
  }

  // Điểm (lx, lz) trong hệ của tàu bay có nằm trên đường nội bộ không (cộng lề marginM)
  _onServiceRoad(lx, lz, marginM = 0) {
    const c = this._getActiveSpotCenter(), r = this.activeSpot.rotY;
    const x = c.x + lx * Math.cos(r) + lz * Math.sin(r), z = c.z - lx * Math.sin(r) + lz * Math.cos(r);
    return this._serviceRoads().some(rd => (rd.pointsXYZ || []).some((b, i, pts) => {
      if (!i) return false;
      const a = pts[i - 1], l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1, k = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / l2));
      return Math.hypot(a.x + (b.x - a.x) * k - x, a.z + (b.z - a.z) * k - z) < (rd.widthM || 12) / 2 + marginM;
    }));
  }

  // Điểm gần nhất trên tường nhà ga, phía trước điểm (lx, lz); toạ độ theo hệ của tàu bay (+z = hướng mũi)
  _nearestTerminalWall(lx, lz, maxM = 110) {
    const c = this._getActiveSpotCenter(), r = this.activeSpot.rotY, cs = Math.cos(r), sn = Math.sin(r);
    const wx = c.x + lx * cs + lz * sn, wz = c.z - lx * sn + lz * cs;
    let best = null;
    for (const tm of this.geoData.terminalsXYZ) {
      const a = -(tm.rotDeg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), px = wx - tm.pos.x, pz = wz - tm.pos.z;
      const u = Math.max(-tm.widthM / 2, Math.min(tm.widthM / 2, px * ca - pz * sa)), v = Math.max(-tm.depthM / 2, Math.min(tm.depthM / 2, px * sa + pz * ca));
      const dx = tm.pos.x + u * ca + v * sa - c.x, dz = tm.pos.z - u * sa + v * ca - c.z;
      const x = dx * cs - dz * sn, z = dx * sn + dz * cs, d = Math.hypot(x - lx, z - lz);
      if (d > 6 && d < maxM && z > lz && (!best || d < best.d)) best = { x, z, d };
    }
    return best;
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
    const tipY = p.floorY + (p.doorH - p.floorY) * Math.min(1, ext * 1.6); // hạ xuống ngang bậu cửa trước khi áp vào tàu
    const slope = Math.atan2(p.floorY - tipY, len);
    p.tunnel.scale.z = Math.hypot(len, p.floorY - tipY);
    p.tunnel.position.set((p.rotX + tipX) * 0.5, (p.floorY + tipY) * 0.5 + 1.4, (p.rotZ + tipZ) * 0.5);
    p.tunnel.rotation.set(slope, yaw, 0, 'YXZ');
    p.canopy.position.set(tipX, tipY + 1.4, tipZ);
    p.canopy.rotation.y = yaw;
    const legH = tipY + (p.floorY - tipY) * 0.22 + 0.05;
    p.leg.scale.y = legH;
    p.leg.position.y = legH * 0.5;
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
        const u = (((timeSec * item.speed + item.offset) % 1) + 1) % 1;
        const pose = this._samplePolyline(item.pts, u);
        const nx = pose.x + Math.cos(pose.yaw) * (item.latOff || 0);
        const nz = pose.z - Math.sin(pose.yaw) * (item.latOff || 0);
        item.mesh.position.set(nx, item.y || 0.3, nz);
        item.mesh.rotation.y = pose.yaw;
      }
    }

    const has = id => this.doneSteps.has(id);
    // Đèn beacon và vùng phản lực: lúc tàu vừa vào bãi và khi đẩy lùi, không phải lúc xe còn đang rút
    const beaconOn = !has('chock') || this.pushbackProgress > 0, enginesOn = !has('chock') || this.pushbackProgress > 0.45;
    const cargoOpen = (has('unload') || has('load')) && !this.pushbackActive;
    const galleyOpen = has('clean') && !this.pushbackActive;

    animateAircraft3D(this.aircraftMesh, timeSec, {
      dt,
      enginesRunning: enginesOn,
      beaconOn,
      strobeOn: this.pushbackProgress > 0.55,
      cargoOpen,
      galleyOpen
    });
    if (this.blastZone) {
      animateJetBlastZone3D(this.blastZone, timeSec, this.showBlastZone && enginesOn);
    }

    // Animate PBB Docking / Retracting onto Port L1 Door
    if (this.pbbActor) {
      const targetExt = this.pbbActor.active ? 1.0 : 0.0;
      const nextExt = this.pbbActor.ext + Math.sign(targetExt - this.pbbActor.ext) * Math.min(Math.abs(targetExt - this.pbbActor.ext), dt * 0.35);
      this._updateSpotPbb(nextExt);
    }

    // Xe phục vụ: rời ô chờ → dừng hẳn cách tàu 5 m → bò vào áp tàu → nâng hạ; xong việc thì rút về
    stepStand(this.gseActors, this.gseOn || new Set(), dt);
    for (const actor of Object.values(this.gseActors)) {
      const m = actor.mesh, ud = m.userData || {}, docked = actor.s >= actor.length - 0.02;
      if (!(actor.id === 'tug' && this.pushbackProgress > 0.01)) {
        const pose = poseOnPath(actor, actor.s);
        m.position.set(pose.x, 0, pose.z);
        m.rotation.y = pose.yaw;
      }
      const holding = actor.hold > 0 && actor.hold < DOCK_HOLD_S;
      if (ud.wheels && actor.dir && !holding) ud.wheels.forEach(wh => { wh.rotation.x += dt * 6 * actor.dir; });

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
        ud.beacon.visible = !actor.s || Math.floor(timeSec * 4) % 2 === 0;
      }
    }

    // Physical Pushback Animation + Articulated Ground Crew Choreography!
    const spec = AIRCRAFT_3D_SPECS[this.aircraftType];
    const ap = spec.attachPoints;
    const halfL = spec.lengthM * 0.5;
    const halfSpan = spec.wingspanM * 0.5;
    const bodyW = spec.fuseRadius + 6.8;

    let acX = 0, acZ = 0, acYaw = 0;
    if (this.pushbackActive && this.gseActors.tug && this.gseActors.tug.s >= this.gseActors.tug.length) {
      this.pushbackProgress = Math.min(1, this.pushbackProgress + dt / 15);
      const pb = this.pushbackProgress, pose = pushbackPose(spec, this.pushDepth, pb), tug = this.gseActors.tug.mesh;
      acX = pose.x; acZ = pose.z; acYaw = pose.yaw;
      if (this.aircraftMesh) {
        this.aircraftMesh.position.set(acX, 0, acZ);
        this.aircraftMesh.rotation.y = acYaw;
      }
      tug.position.set(pose.tug.x, 0, pose.tug.z);
      tug.rotation.y = pose.tug.yaw;
      if (this.cameraPreset === 'spot' && !this.orbit.panned) { // máy quay đi theo tàu
        const c = this.spotOpsGroup.position, r = this.activeSpot.rotY, k = 0.75;
        this.orbit.goalTarget.set(c.x + (acX * Math.cos(r) + acZ * Math.sin(r)) * k, 5.5, c.z + (-acX * Math.sin(r) + acZ * Math.cos(r)) * k);
        if (!this.orbit.zoomed) this.orbit.goalSpherical.radius = (spec.lengthM > 50 ? 105 : 80) + 30 * pb;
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

  // Người trên bãi. Chỗ đứng lấy từ standGseLayout (ngoài đường xe chạy), tín hiệu tay theo việc đang làm
  _updateCrewChoreography(timeSec, acX, acZ, acYaw, spec, ap, halfL, halfSpan, bodyW) {
    const c = this.crewActors;
    if (!c.marshaller || !this.stand) return;
    const has = id => this.doneSteps.has(id), pb = this.pushbackProgress, g = this.gseActors, at = this.stand.crew;
    const put = (who, x, z, lookX, lookZ, signal) => {
      const a = c[who];
      a.visible = true;
      a.position.set(x, 0, z);
      a.rotation.y = Math.atan2(lookX - x, lookZ - z);
      animateCrewSignal(a, signal, timeSec);
    };
    const hide = (...ids) => ids.forEach(id => { c[id].visible = false; });

    if (this.pushbackActive && pb > 0) {
      // Đẩy lùi: người đeo tai nghe đi cạnh càng mũi bên trái, hai người canh đầu cánh đi theo; xong thì xếp hàng tiễn
      const sinY = Math.sin(acYaw), cosY = Math.cos(acYaw), z0 = halfL + 8.5;
      const ac = (lx, lz) => [acX + lx * cosY + lz * sinY, acZ - lx * sinY + lz * cosY];
      put('marshaller', bodyW + 1.5, z0, acX, acZ, pb > 0.82 ? 'wave_off' : 'm_allclear');
      put('loadmaster', bodyW + 9, z0, acX, acZ, pb > 0.78 ? 'wave_off' : 'point_and_call');
      if (pb < 0.84) {
        const walk = pb > 0.02, beside = (who, lx, lz) => { const [x, z] = ac(lx, lz), [tx, tz] = ac(lx, lz - 5); put(who, x, z, tx, tz, walk ? 'walk_escort' : who === 'headset' ? 'point_and_call' : 'watchman_clear'); };
        beside('headset', 4.8, ap.noseGear.z + 2.5);
        beside('watchmanL', halfSpan + 4.8, -2);
        beside('watchmanR', -(halfSpan + 4.8), -2);
      } else {
        const [px, pz] = ac(8.5, halfL - 2);                       // giơ chốt bypass cho cơ trưởng thấy ở phía trước bên trái
        put('headset', px, pz, ...ac(0, halfL - 4), 'bypass_pin_salute');
        put('watchmanL', bodyW + 4, z0, acX, acZ, 'wave_off');
        put('watchmanR', bodyW + 6.5, z0, acX, acZ, 'wave_off');
      }
      hide('guidemanFwd', 'guidemanCat', 'fueler');
      return;
    }
    if (!has('chock')) {
      // Tàu đang vào bãi: mọi người đứng ngoài vạch ERA
      put('marshaller', 0, halfL + 8.8, 0, 0, has('marshal') ? 'm_stop' : 'm_straight');
      put('watchmanL', halfSpan + 4.8, -2.5, halfSpan + 4.8, -20, 'watchman_clear');
      put('watchmanR', -(halfSpan + 4.8), -2.5, -(halfSpan + 4.8), -20, 'watchman_clear');
      put('headset', 5.8, halfL + 4.8, 0, halfL - 6, 'm_stop');
      hide('guidemanFwd', 'guidemanCat', 'loadmaster', 'fueler');
      return;
    }
    // Đang phục vụ, hoặc đang rút xe trước khi đẩy lùi
    const going = v => v && (v.s > 0.05 || v.dir > 0), docked = v => v && v.s >= v.length - 0.02;
    const guide = v => (docked(v) ? 'point_and_call' : v.hold > 0 && v.hold < DOCK_HOLD_S ? 'guideman_hold' : 'guideman_beckon');
    put('marshaller', at.marshaller.x, at.marshaller.z, 0, halfL - 3, this.pushbackActive ? 'spotter_clear' : has('arrcheck') ? 'point_and_call' : 'm_chocks');
    if (has('arrcheck')) put('headset', at.headset.x, at.headset.z, 0, ap.noseGear.z, 'point_and_call');
    else {                                                          // đi vòng kiểm tra ngoại quan khi tàu vừa dừng
      const w = timeSec * 0.55, x = Math.sin(w) * (spec.fuseRadius + 4.5), z = Math.cos(w) * halfL * 0.72;
      put('headset', x, z, 0, 0, 'point_and_call');
    }
    const aft = g.bulkBelt || g.cargoAft;
    put('watchmanL', at.watchmanL.x, at.watchmanL.z, ap.waterPort.x, ap.waterPort.z, docked(g.water) ? 'point_and_call' : 'spotter_clear');
    put('watchmanR', at.watchmanR.x, at.watchmanR.z, aft.path[aft.path.length - 1].x, aft.path[aft.path.length - 1].z, going(aft) ? guide(aft) : 'spotter_clear');
    const beside = (who, v, p) => { if (going(v)) { const m = v.mesh.position; put(who, p.x, p.z, m.x, m.z, guide(v)); } else hide(who); };
    beside('guidemanFwd', g.cargoFwd, at.guidemanFwd);
    beside('guidemanCat', g.cateringR1, at.guidemanCat);
    beside('fueler', g.fuel, at.fueler);
    if (going(g.cargoFwd) || going(g.cargoAft)) put('loadmaster', at.loadmaster.x, at.loadmaster.z, ap.cargoFwd.x, ap.cargoFwd.z, 'point_and_call');
    else hide('loadmaster');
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
