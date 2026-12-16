// Full 1:1 Chubu Centrair (NGO / RJGG) 4,370m × 1,920m Island + 3,500m × 60m Runway + Multi-Lane Airside/Flight/Skyway Traffic
import * as THREE from 'three';
import { AIRCRAFT_PROFILES } from '../data/aircraft.js';
import { A3D_AIRPORTS, A3D_SPOTS, A3D_CLOUDS, A3D_FLIGHT_PHASES, NGO_CARGO_DISTRICT, NGO_DEMO_PARKED, NGO_STAND7_X, computeFlightCyclePose, computeViewpointCamera } from '../data/airports.js';
import {
  NGO_FRAME,
  NGO_STANDS,
  NGO_TAXIWAYS,
  NGO_ROADS,
  NGO_BUILDINGS,
  NGO_AC_CODES,
  NGO_TRAFFIC_RULES,
  ngoStand,
  ngoStandEraBox,
  ngoSegBox
} from '../data/ngoLayout.js';
import { createDetailedAirliner3D } from './aircraftBuilder3D.js';
import { registerProceduralFallback } from './aircraft_3d_models.js';
registerProceduralFallback(createDetailedAirliner3D);
import {
  AIRCRAFT_3D_SPECS,
  createProceduralAirliner3D,
  createJetBlastHazardZone3D,
  animateJetBlastZone3D,
  animateAircraft3D,
  resolveAircraft3DType,
  createFleetAircraft3D
} from './aircraft_3d_models.js';
import {
  createOpenCabTowingTractor3D,
  animateTractorDriver,
  createDollyUnit3D,
  DOLLY_TYPES,
  createArticulatedCrew3D,
  animateCrewSignal
} from './crewBuilder3D.js';
import { ngoStandMarkings, ngoParkedAircraftCenter, ngoStandYaw, getSpotEraPolygon, isInsideEra, computeSpotEsaBoxes, computeSpot7StandbyPositions, spotLocalToWorld, spotHeadingYaw } from './spotLayout.js';
import { createNgoTraffic } from '../sim/ngoTraffic.js';
import { simVehicleColliders } from '../sim/simColliders.js';

import { buildGse, buildTurnaroundGseMesh, TRAFFIC_GSE_KIND, buildGseInstancedGeometry } from './gseLibrary3D.js';
import { applySkyEnvironment } from './envLighting.js';
import { makeApronConcreteTexture, applyGroundWeathering, createSeaMaterial, buildRidgeSilhouettes, updateRidgeColors, ensureContactShadows, APRON_TILE_M } from './realism3D.js';

// Zero-dependency flat-quad batcher (T09 A8): merges thousands of ground lines/pavements/badges into 1 draw call per material
function buildMergedQuadsMesh(quads, mat, renderOrder = 4, receiveShadow = false) {
  const n = quads.length;
  if (!n) return null;
  const pos = new Float32Array(n * 4 * 3);
  const norm = new Float32Array(n * 4 * 3);
  const uv = new Float32Array(n * 4 * 2);
  const idx = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const q = quads[i];
    const hw = q.w * 0.5, hd = q.d * 0.5;
    const c = Math.cos(q.rotY || 0), s = Math.sin(q.rotY || 0);
    const y = q.y ?? 0.1;
    const u0 = q.u0 ?? 0, v0 = q.v0 ?? 0, u1 = q.u1 ?? 1, v1 = q.v1 ?? 1;
    const corners = [
      [-hw, -hd, u0, v1],
      [ hw, -hd, u1, v1],
      [ hw,  hd, u1, v0],
      [-hw,  hd, u0, v0]
    ];
    for (let k = 0; k < 4; k++) {
      const [lx, lz, cu, cv] = corners[k];
      const wx = q.cx + lx * c + lz * s;
      const wz = q.cz - lx * s + lz * c;
      const vi = (i * 4 + k) * 3;
      pos[vi] = wx; pos[vi + 1] = y; pos[vi + 2] = wz;
      norm[vi] = 0; norm[vi + 1] = 1; norm[vi + 2] = 0;
      const ui = (i * 4 + k) * 2;
      uv[ui] = cu; uv[ui + 1] = cv;
    }
    const ii = i * 6, b = i * 4;
    idx[ii] = b; idx[ii + 1] = b + 2; idx[ii + 2] = b + 1;
    idx[ii + 3] = b; idx[ii + 4] = b + 3; idx[ii + 5] = b + 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = renderOrder;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

// T12 Section 3 — Zero-dependency static geometry merger by material (slashes thousands of static draw calls -> ~20!)
function mergeStaticGroupByMaterial(root, { castShadow = false, receiveShadow = true, skipSet = null } = {}) {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map(); // material -> { mat, geos: [{ pos, nrm, uv }] }
  const toRemove = [];

  root.traverse(obj => {
    if (obj === root || !obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (skipSet && skipSet.has(obj)) return;
    if (Array.isArray(obj.material)) return; // keep multi-material (e.g. treaded tyres) as-is or handle separately
    const srcGeo = obj.geometry;
    if (!srcGeo || !srcGeo.attributes || !srcGeo.attributes.position) return;
    const mat = obj.material;
    if (!mat) return;

    const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
    const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    geo.applyMatrix4(relMat);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const posAttr = geo.attributes.position;
    const nrmAttr = geo.attributes.normal;
    const uvAttr = geo.attributes.uv;
    const vCount = posAttr.count;
    const uvArr = uvAttr ? uvAttr.array : new Float32Array(vCount * 2);

    let bucket = buckets.get(mat);
    if (!bucket) {
      bucket = { mat, chunks: [], totalVerts: 0, renderOrder: obj.renderOrder || 0, castShadow: castShadow && obj.castShadow };
      buckets.set(mat, bucket);
    }
    bucket.chunks.push({ pos: posAttr.array, nrm: nrmAttr.array, uv: uvArr, count: vCount });
    bucket.totalVerts += vCount;
    if (castShadow && obj.castShadow) bucket.castShadow = true;
    toRemove.push(obj);
    geo.dispose();
  });

  if (!toRemove.length) return 0;
  for (const m of toRemove) {
    if (m.parent) m.parent.remove(m);
  }
  let created = 0;
  for (const bucket of buckets.values()) {
    const N = bucket.totalVerts;
    const pos = new Float32Array(N * 3);
    const nrm = new Float32Array(N * 3);
    const uv = new Float32Array(N * 2);
    let offset = 0;
    for (const ch of bucket.chunks) {
      pos.set(ch.pos, offset * 3);
      nrm.set(ch.nrm, offset * 3);
      uv.set(ch.uv, offset * 2);
      offset += ch.count;
    }
    const mergedGeo = new THREE.BufferGeometry();
    mergedGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    mergedGeo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    mergedGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    mergedGeo.computeBoundingSphere();
    const mesh = new THREE.Mesh(mergedGeo, bucket.mat);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.renderOrder = bucket.renderOrder;
    root.add(mesh);
    created++;
  }
  return toRemove.length - created;
}

// 10x10 Stand Number Texture Atlas (all 99 NGO stands in ONE single draw call, zero word-wrapping!)
function makeStandNumberAtlasTexture(stands) {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 2048;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  const cols = 10, rows = 10;
  const cw = c.width / cols, ch = c.height / rows;
  stands.forEach((st, idx) => {
    const col = idx % cols, row = Math.floor(idx / cols);
    const x0 = col * cw, y0 = row * ch;
    const isMarsSec = Boolean(st.mars && /[A-Z]$/.test(st.no));
    ctx.fillStyle = isMarsSec ? '#1e3a8a' : '#1e293b';
    ctx.fillRect(x0 + 8, y0 + 26, cw - 16, ch - 52);
    ctx.strokeStyle = isMarsSec ? '#60a5fa' : '#facc15';
    ctx.lineWidth = 6;
    ctx.strokeRect(x0 + 11, y0 + 29, cw - 22, ch - 58);
    ctx.fillStyle = isMarsSec ? '#bfdbfe' : '#facc15';
    const txt = String(st.no);
    const fontSize = txt.length >= 4 ? 54 : (txt.length === 3 ? 68 : 82);
    ctx.font = `900 ${fontSize}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, x0 + cw * 0.5, y0 + ch * 0.52);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeRunwayTexture(rwyPair = '36/18', isSnow = false) {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 256;
  const ctx = c.getContext('2d');
  const [rA = '36', rB = '18'] = String(rwyPair).split('/');
  ctx.fillStyle = isSnow ? '#394350' : '#242A34';
  ctx.fillRect(0, 0, 2048, 256);
  for (let i = 0; i < 11000; i++) {
    const g = (isSnow ? 48 : 29) + ((i * 29) % 26);
    ctx.fillStyle = `rgb(${g},${g + 3},${g + 8})`;
    ctx.fillRect((i * 97) % 2048, (i * 41) % 256, 2, 2);
  }
  if (isSnow) {
    ctx.fillStyle = 'rgba(236, 245, 255, 0.58)';
    ctx.fillRect(0, 0, 2048, 14);
    ctx.fillRect(0, 242, 2048, 14);
  }
  const skid = (x0, x1) => {
    const grd = ctx.createLinearGradient(x0, 0, x1, 0);
    grd.addColorStop(0, 'rgba(8,10,14,0)');
    grd.addColorStop(0.32, 'rgba(8,10,14,0.76)');
    grd.addColorStop(0.75, 'rgba(8,10,14,0.44)');
    grd.addColorStop(1, 'rgba(8,10,14,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(x0, 58, x1 - x0, 140);
  };
  skid(210, 620);
  skid(1428, 1838);

  // Side stripes & piano-key threshold markings
  ctx.fillStyle = '#E8EEF5';
  ctx.fillRect(0, 10, 2048, 6);
  ctx.fillRect(0, 240, 2048, 6);
  for (let y = 24; y <= 222; y += 18) {
    ctx.fillRect(16, y, 58, 10);
    ctx.fillRect(1974, y, 58, 10);
  }

  const drawNum = (xPos, rot, txt) => {
    ctx.save();
    ctx.fillStyle = '#F8FAFC';
    ctx.font = txt.length > 2 ? '900 48px "Arial Black", sans-serif' : '900 58px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(xPos, 128);
    ctx.rotate(rot);
    ctx.fillText(txt, 0, 0);
    ctx.restore();
  };
  drawNum(122, Math.PI / 2, rA);
  drawNum(1926, -Math.PI / 2, rB);

  // Touchdown zone & 400m aiming point blocks
  ctx.fillStyle = '#E5ECF4';
  [185, 260, 430, 520].forEach((dx, idx) => {
    const h = idx === 1 ? 28 : 14;
    const w = idx === 1 ? 86 : 46;
    ctx.fillRect(dx, 50, w, h);
    ctx.fillRect(dx, 256 - 50 - h, w, h);
    ctx.fillRect(2048 - dx - w, 50, w, h);
    ctx.fillRect(2048 - dx - w, 256 - 50 - h, w, h);
  });

  // Runway centerline dashes along all 3,500m
  for (let cx = 170; cx < 1878; cx += 48) {
    ctx.fillRect(cx, 124, 28, 8);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeConcreteTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#C4CDD8';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4500; i++) {
    const v = 180 + ((i * 19) % 26);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    ctx.fillRect((i * 59) % 512, (i * 83) % 512, 3, 3);
  }
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.32)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 64) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 16);
  tex.anisotropy = 8;
  return tex;
}

function makeGlassTexture() {
  // One 3 m × 4.5 m curtain-wall module per 128 px; repeat is set per mesh from its real size.
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#c9d9e6');
  g.addColorStop(0.55, '#9fb7cb');
  g.addColorStop(1, '#7f98ae');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  // subtle per-pane tint variation (real glazing is never perfectly uniform)
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    ctx.fillStyle = `rgba(${200 + ((x * 37 + y * 53) % 30)}, ${215 + ((x * 19 + y * 7) % 25)}, 235, ${0.06 + ((x + y) % 3) * 0.035})`;
    ctx.fillRect(x * 128, y * 128, 128, 128);
  }
  // spandrel band at each floor slab
  ctx.fillStyle = 'rgba(70, 84, 100, 0.55)';
  for (let y = 0; y < 4; y++) ctx.fillRect(0, y * 128 + 112, 512, 16);
  // aluminium mullions / transoms
  ctx.fillStyle = '#d7dde3';
  for (let x = 0; x <= 512; x += 128) ctx.fillRect(x - 3, 0, 6, 512);
  for (let y = 0; y <= 512; y += 128) ctx.fillRect(0, y - 2, 512, 4);
  ctx.fillStyle = 'rgba(215, 221, 227, 0.7)';
  for (let x = 64; x < 512; x += 128) ctx.fillRect(x - 1, 0, 2, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function makeRoofTexture() {
  // Standing-seam metal roof (light silver, like Centrair's terminal roofs)
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c4cad1';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = 'rgba(60,70,80,0.18)'; ctx.fillRect(x + 2, 0, 2, 256);
  }
  for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(90,100,110,${Math.random() * 0.05})`; ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// Give a box mesh's material a texture repeated by real-world size (avoids one texture stretched over 300 m)
function sizedMaterial(baseMat, w, h, d, modW = 3, modH = 4.5) {
  const m = baseMat.clone();
  if (baseMat.map) {
    m.map = baseMat.map.clone();
    m.map.needsUpdate = true;
    m.map.repeat.set(Math.max(1, Math.max(w, d) / (modW * 4)), Math.max(1, h / (modH * 4)));
  }
  return m;
}

const standBadgeCache = new Map();
function makeStandBadgeTexture(numStr) {
  const key = String(numStr);
  if (standBadgeCache.has(key)) return standBadgeCache.get(key);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 144);
  ctx.fillStyle = '#FACC15';
  ctx.font = key.length >= 3 ? '900 72px monospace' : '900 84px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(key, 128, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  standBadgeCache.set(key, tex);
  return tex;
}

function makeRoadMarkingTexture(text, bg = '#334155', fg = '#FACC15', border = null) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 492, 140);
  }
  ctx.fillStyle = fg;
  ctx.font = '900 62px "Be Vietnam Pro", "Hiragino Sans", "Noto Sans JP", -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFrontPrioritySignTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(10, 214, 236, 22);
  ctx.beginPath();
  ctx.moveTo(128, 198);
  ctx.lineTo(28, 28);
  ctx.lineTo(228, 28);
  ctx.closePath();
  ctx.fillStyle = '#DC2626';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(128, 168);
  ctx.lineTo(56, 46);
  ctx.lineTo(200, 46);
  ctx.closePath();
  ctx.fillStyle = '#CBD5E1';
  ctx.fill();
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(122, 62, 12, 74);
  ctx.fillRect(88, 86, 80, 14);
  ctx.fillRect(108, 122, 40, 9);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGseMesh(kind, opts = {}) {
  // Mọi xe GSE dùng chung thư viện gseLibrary3D.js → cùng tỷ lệ, màu, cabin, bánh xe, đèn xoay
  if (kind !== 'musky_train') {
    const libKind = kind === 'tractor' ? 'tractor' : kind;
    return buildGse(libKind, opts.deckY || 2.8, { ...opts, uldCode: opts.uldType || opts.uldCode });
  }
  const g = new THREE.Group();
  const addBox = (w, h, d, col, x, y, z, metal = 0.25, rough = 0.4) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: col, metalness: metal, roughness: rough })
    );
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  {
    // 4-Car Meitetsu 2000 Series "μ-SKY" Limited Express (Centrair Airport Line Blue & White!)
    for (let ci = 0; ci < 4; ci++) {
      const cz = (ci - 1.5) * 20.6;
      addBox(2.85, 3.35, 19.6, 0xf8fafc, 0, 2.35, cz, 0.3, 0.28);
      addBox(2.90, 0.95, 19.65, 0x1d4ed8, 0, 1.55, cz, 0.35, 0.3);
      addBox(2.91, 0.72, 17.8, 0x0f172a, 0, 2.65, cz, 0.8, 0.12);
      addBox(2.75, 0.35, 19.2, 0x94a3b8, 0, 4.15, cz, 0.45, 0.4);
    }
  }
  return g;
}

export class AirportScene3D {
  constructor(canvas, hudCanvas, opts = {}) {
    this.canvas = canvas;
    this.hudCanvas = hudCanvas;
    this.compact = Boolean(opts.compact);
    this.onInteract = opts.onInteract || null;
    this.disposed = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this._ctxLost = false;
    this._farLod = false;
    const ensureDiag = () => {
      if (typeof window === 'undefined') return null;
      window.__a3dDiag = window.__a3dDiag || {
        contextLostCount: 0,
        contextRestoredCount: 0,
        controllerChangeCount: 0,
        navType: (typeof performance !== 'undefined' && performance.getEntriesByType?.('navigation')?.[0]?.type) || 'unknown'
      };
      return window.__a3dDiag;
    };
    ensureDiag();
    this._onCtxLost = e => {
      e.preventDefault();
      this._ctxLost = true;
      const d = ensureDiag();
      if (d) d.contextLostCount++;
      console.warn('[AirportScene3D] WebGL context lost — waiting for restore without page reload', d);
    };
    this._onCtxRestored = () => {
      this._ctxLost = false;
      const d = ensureDiag();
      if (d) d.contextRestoredCount++;
      console.info('[AirportScene3D] WebGL context restored — rebuilding renderer state', d);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.98;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.envKey = null;
      this._updateEnvironment('day');
      this.builtAirportId = null;
      this.builtFleetId = null;
      this.renderer.shadowMap.needsUpdate = true;
    };
    canvas.addEventListener('webglcontextlost', this._onCtxLost, false);
    canvas.addEventListener('webglcontextrestored', this._onCtxRestored, false);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xbcdaf5, 420, 6400);
    this.envKey = null;
    this._updateEnvironment('day');

    // 15,000m far clip so the full 4,370m × 1,920m island, 3,500m runway, 2.5km Skyway Bridge & Tokoname coast never clip!
    this.camera = new THREE.PerspectiveCamera(48, 16 / 9, 1.4, 15000);
    this.camera.position.set(38, 22, 54);
    this.smoothCam = null;

    this.sunLight = new THREE.DirectionalLight(0xfff8eb, 2.15);
    this.sunLight.position.set(160, 280, 140);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 25;
    this.sunLight.shadow.camera.far = 920;
    const d = 225;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xdde7f1, 0x6b665e, 0.5);
    this.scene.add(this.hemiLight);

    this.createSkyDome();

    this.staticGroup = new THREE.Group();
    this.scene.add(this.staticGroup);

    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.dynamicGroup);

    this.interactiveObjects = [];
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.texConcrete = makeConcreteTexture();
    this.texApron = makeApronConcreteTexture(); // T16: 40 m tile = 8×8 real 5 m PCC slabs
    this.texGlass = makeGlassTexture();
    this.builtAirportId = null;
    this.builtFleetId = null;
    this.ilsLamps = [];
    this.trafficActors = {};

    // Real-time Rear-View Mirror RenderTargets for TT Driver Cab (gse_cab)
    this.mirrorRT_L = new THREE.WebGLRenderTarget(256, 192, { depthBuffer: true });
    this.mirrorRT_R = new THREE.WebGLRenderTarget(256, 192, { depthBuffer: true });
    this.mirrorRT_L.texture.wrapS = THREE.RepeatWrapping;
    this.mirrorRT_L.texture.repeat.set(-1, 1);
    this.mirrorRT_L.texture.offset.set(1, 0);
    this.mirrorRT_R.texture.wrapS = THREE.RepeatWrapping;
    this.mirrorRT_R.texture.repeat.set(-1, 1);
    this.mirrorRT_R.texture.offset.set(1, 0);
    this.mirrorCamL = new THREE.PerspectiveCamera(58, 256 / 192, 0.4, 900);
    this.mirrorCamR = new THREE.PerspectiveCamera(58, 256 / 192, 0.4, 900);

    this.buildStaticAirport('NGO');
    this.initDynamicActors();

    this.composer = null;
    this.bloomPass = null;
    this.initPostProcessing();

    this._onPointerDown = e => this.handlePointerClick(e);
    this._onPointerMove = e => this.handlePointerHover(e);
    this.canvas.addEventListener('click', this._onPointerDown);
    this.canvas.addEventListener('mousemove', this._onPointerMove);
  }

  async initPostProcessing() {
    return;
  }

  createSkyDome() {
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopCol: { value: new THREE.Color(0x1f5ca8) },
        uHorizonCol: { value: new THREE.Color(0xbddcf7) },
        uSunDir: { value: new THREE.Vector3(0.42, 0.78, 0.36).normalize() },
        uSunCol: { value: new THREE.Color(0xfff6dc) },
        uNight: { value: 0.0 }
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopCol;
        uniform vec3 uHorizonCol;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform float uNight;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonCol, uTopCol, pow(h, 0.52));
          float sd = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSunCol * (pow(sd, 18.0) * 0.48 + smoothstep(0.996, 0.9994, sd) * 1.8) * (1.0 - uNight * 0.9);
          if (uNight > 0.5 && h > 0.1) {
            float st = fract(sin(dot(floor(vDir * 240.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            if (st > 0.995) col += vec3(0.9, 0.95, 1.0) * uNight;
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyMat = skyMat;
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(11500, 28, 16), skyMat);
    this.scene.add(this.skyMesh);
  }

  buildStaticAirport(airportId) {
    this.builtAirportId = airportId;
    while (this.staticGroup.children.length) this.staticGroup.remove(this.staticGroup.children[0]);
    this.ilsLamps = [];

    const ap = A3D_AIRPORTS[airportId] || A3D_AIRPORTS.NGO;
    const boxMatCache = new Map();
    const addBox = (w, h, d, col, x, y, z, matExtra = {}) => {
      const mKey = `${col}_${matExtra.roughness ?? 0.65}_${matExtra.metalness ?? 0.12}_${matExtra.transparent ? 1 : 0}_${matExtra.opacity ?? 1}_${matExtra.map ? matExtra.map.uuid : ''}`;
      let mat = boxMatCache.get(mKey);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.65, metalness: 0.12, ...matExtra });
        boxMatCache.set(mKey, mat);
      }
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      // T12 Section 3: Only nearby static structures (< 300 m from Spot 7) cast shadows!
      m.castShadow = h > 0.6 && Math.hypot(x - (-10), z - 10) < 300;
      m.receiveShadow = true;
      this.staticGroup.add(m);
      return m;
    };

    // 1. Vast Ise Bay / Regional Sea or Mainland Terrain (18km × 16km)
    const seaHex = (ap.seaCol[0] << 16) | (ap.seaCol[1] << 8) | ap.seaCol[2];
    // T16: real water is a dielectric (metalness 0) with small moving ripples, not a dark mirror.
    const seaMat = ap.island
      ? createSeaMaterial(0x3f6f86, { roughness: 0.3, repeat: 300 })
      : new THREE.MeshStandardMaterial({ color: seaHex, roughness: 0.88, metalness: 0.05 });
    this.seaMat = seaMat;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(18000, 16000), seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = ap.island ? -2.2 : -0.35;
    sea.receiveShadow = true;
    this.staticGroup.add(sea);
    this.seaMesh = sea;

    // 2. Authentic 1:1 Meter Chamfered Artificial Island (Chubu Centrair RJGG)
    //    Extended West to NGO_FRAME.RWY_Z - 165 (~ -900m) to hold RWY 18/36 + 8.5km perimeter road cleanly on land!
    const landHex = (ap.landCol[0] << 16) | (ap.landCol[1] << 8) | ap.landCol[2];
    const westWallZ = NGO_FRAME.RWY_Z - 165;
    const islandPts = [
      [-2120, westWallZ], [1980, westWallZ], [2250, -560], [2250, 480],
      [1650, 960], [380, 1190], [-760, 1190], [-1560, 860],
      [-2240, 460], [-2240, -560]
    ];
    const islShape = new THREE.Shape();
    islShape.moveTo(islandPts[0][0], -islandPts[0][1]);
    for (let i = 1; i < islandPts.length; i++) islShape.lineTo(islandPts[i][0], -islandPts[i][1]);
    islShape.closePath();
    const islDepth = ap.island ? 2.2 : 0.35;
    const islGeo = new THREE.ExtrudeGeometry(islShape, { depth: islDepth, bevelEnabled: false });
    islGeo.rotateX(-Math.PI / 2);
    const islMesh = new THREE.Mesh(
      islGeo,
      new THREE.MeshStandardMaterial({ color: landHex, roughness: ap.snow ? 0.55 : 0.88, metalness: 0.04 })
    );
    islMesh.position.y = -islDepth;
    islMesh.receiveShadow = true;
    this.staticGroup.add(islMesh);

    // Concrete Seawall Revetment (護岸) around the 4.37km Island
    if (ap.island) {
      for (let i = 0; i < islandPts.length; i++) {
        const [ax, az] = islandPts[i];
        const [bx, bz] = islandPts[(i + 1) % islandPts.length];
        const len = Math.hypot(bx - ax, bz - az);
        const wall = addBox(6.5, 2.7, len + 4, 0x8b95a5, (ax + bx) * 0.5, -0.65, (az + bz) * 0.5, { roughness: 0.82 });
        wall.rotation.y = Math.atan2(bx - ax, bz - az);
      }
    }

    // 3. 2.5km Centrair Skyway & Meitetsu Airport Line Bridge + Tokoname Mainland Shoreline (East +Z)
    if (ap.bridge) {
      // Highway deck (x = 104..124) & Meitetsu Dual-Track Railway Viaduct (x = 128..140) spanning z = 360 .. 2,860m!
      addBox(22, 2.4, 2500, 0x94a3b8, 113, 8.2, 1610, { roughness: 0.65 });
      addBox(19, 0.12, 2500, 0x334155, 113, 9.48, 1610, { roughness: 0.8 });
      addBox(0.5, 0.06, 2480, 0xf8fafc, 113, 9.56, 1610);
      addBox(11.5, 2.2, 2500, 0xcbd5e1, 134, 8.6, 1610, { roughness: 0.55 });
      addBox(0.35, 0.14, 2490, 0x475569, 131.8, 9.8, 1610, { metalness: 0.7 });
      addBox(0.35, 0.14, 2490, 0x475569, 136.2, 9.8, 1610, { metalness: 0.7 });
      for (let pz = 460; pz <= 2760; pz += 115) {
        addBox(30, 10.6, 5.5, 0x94a3b8, 122, 3.1, pz, { roughness: 0.75 });
      }
      // Tokoname / Rinku Mainland Coastline & Hills at z = 2,860 .. 4,900m
      addBox(9200, 3.2, 2200, 0x567354, 0, -0.6, 3960, { roughness: 0.9 });
      [[-1400, 3800, 520, 145], [260, 4150, 680, 185], [1750, 3950, 590, 160]].forEach(([mx, mz, mr, mh]) => {
        const hill = new THREE.Mesh(new THREE.ConeGeometry(mr, mh, 12), new THREE.MeshStandardMaterial({ color: 0x4b6850, roughness: 0.92 }));
        hill.position.set(mx, mh * 0.45, mz);
        this.staticGroup.add(hill);
      });
    }

    // Distant Mie / Suzuka Mountain Silhouette across West Ise Bay (z ≈ -4,800m)
    // T16: hazy layered ridges (Suzuka range ~25 km away, scaled into the 9 km scene) instead of flat cones.
    this.builtAirportSnow = Boolean(ap.snow);
    if (this.ridges) { this.ridges.removeFromParent(); this.ridges = null; }
    this.ridges = buildRidgeSilhouettes({
      center: [0, 0],
      angleFrom: -Math.PI + 0.55, angleTo: -0.55,
      baseColor: ap.snow ? 0x8fa3ba : 0x4a5e70,
      layers: [
        { dist: 9600, height: 560, rough: 0.5, haze: 0.62, seed: 11 },
        { dist: 8600, height: 330, rough: 0.75, haze: 0.44, seed: 23 }
      ]
    });
    this.staticGroup.add(this.ridges);

    if (ap.city) {
      [[-950, 1450, 65, 140], [-740, 1520, 75, 185], [680, 1480, 70, 165], [920, 1420, 64, 130]].forEach(([bx, bz, bw, bh]) => {
        addBox(bw, bh, bw, 0xc3d7ee, bx, bh * 0.5, bz, { map: this.texGlass, roughness: 0.2, metalness: 0.65 });
      });
    }
    if (ap.snow) {
      for (let tx = -1600; tx <= 1600; tx += 160) {
        const pine = new THREE.Mesh(new THREE.ConeGeometry(7.5, 22, 7), new THREE.MeshStandardMaterial({ color: 0x305642, roughness: 0.85 }));
        pine.position.set(tx, 11, 520);
        this.staticGroup.add(pine);
      }
    }

    const addDecal = (tex, w, d, x, y, z, rotY = 0) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.72,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rotY;
      m.position.set(x, y + 0.08, z);
      m.renderOrder = 5;
      m.receiveShadow = true;
      this.staticGroup.add(m);
      return m;
    };

    const texPriority = makeFrontPrioritySignTexture();
    const texStop = makeRoadMarkingTexture('STOP', '#334155', '#FFFFFF');
    const texBlast = makeRoadMarkingTexture('ブラスト注意', '#334155', '#FACC15', '#FACC15');
    const texNoPar = makeRoadMarkingTexture('並走禁止', '#334155', '#FACC15');
    const texIls = makeRoadMarkingTexture('ILS制限区域', '#334155', '#FFFFFF', '#2563EB');
    const texH38 = makeRoadMarkingTexture('高さ制限 3.8m', '#FACC15', '#0F172A', '#DC2626');

    // 4. TRUE 1:1 SCALE RUNWAY 36/18 (3,500m × 60m at NGO_FRAME.RWY_X / RWY_Z — T09 A1)
    const rwyX = NGO_FRAME.RWY_X;
    const rwyZ = NGO_FRAME.RWY_Z;
    const rwyLen = airportId === 'NRT' ? 4000 : (airportId === 'CTS' ? 3000 : 3500);
    const rwyTex = makeRunwayTexture(ap.rwy, ap.snow);
    this.runwayMat = new THREE.MeshStandardMaterial({
      map: rwyTex,
      roughness: 0.72,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    // Graded grass safety strip around runway
    addBox(rwyLen + 360, 0.04, 190, ap.snow ? 0xdbe5ef : 0x5c7c54, rwyX, 0.01, rwyZ, { roughness: 0.92 });
    const rwy = new THREE.Mesh(new THREE.PlaneGeometry(rwyLen, 60), this.runwayMat);
    rwy.rotation.x = -Math.PI / 2;
    rwy.position.set(rwyX, 0.14, rwyZ);
    rwy.renderOrder = 3;
    rwy.receiveShadow = true;
    this.staticGroup.add(rwy);

    // 420m Approach Lighting System (ALS) Piers extending into Ise Bay off South (RWY 36) & North (RWY 18) ends
    [-1, 1].forEach(dir => {
      const startX = rwyX + dir * (rwyLen * 0.5 + 15);
      addBox(420, 1.2, 4.2, 0x94a3b8, startX + dir * 210, 0.8, rwyZ, { metalness: 0.35 });
      for (let step = 30; step <= 420; step += 45) {
        const px = startX + dir * step;
        addBox(2.2, 3.4, 2.2, 0x64748b, px, -0.7, rwyZ);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, step === 210 ? 22 : 9.5), new THREE.MeshBasicMaterial({ color: 0xfffbeb }));
        bar.position.set(px, 1.65, rwyZ);
        this.staticGroup.add(bar);
      }
    });

    // Instanced Runway Edge Lights + Threshold Bars + Dual PAPI (all anchored to rwyX / rwyZ)
    {
      const halfR = rwyLen * 0.5 - 12;
      const step = 60;
      const cnt = Math.floor((halfR * 2) / step) * 2 + 8;
      const edgeInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.68, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfef9c3 }), cnt);
      const dummy = new THREE.Object3D();
      let idx = 0;
      for (let lx = -halfR; lx <= halfR; lx += step) {
        [-31.8, 31.8].forEach(lz => {
          if (idx < cnt) {
            dummy.position.set(rwyX + lx, 0.55, rwyZ + lz);
            dummy.updateMatrix();
            edgeInst.setMatrixAt(idx++, dummy.matrix);
          }
        });
      }
      edgeInst.count = idx;
      this.staticGroup.add(edgeInst);

      const thrGeo = new THREE.SphereGeometry(0.62, 6, 6);
      const gInst = new THREE.InstancedMesh(thrGeo, new THREE.MeshBasicMaterial({ color: 0x22c55e }), 12);
      const rInst = new THREE.InstancedMesh(thrGeo, new THREE.MeshBasicMaterial({ color: 0xef4444 }), 12);
      let ti = 0;
      for (let tz = -28; tz <= 28; tz += 5.6) {
        dummy.position.set(rwyX - rwyLen * 0.5 + 3, 0.52, rwyZ + tz);
        dummy.updateMatrix(); gInst.setMatrixAt(ti, dummy.matrix);
        dummy.position.set(rwyX + rwyLen * 0.5 - 3, 0.52, rwyZ + tz);
        dummy.updateMatrix(); rInst.setMatrixAt(ti, dummy.matrix);
        ti++;
      }
      gInst.count = ti; rInst.count = ti;
      this.staticGroup.add(gInst, rInst);

      [rwyX - rwyLen * 0.5 + 360, rwyX + rwyLen * 0.5 - 360].forEach(px => {
        for (let pi = 0; pi < 4; pi++) {
          const papi = new THREE.Mesh(
            new THREE.BoxGeometry(1.5, 0.95, 1.4),
            new THREE.MeshBasicMaterial({ color: pi < 2 ? 0xffffff : 0xef4444 })
          );
          papi.position.set(px, 0.75, rwyZ - 38 - pi * 4.2);
          this.staticGroup.add(papi);
        }
      });
    }

    // 5. FULL DATA-DRIVEN NGO TAXIWAYS (TWY A/B/C + Apron Taxiway + Taxilanes + Rapid Exits A1–A10 — T09 A2–A5)
    //    All pavements & markings batched into merged BufferGeometries (keeps draw calls low!).
    const twyPavQuads = [];
    const roadPavQuads = [];
    const blackLineQuads = [];
    const yellowLineQuads = [];
    const whiteLineQuads = [];
    const blueLineQuads = [];
    const redLineQuads = [];

    const pushSeg = (arr, ax, az, bx, bz, thick, y, pad = 0) => {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) return;
      arr.push({ cx: (ax + bx) * 0.5, cz: (az + bz) * 0.5, w: thick, d: len + pad, rotY: Math.atan2(bx - ax, bz - az), y });
    };
    // T10 C1: Yellow centerline with 0.15 m black border on each side (visible on bright concrete apron)
    const pushCenterline = (ax, az, bx, bz, yellowW, y, borderEach = 0.15) => {
      pushSeg(blackLineQuads, ax, az, bx, bz, yellowW + borderEach * 2, y - 0.004, 0);
      pushSeg(yellowLineQuads, ax, az, bx, bz, yellowW, y, 0);
    };
    const pushTwyStrip = (ax, az, bx, bz, widthM = 30, edgeLines = false) => {
      pushSeg(twyPavQuads, ax, az, bx, bz, widthM, 0.06, widthM * 0.35);
      pushCenterline(ax, az, bx, bz, 0.25, 0.095, 0.15);
      if (edgeLines) {
        const len = Math.hypot(bx - ax, bz - az);
        if (len > 0.1) {
          const nx = -(bz - az) / len * (widthM * 0.48);
          const nz = (bx - ax) / len * (widthM * 0.48);
          pushSeg(yellowLineQuads, ax + nx, az + nz, bx + nx, bz + nz, 0.28, 0.093, 0);
          pushSeg(yellowLineQuads, ax - nx, az - nz, bx - nx, bz - nz, 0.28, 0.093, 0);
        }
      }
    };

    // Helper: push axis-aligned red boundary line with automatic gaps wherever a service-lane crossing intersects (T09 R1)
    const crossingBoxes = NGO_ROADS.filter(r => r.kind === 'crossing').map(r => ngoSegBox(r, 0.5));
    const pushRedLineGapped = (ax, az, bx, bz, thick, y) => {
      const horiz = Math.abs(az - bz) < 0.01;
      const lo = horiz ? Math.min(ax, bx) : Math.min(az, bz);
      const hi = horiz ? Math.max(ax, bx) : Math.max(az, bz);
      const gaps = [];
      for (const cb of crossingBoxes) {
        if (horiz) {
          if (az >= cb.z1 && az <= cb.z2 && cb.x2 > lo && cb.x1 < hi) gaps.push([Math.max(lo, cb.x1), Math.min(hi, cb.x2)]);
        } else {
          if (ax >= cb.x1 && ax <= cb.x2 && cb.z2 > lo && cb.z1 < hi) gaps.push([Math.max(lo, cb.z1), Math.min(hi, cb.z2)]);
        }
      }
      gaps.sort((a, b) => a[0] - b[0]);
      let cur = lo;
      for (const [g0, g1] of gaps) {
        if (g0 > cur + 0.5) {
          if (horiz) pushSeg(redLineQuads, cur, az, g0, az, thick, y, 0);
          else pushSeg(redLineQuads, ax, cur, ax, g0, thick, y, 0);
        }
        cur = Math.max(cur, g1);
      }
      if (hi > cur + 0.5) {
        if (horiz) pushSeg(redLineQuads, cur, az, hi, az, thick, y, 0);
        else pushSeg(redLineQuads, ax, cur, ax, hi, thick, y, 0);
      }
    };

    // Draw all TWY A/B/C, Apron Taxiway & Concrete-Surface Taxilanes directly from NGO_TAXIWAYS (T09 A2/A5/R1)
    NGO_TAXIWAYS.forEach(tw => {
      if (tw.kind === 'runway') return;
      const [[ax, az], [bx, bz]] = tw.cl;
      if (tw.kind === 'taxilane') {
        // R1 + T10 C1: Centrair apron taxilanes sit on CONCRETE: yellow centerline with 0.15 m black border + solid red boundary lines both sides
        pushCenterline(ax, az, bx, bz, 0.25, 0.095, 0.15);
        const len = Math.hypot(bx - ax, bz - az);
        if (len > 0.1) {
          const hw = tw.width * 0.5;
          const nx = -(bz - az) / len * hw;
          const nz = (bx - ax) / len * hw;
          pushRedLineGapped(ax + nx, az + nz, bx + nx, bz + nz, 0.45, 0.104);
          pushRedLineGapped(ax - nx, az - nz, bx - nx, bz - nz, 0.45, 0.104);
        }
      } else {
        pushTwyStrip(ax, az, bx, bz, tw.width, false);
      }
    });

    // Smooth ~60 m radius curved jog fillets at x = 400 (TWY A, TWY B, Apron Taxiway — T09 A2)
    [
      [-560, -525, 30], // TWY A jog
      [-484, -440, 30], // TWY B jog
      [-408, -352, 30]  // Apron taxiway jog
    ].forEach(([zS, zN, w]) => {
      const pts = [];
      const steps = 8;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const sm = t * t * (3 - 2 * t);
        pts.push([400 - 60 + 120 * t, zS + (zN - zS) * sm]);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        pushTwyStrip(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w, false);
      }
    });

    // Rapid Exits A1–A10 shifted by NGO_FRAME.RWY_X (-128.2), widths 32m (A1/A10) & 34m (A2–A9) (T09 A3)
    [
      [-1720, -1720, 32], // A1 (RWY 36 threshold)
      [-1380, -1290, 34], // A2
      [-960, -860, 34],   // A3
      [-520, -430, 34],   // A4 (High-speed exit)
      [-160, -160, 34],   // A5
      [180, 255, 34],     // A6 (High-speed exit)
      [560, 470, 34],     // A7
      [980, 890, 34],     // A8
      [1380, 1300, 34],   // A9
      [1720, 1720, 32]    // A10 (RWY 18 threshold)
    ].forEach(([rxOff, axOff, w]) => {
      const rx = rwyX + rxOff;
      const ax = rwyX + axOff;
      const twyAZ = ax >= 400 ? -525 : -560;
      pushTwyStrip(rx, rwyZ, ax, twyAZ, w, false);
      // Red/Yellow Runway Hold-Short Bar (90 m east of RWY centerline)
      const holdZ = rwyZ + 90;
      const u = (holdZ - rwyZ) / (twyAZ - rwyZ);
      const hx = rx + (ax - rx) * u;
      redLineQuads.push({ cx: hx, cz: holdZ, w, d: 1.2, rotY: 0, y: 0.11 });
      yellowLineQuads.push({ cx: hx, cz: holdZ + 1.4, w, d: 0.55, rotY: 0, y: 0.115 });
    });

    // Crossovers connecting TWY A ↔ TWY B ↔ Apron Taxiway / TWY C (34 m wide — T09 A3; approx — chưa đối chiếu AD chart)
    [-1480, -1091, -791, -492, -405, -46, 42, 352, 560, 960, 1380, 1590].forEach(cx => {
      const zA = cx >= 400 ? -525 : -560;
      const zC = cx >= 400 ? -352 : -408;
      pushTwyStrip(cx, zA, cx, zC, 34, false);
    });

    // 6. FULL 1:1 CONCRETE APRONS covering all 99 AIP stands (T1, Pier, T2, Remote 200–600, Cargo 101–119 & North GA)
    // T16: real 5 m slab pattern (UVs in metres / 40) + world-space weathering so 3.5 km of apron never looks tiled.
    this.apronMat = applyGroundWeathering(
      new THREE.MeshStandardMaterial({ map: this.texApron, color: 0xeceeee, roughness: 0.84, metalness: 0.0 }),
      { tag: 'apron', strength: 1.0 }
    );
    const addApronSlab = (w, d, cx, cz) => {
      const geo = new THREE.PlaneGeometry(w, d);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w + cx) / APRON_TILE_M, (uv.getY(i) * d - cz) / APRON_TILE_M);
      const m = new THREE.Mesh(geo, this.apronMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(cx, 0.04, cz);
      m.receiveShadow = true;
      this.staticGroup.add(m);
    };
    addApronSlab(3520, 560, 220, -100);   // Continuous Main + Pier + Remote 200–600 + Cargo + T2 Apron (-1540..+1980, z=-380..+180)
    addApronSlab(520, 180, -1180, 140);   // T2 East Apron (#77–#80 & J-TAXILANE)

    // 7. DATA-DRIVEN GSE ROADS & SERVICE LANE CROSSINGS FROM NGO_ROADS (T09 A6)
    NGO_ROADS.forEach(rd => {
      const [[ax, az], [bx, bz]] = rd.cl;
      const isHoriz = Math.abs(az - bz) < 0.01;
      const len = Math.hypot(bx - ax, bz - az);
      const hw = rd.width * 0.5;
      pushSeg(roadPavQuads, ax, az, bx, bz, rd.width, 0.068, 0);
      if (rd.kind === 'crossing') {
        // White zebra / zipper stripes along crossing edges + center dashed line
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        const nx = -dz, nz = dx;
        pushSeg(whiteLineQuads, ax, az, bx, bz, 0.34, 0.106, 0);
        for (let s = 2; s < len - 2; s += 4.5) {
          const sx = ax + dx * s, sz = az + dz * s;
          pushSeg(whiteLineQuads, sx + nx * (hw - 0.5), sz + nz * (hw - 0.5), sx + dx * 2.1 + nx * (hw - 0.5), sz + dz * 2.1 + nz * (hw - 0.5), 0.32, 0.106, 0);
          pushSeg(whiteLineQuads, sx - nx * (hw - 0.5), sz - nz * (hw - 0.5), sx + dx * 2.1 - nx * (hw - 0.5), sz + dz * 2.1 - nz * (hw - 0.5), 0.32, 0.106, 0);
        }
        // Priority stop markings at both entrances of the crossing
        const rotA = isHoriz ? Math.PI / 2 : Math.PI;
        const rotB = isHoriz ? -Math.PI / 2 : 0;
        addDecal(texPriority, 7.2, 7.2, ax + dx * 5.5, 0.115, az + dz * 5.5, rotA);
        addDecal(texPriority, 7.2, 7.2, bx - dx * 5.5, 0.115, bz - dz * 5.5, rotB);
      } else {
        // Standard GSE road: white edge lines + dashed white center line
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        const nx = -dz * (hw - 0.3), nz = dx * (hw - 0.3);
        pushSeg(whiteLineQuads, ax + nx, az + nz, bx + nx, bz + nz, 0.24, 0.102, 0);
        pushSeg(whiteLineQuads, ax - nx, az - nz, bx - nx, bz - nz, 0.24, 0.102, 0);
        for (let s = 4; s < len - 6; s += 16) {
          pushSeg(whiteLineQuads, ax + dx * s, az + dz * s, ax + dx * (s + 7), az + dz * (s + 7), 0.24, 0.102, 0);
        }
      }
    });

    // 4 Official 前方航空機優先標識 (Aircraft-Ahead Priority Signs) from NGO_TRAFFIC_RULES (T09 D4)
    (NGO_TRAFFIC_RULES.aircraftAheadPrioritySigns || []).forEach(ps => {
      const [px, pz] = ps.at;
      addDecal(texPriority, 6.8, 6.8, px, 0.115, pz, Math.PI / 2);
      whiteLineQuads.push({ cx: px, cz: pz, w: 0.45, d: 6.8, rotY: 0, y: 0.112 });
    });

    // Red ABL Boundary derived directly from Apron taxiway OFZ edge in NGO_TAXIWAYS (教材2 J03-7, T09 R1)
    NGO_TAXIWAYS.filter(t => /Apron taxiway/.test(t.id) && !/jog/.test(t.id)).forEach(t => {
      const [[ax, az], [bx, bz]] = t.cl;
      const ablZ = az + (t.ofz ?? t.width * 0.5);
      pushRedLineGapped(Math.min(ax, bx), ablZ, Math.max(ax, bx), ablZ, 0.85, 0.104);
    });

    // Green Pedestrian & Bicycle Walkway along T1 facade (z = 57.2) + 2 Crosswalks near Spot 8 & Spot 9 (教材1 J03-2 §09)
    addBox(1340, 0.04, 2.2, 0x16a34a, -260, 0.095, 57.0);
    [-120, -195].forEach(cx => {
      for (let zx = cx - 6; zx <= cx + 6; zx += 2.2) {
        whiteLineQuads.push({ cx: zx, cz: 50, w: 1.0, d: 10.5, rotY: 0, y: 0.106 });
      }
    });

    // 8.5km Airport Perimeter Road anchored at z = NGO_FRAME.RWY_Z - 105 (T09 B7)
    const perimZ = rwyZ - 105;
    pushSeg(roadPavQuads, -2060, perimZ, 2000, perimZ, 15, 0.06, 0);
    pushSeg(roadPavQuads, -2060, perimZ, -2060, 460, 15, 0.06, 0);
    pushSeg(roadPavQuads, 2000, perimZ, 2000, 320, 15, 0.06, 0);
    for (let px = -2020; px <= 1960; px += 36) {
      whiteLineQuads.push({ cx: px, cz: perimZ, w: 14, d: 0.38, rotY: 0, y: 0.098 });
    }
    addDecal(texStop, 12, 4.8, -2060, 0.11, rwyZ, Math.PI / 2);
    addDecal(texStop, 12, 4.8, 2000, 0.11, rwyZ, Math.PI / 2);

    // Official Blue-Bordered ILS Restricted Zones with Illuminated Red Warning Lamps along West Perimeter Road
    [[-1420, 260], [-320, 110], [1180, 260]].forEach(([ix, iw], idx) => {
      blueLineQuads.push({ cx: ix, cz: perimZ + 7.8, w: iw, d: 0.85, rotY: 0, y: 0.105 });
      blueLineQuads.push({ cx: ix, cz: perimZ - 7.8, w: iw, d: 0.85, rotY: 0, y: 0.105 });
      addDecal(texIls, 22, 6.2, ix, 0.11, perimZ);
      const poleX = ix + iw * 0.48;
      addBox(0.55, 5.2, 0.55, 0x94a3b8, poleX, 2.6, perimZ + 9.5);
      addBox(4.8, 2.2, 0.35, 0xf8fafc, poleX, 4.2, perimZ + 9.5);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 12), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      lamp.position.set(poleX, 6.0, perimZ + 9.5);
      this.staticGroup.add(lamp);
      this.ilsLamps.push(lamp);
      if (idx === 1) this.ilsLampMesh = lamp;
    });

    // 8. INTERACTIVE SPOTS (6, 7, 14) + ALL 99 AIP STANDS FROM NGO_STANDS (T09 A8 & B2)
    const eraRedMat = new THREE.MeshBasicMaterial({ color: 0xef233c, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 });
    const eraWhtMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 });
    const eraTintMat = new THREE.MeshBasicMaterial({ color: 0xef233c, transparent: true, opacity: 0.055, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });

    const pushDashedBox = (x1, z1, x2, z2) => {
      const side = (ax, az, bx, bz) => {
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.1) return;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        for (let d = 0; d < len; d += 3.0) {
          const e = Math.min(len, d + 1.8);
          pushSeg(whiteLineQuads, ax + dx * d, az + dz * d, ax + dx * e, az + dz * e, 0.24, 0.112, 0);
        }
      };
      side(x1, z1, x2, z1); side(x2, z1, x2, z2); side(x2, z2, x1, z2); side(x1, z2, x1, z1);
    };

    const interactiveNos = new Set(A3D_SPOTS.map(sp => String(sp.ngoNo)));

    // 8A. Full Interactive Markings for Spot 6, Spot 7 & Spot 14 (supports heading +z / +x / -x via spotLocalToWorld)
    A3D_SPOTS.forEach(sp => {
      const rotY = spotHeadingYaw(sp.heading);
      const toW = (lx, lz) => spotLocalToWorld(sp, lx, lz);
      const st = ngoStand(sp.ngoNo) || { no: String(sp.ngoNo), x: sp.cx, z: sp.cz, heading: sp.heading, maxCode: 'E' };
      const mk = ngoStandMarkings(st, sp);

      // Yellow lead-in (black-bordered for bright concrete) + stop bars + white NLG reference bar
      pushCenterline(mk.lead[0][0], mk.lead[0][1], mk.lead[1][0], mk.lead[1][1], 0.22, 0.088, 0.15);
      pushSeg(yellowLineQuads, mk.stopBar[0][0], mk.stopBar[0][1], mk.stopBar[1][0], mk.stopBar[1][1], 0.45, 0.092, 0);
      if (mk.stopBarB) {
        pushSeg(yellowLineQuads, mk.stopBarB[0][0], mk.stopBarB[0][1], mk.stopBarB[1][0], mk.stopBarB[1][1], 0.32, 0.092, 0);
      }
      const [ng0x, ng0z] = toW(-1.7, -8.5);
      const [ng1x, ng1z] = toW( 1.7, -8.5);
      pushSeg(whiteLineQuads, ng0x, ng0z, ng1x, ng1z, 0.28, 0.092, 0);

      // 4 Color-Coded Apron Utility Pits (Hydrant, Bonding, GPU, PC-Air)
      [[-10.6, -2.0, 1.4, 0xf8fafc], [-11.8, 0.2, 0.75, 0xef4444], [-5.8, 16.5, 1.1, 0x2563eb], [5.2, 10.5, 1.1, 0xfacc15]].forEach(([px, pz, sz, col]) => {
        const [wx, wz] = toW(px, pz);
        addBox(sz, 0.05, sz, col, wx, 0.095, wz);
      });

      // Port (+X local) PBB Red Cross-Hatched Zone
      const [pbbCx, pbbCz] = toW(12.2, 11.5);
      const pbbZone = addBox(16.5, 0.04, 9.2, 0xdc2626, pbbCx, 0.08, pbbCz, { transparent: true, opacity: 0.20 });
      pbbZone.rotation.y = rotY;
      for (let hx = -6.5; hx <= 6.5; hx += 3.2) {
        const [bx, bz] = toW(12.2 + hx, 11.5);
        const bar = addBox(0.30, 0.04, 10.8, 0xef4444, bx, 0.095, bz);
        bar.rotation.y = rotY + 0.62;
      }

      // Wing-hugging Open-Back Red ERA Polygon (exact shared geometry from ngoStandMarkings)
      const worldPts = mk.era;
      const eShape = new THREE.Shape();
      eShape.moveTo(worldPts[0][0], -worldPts[0][1]);
      for (let i = 1; i < worldPts.length; i++) eShape.lineTo(worldPts[i][0], -worldPts[i][1]);
      eShape.closePath();
      const eFill = new THREE.Mesh(new THREE.ShapeGeometry(eShape), eraTintMat);
      eFill.rotation.x = -Math.PI / 2;
      eFill.position.y = 0.092;
      eFill.renderOrder = 4;
      this.staticGroup.add(eFill);

      for (let i = 0; i < worldPts.length - 1; i++) {
        pushSeg(redLineQuads, worldPts[i][0], worldPts[i][1], worldPts[i + 1][0], worldPts[i + 1][1], 0.48, 0.11, 0.2);
      }

      // Forward / side ESA staging bays (shared pure formula in spotLayout.js)
      const esaBoxes = computeSpotEsaBoxes(sp);
      esaBoxes.forEach(eb => pushDashedBox(eb.minX, eb.minZ, eb.maxX, eb.maxZ));
    });

    // 8B. ALL 99 AIP STANDS FROM NGO_STANDS (10x10 Stand Number Atlas + Shared ngoStandMarkings() — T09 A8 + T10 R6)
    const standBadgeQuads = [];
    const atlasTex = makeStandNumberAtlasTexture(NGO_STANDS);
    const atlasCols = 10, atlasRows = 10;

    NGO_STANDS.forEach((st, idx) => {
      const rotY = ngoStandYaw(st);
      const toW = (lx, lz) => spotLocalToWorld({ cx: st.x, cz: st.z, yaw: rotY }, lx, lz);

      // Stand number plate in 10x10 texture atlas (1 single draw call for all 99 stands!)
      const col = idx % atlasCols, row = Math.floor(idx / atlasCols);
      const u0 = col / atlasCols, u1 = (col + 1) / atlasCols;
      const v1 = 1 - row / atlasRows, v0 = 1 - (row + 1) / atlasRows;
      const badgeLocalZ = interactiveNos.has(st.no) ? (st.no === '14' ? 14.5 : 30.0) : Math.min(NGO_FRAME.noseAheadOfCheckpoint + 5.5, 11.5);
      const [bx, bz] = toW(0, badgeLocalZ);
      standBadgeQuads.push({ cx: bx, cz: bz, w: 7.2, d: 4.4, rotY, y: 0.114, u0, v0, u1, v1 });

      if (interactiveNos.has(st.no)) return; // Interactive stands already drew full ERA/lead-in above

      const mk = ngoStandMarkings(st);
      if (mk.mars) {
        // MARS secondary stand: blue stop bar + lead-in only, no red ERA (T09 A8)
        pushSeg(blueLineQuads, mk.stopBar[0][0], mk.stopBar[0][1], mk.stopBar[1][0], mk.stopBar[1][1], 0.55, 0.105, 0);
        pushSeg(blueLineQuads, mk.lead[0][0], mk.lead[0][1], mk.lead[1][0], mk.lead[1][1], 0.36, 0.098, 0);
        return;
      }

      // Primary stand: black-bordered yellow lead-in + stop bar + wing-hugging red ERA from ngoStandMarkings()
      pushCenterline(mk.lead[0][0], mk.lead[0][1], mk.lead[1][0], mk.lead[1][1], 0.22, 0.088, 0.15);
      pushSeg(yellowLineQuads, mk.stopBar[0][0], mk.stopBar[0][1], mk.stopBar[1][0], mk.stopBar[1][1], 0.48, 0.092, 0);
      for (let i = 0; i < mk.era.length - 1; i++) {
        pushSeg(redLineQuads, mk.era[i][0], mk.era[i][1], mk.era[i + 1][0], mk.era[i + 1][1], 0.40, 0.106, 0.15);
      }
    });

    // Commit all batched ground layers (total: 8 draw calls for ALL taxiways, roads, black borders, 99 ERAs, 99 lead-ins, 99 stand numbers!)
    const twyPavMat = new THREE.MeshStandardMaterial({ color: 0x3b4453, roughness: 0.78 });
    const roadPavMat = new THREE.MeshStandardMaterial({ color: 0x475364, roughness: 0.76 });
    const blkLineMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const yelLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const bluLineMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 });
    const badgeAtlasMat = new THREE.MeshStandardMaterial({ map: atlasTex, transparent: true, alphaTest: 0.2, roughness: 0.68, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 });

    [
      buildMergedQuadsMesh(twyPavQuads, twyPavMat, 2, true),
      buildMergedQuadsMesh(roadPavQuads, roadPavMat, 3, true),
      buildMergedQuadsMesh(blackLineQuads, blkLineMat, 3, false),
      buildMergedQuadsMesh(yellowLineQuads, yelLineMat, 4, false),
      buildMergedQuadsMesh(whiteLineQuads, eraWhtMat, 5, false),
      buildMergedQuadsMesh(blueLineQuads, bluLineMat, 5, false),
      buildMergedQuadsMesh(redLineQuads, eraRedMat, 5, false),
      buildMergedQuadsMesh(standBadgeQuads, badgeAtlasMat, 6, false)
    ].forEach(m => { if (m) this.staticGroup.add(m); });

    // 9. ALL 27 BUILDINGS DERIVED 100% FROM NGO_BUILDINGS IN ngoLayout.js (T09 A7)
    this.glassMat = new THREE.MeshPhysicalMaterial({ map: this.texGlass, roughness: 0.06, metalness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.35, emissive: new THREE.Color(0x000000) });
    this.roofMat = new THREE.MeshStandardMaterial({ map: makeRoofTexture(), color: 0xffffff, roughness: 0.42, metalness: 0.55, envMapIntensity: 1.0 });
    const glassBox = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), sizedMaterial(this.glassMat, w, h, d));
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
      this.glassMeshes = this.glassMeshes || []; this.glassMeshes.push(m);
      this.staticGroup.add(m); return m;
    };
    const roofBox = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.roofMat.clone());
      m.material.map = this.roofMat.map.clone(); m.material.map.needsUpdate = true;
      m.material.map.repeat.set(Math.max(1, w / 24), Math.max(1, d / 24));
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
      this.staticGroup.add(m); return m;
    };

    const cargoHandledRx = /^(Int'l Cargo Terminal [123]|Domestic Airline Cargo Shed|Domestic Forwarder Shed|Cargo office)/;
    NGO_BUILDINGS.forEach(b => {
      if (cargoHandledRx.test(b.id)) return; // Rendered in detail by _buildNgoCargoDistrict() using NGO_CARGO_DISTRICT
      const w = b.x2 - b.x1, d = b.z2 - b.z1;
      const cx = (b.x1 + b.x2) * 0.5, cz = (b.z1 + b.z2) * 0.5;

      if (/^T1 main building/.test(b.id) || /^T1 (north|south) wing/.test(b.id)) {
        const H = 22.0;
        addBox(w, 4.5, d, 0xdbe3ee, cx, 2.25, cz);
        glassBox(Math.max(4, w - 4), H - 7.0, Math.max(4, d - 4), cx, 4.5 + (H - 7.0) * 0.5, cz);
        roofBox(w + 3, 2.5, d + 3, cx, H - 1.25, cz);
      } else if (/^T1 Centre Pier/.test(b.id)) {
        // Centre Pier (18 m tall) acts as a 5 m clearance bridge over R1 (z ∈ [43.5, 56.5]) + Rooftop Wooden Sky Deck!
        const fingerD = 43.2 - b.z1;
        const fingerCz = (b.z1 + 43.2) * 0.5;
        addBox(w, 4.0, fingerD, 0xdbe3ee, cx, 2.0, fingerCz);
        glassBox(w - 1.5, 11.6, fingerD - 1.5, cx, 9.8, fingerCz);
        roofBox(w + 1.2, 2.4, fingerD + 1.0, cx, 16.8, fingerCz);
        // Elevated bridge spanning R1 (z 43.2 .. 58.0, underside at y = 5.0 m > 3.8 m height limit!)
        const brD = b.z2 - 43.2;
        const brCz = (43.2 + b.z2) * 0.5;
        glassBox(w - 1.5, 10.6, brD, cx, 10.3, brCz);
        roofBox(w + 1.2, 2.4, brD + 0.5, cx, 16.8, brCz);
        addBox(w + 0.4, 0.85, 1.0, 0xfacc15, cx, 4.55, 43.5);
        addBox(w + 0.4, 0.85, 1.0, 0xfacc15, cx, 4.55, 56.5);
        addDecal(texH38, 12, 3.4, cx, 0.11, 50);
        // Rooftop Wooden Sky Deck (スカイデッキ) out to pier tip
        const deckD = d - 14;
        addBox(16, 0.6, deckD, 0xa8764c, cx, 18.3, cz, { roughness: 0.78 });
        addBox(0.35, 1.2, deckD, 0xe2e8f0, cx - 8, 19.2, cz, { metalness: 0.6 });
        addBox(0.35, 1.2, deckD, 0xe2e8f0, cx + 8, 19.2, cz, { metalness: 0.6 });
      } else if (/^ATC Tower/.test(b.id)) {
        // 86.75 m Centrair ATC Tower from NGO_BUILDINGS coords
        addBox(w, 10, d, 0xd2dae4, cx, 5.0, cz);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 7.2, 68, 16), new THREE.MeshStandardMaterial({ color: 0xeef2f7, roughness: 0.38 }));
        shaft.position.set(cx, 44.0, cz); shaft.castShadow = true;
        this.staticGroup.add(shaft);
        const cab = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 6.2, 7.2, 12), new THREE.MeshPhysicalMaterial({ color: 0x1e4e79, roughness: 0.12, metalness: 0.78, clearcoat: 1.0, side: THREE.FrontSide }));
        cab.position.set(cx, 81.6, cz);
        this.staticGroup.add(cab);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.8, 2.0, 12), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }));
        cap.position.set(cx, 86.2, cz);
        this.staticGroup.add(cap);
      } else if (/^Jet fuel farm/.test(b.id)) {
        // 5 Cylindrical White Storage Tanks in SE Corner (T09 A7)
        addBox(w, 1.6, d, 0x94a3b8, cx, 0.8, cz);
        const tankMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.35 });
        const tankGeo = new THREE.CylinderGeometry(16.5, 16.5, 19.5, 20);
        const offsets = [[-36, -34], [0, -34], [36, -34], [-22, 26], [22, 26]];
        offsets.forEach(([ox, oz]) => {
          const tank = new THREE.Mesh(tankGeo, tankMat);
          tank.position.set(cx + ox, 9.75, cz + oz);
          tank.castShadow = true;
          this.staticGroup.add(tank);
        });
      } else if (/^Airport Fire Station/.test(b.id)) {
        addBox(w, 10.5, d, 0xf8fafc, cx, 5.25, cz);
        addBox(w + 2, 1.8, d + 2, 0xdc2626, cx, 11.4, cz);
      } else if (/^Flight of Dreams/.test(b.id)) {
        addBox(w, 19.0, d, 0xf1f5f9, cx, 9.5, cz);
        addBox(w + 3, 2.4, d + 3, 0x0f172a, cx, 20.2, cz);
      } else if (/^T2 concourse|^T2 \(/.test(b.id)) {
        const h = /concourse/.test(b.id) ? 9.5 : 13.0;
        addBox(w, h, d, 0xe2e8f0, cx, h * 0.5, cz);
        addBox(w + 2, 1.8, d + 2, 0x0284c7, cx, h + 0.9, cz);
      } else if (/^JCG|^Business-jet|^JCAB|^MRO hangar/.test(b.id)) {
        const col = /JCG/.test(b.id) ? 0x0f766e : (/MRO/.test(b.id) ? 0x334155 : 0x475569);
        addBox(w, 14.0, d, 0xe2e8f0, cx, 7.0, cz);
        addBox(w + 2, 2.0, d + 2, col, cx, 15.0, cz);
      } else if (/Vehicle driving training/.test(b.id)) {
        addBox(w, 0.12, d, 0x475569, cx, 0.06, cz, { roughness: 0.85 });
      } else {
        // Catering, Bus Lounge, Hydrogen, Energy Centre, Aircraft Supplies
        addBox(w, 11.0, d, 0xdbe4ef, cx, 5.5, cz);
        addBox(w + 1.5, 1.4, d + 1.5, 0x64748b, cx, 11.7, cz);
      }
    });

    // Fixed Passenger Bridges & Rotundas for Interactive Spots (Spot 7, Spot 6 on T1 North Wing; Spot 14 on Centre Pier South Face)
    const addPortPierT1 = (rotX, rotZ) => {
      const len = 58 - rotZ;
      glassBox(3.8, 3.2, len, rotX, 5.8, rotZ + len * 0.5);
      addBox(4.2, 0.45, len, 0xeef2f8, rotX, 7.6, rotZ + len * 0.5);
      addBox(4.4, 0.65, 0.9, 0xfacc15, rotX, 4.1, 43.5);
      addBox(4.4, 0.65, 0.9, 0xfacc15, rotX, 4.1, 56.5);
      addDecal(texH38, 10, 2.8, rotX, 0.11, 50);
      const rot1 = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 7.6, 16), new THREE.MeshStandardMaterial({ color: 0xd8e0ea, roughness: 0.35, metalness: 0.25 }));
      rot1.position.set(rotX, 3.8, rotZ); rot1.castShadow = true;
      this.staticGroup.add(rot1);
    };
    const st7D = ngoStand('7') || { x: -10, z: 10 };
    const st6D = ngoStand('6') || { x: 54.9, z: 4.2 };
    const st14D = ngoStand('14') || { x: -286.2, z: -310.2 };
    addPortPierT1(st7D.x + 31, st7D.z + 11.5);
    addPortPierT1(st6D.x + 24, st6D.z + 11.5);
    // Spot 14 Fixed Bridge extending West (-X) from Centre Pier South Face (x = -247.4) over R2S (x = -255.4) to Port (-Z) of Spot 14
    {
      const pierFaceX = -247.4;
      const rotX = st14D.x + 22.0;
      const rotZ = st14D.z - 12.0; // Port side (-Z) for heading '+x'
      const len = pierFaceX - rotX;
      glassBox(len, 3.2, 3.8, rotX + len * 0.5, 5.8, rotZ);
      addBox(len, 0.45, 4.2, 0xeef2f8, rotX + len * 0.5, 7.6, rotZ);
      addBox(0.9, 0.65, 4.4, 0xfacc15, -251.4, 4.1, rotZ);
      addBox(0.9, 0.65, 4.4, 0xfacc15, -259.4, 4.1, rotZ);
      const rot14 = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 7.6, 16), new THREE.MeshStandardMaterial({ color: 0xd8e0ea, roughness: 0.35, metalness: 0.25 }));
      rot14.position.set(rotX, 3.8, rotZ); rot14.castShadow = true;
      this.staticGroup.add(rot14);
    }

    // North Cargo District detailed sheds/canopies/dollies from NGO_CARGO_DISTRICT (coords from NGO_BUILDINGS)
    this._buildNgoCargoDistrict(addBox, addDecal);

    // T2 Jet Blast Caution Boxes (#71 & #77 Yellow Boxes — 教材2 J03-5 §06–07, T09 D2)
    const st71 = ngoStand('71') || { x: -990, z: 9.2 };
    const st77 = ngoStand('77') || { x: -1212.4, z: 134.3 };
    [[st71.x, st71.z - 42, 36, 20], [st77.x, st77.z + 36, 36, 20]].forEach(([bx, bz, bw, bd]) => {
      addBox(bw, 0.05, 0.85, 0xfacc15, bx, 0.10, bz - bd * 0.5);
      addBox(bw, 0.05, 0.85, 0xfacc15, bx, 0.10, bz + bd * 0.5);
      addBox(0.85, 0.05, bd, 0xfacc15, bx - bw * 0.5, 0.10, bz);
      addBox(0.85, 0.05, bd, 0xfacc15, bx + bw * 0.5, 0.10, bz);
      addBox(bw - 1.5, 0.03, bd - 1.5, 0xfacc15, bx, 0.075, bz, { transparent: true, opacity: 0.18 });
      addDecal(texBlast, Math.min(22, bw - 4), 5.8, bx, 0.11, bz);
    });

    // Landside Access Plaza, Meitetsu Station, Car Parks & Aichi Sky Expo (east of T1/T2)
    addBox(120, 15, 76, 0xe2e8f0, -160, 7.5, 255, { roughness: 0.4 });
    addBox(124, 2.0, 80, 0x0284c7, -160, 16.0, 255);
    addBox(190, 18, 125, 0xcbd5e1, -280, 9.0, 395);
    addBox(190, 18, 125, 0xcbd5e1, -30, 9.0, 395);
    addBox(420, 16, 185, 0xdbe4ef, -850, 8.0, 480);
    addBox(428, 2.2, 192, 0x334155, -850, 17.1, 480);

    // T12 Section 3: Merge static airport meshes by material (keeps ILS lamps & night-lit glass separate)
    const skipStatic = new Set([...(this.ilsLamps || []), ...(this.glassMeshes || []), this.skyMesh]);
    mergeStaticGroupByMaterial(this.staticGroup, { castShadow: false, receiveShadow: true, skipSet: skipStatic });
  }

  initDynamicActors() {
    // 1. Primary Interactive Neighbor Stands from AIP NGO_STANDS (T10 R8/R9: nose = checkpoint + 6 m via ngoParkedAircraftCenter)
    const st6 = ngoStand('6') || { x: 54.9, z: 4.2, heading: '+z' };
    const st7 = ngoStand('7') || { x: -10, z: 10, heading: '+z' };
    const st14 = ngoStand('14') || { x: -286.2, z: -310.2, heading: '+x' };

    const [s6x, s6z] = ngoParkedAircraftCenter(st6, AIRCRAFT_3D_SPECS.B738.lengthM);
    this.spot6Ac = createFleetAircraft3D('B738', 'JAL');
    this.spot6Ac.position.set(s6x, 0, s6z);
    this.spot6Ac.rotation.y = ngoStandYaw(st6);
    this.dynamicGroup.add(this.spot6Ac);

    const [s14x, s14z] = ngoParkedAircraftCenter(st14, AIRCRAFT_3D_SPECS.B788.lengthM);
    this.spot14Ac = createFleetAircraft3D('B788', 'ANA');
    this.spot14Ac.position.set(s14x, 0, s14z);
    this.spot14Ac.rotation.y = ngoStandYaw(st14);
    this.dynamicGroup.add(this.spot14Ac);

    this.spot6Pbb = this.createPbbMesh(st6.x + 24, s6x + 2.1, s6z + 11.5, 3.6);
    this.dynamicGroup.add(this.spot6Pbb);

    // T12 P: Spot 14 PBB computed directly from B788 attachPoints.doorL1 (same formula as Spot 7!)
    const spec14 = AIRCRAFT_3D_SPECS.B788;
    const ap14 = spec14.attachPoints;
    const doorL1X = s14x + ap14.doorL1.z;
    const doorL1Z = s14z - (spec14.fuseRadius + 0.25); // heading '+x' -> port (+X local) = -Z world
    const doorL1Y = ap14.doorL1.y;
    const pbb14 = new THREE.Group();
    const p14Start = new THREE.Vector3(st14.x + 22.0, doorL1Y, st14.z - 12.0);
    const p14End = new THREE.Vector3(doorL1X, doorL1Y, doorL1Z);
    const p14Len = p14Start.distanceTo(p14End);
    const p14Tun = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.1, p14Len), new THREE.MeshStandardMaterial({ color: 0xeef2f7, roughness: 0.42 }));
    p14Tun.position.copy(p14Start).lerp(p14End, 0.5);
    p14Tun.lookAt(p14End);
    p14Tun.castShadow = true;
    const p14Cab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.2, 1.4), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 }));
    p14Cab.position.copy(p14End);
    p14Cab.lookAt(p14Start);
    pbb14.add(p14Tun, p14Cab);
    this.spot14Pbb1 = pbb14;
    this.spot14Pbb2 = new THREE.Group();
    this.dynamicGroup.add(this.spot14Pbb1, this.spot14Pbb2);

    // Spot 14 Starboard (+Z world for heading +x) High-Lift Loaders (aligned with shifted B788 doors, merged for G3!)
    const b14a = createGseMesh('lowloader', { wide: true, uldType: 'AKE', deckY: 2.4 });
    b14a.position.set(s14x + 8.0, 0, s14z + 9.0); b14a.rotation.y = 0;
    const b14b = createGseMesh('lowloader', { wide: true, uldType: 'PMC', deckY: 2.4 });
    b14b.position.set(s14x - 14.0, 0, s14z + 9.0); b14b.rotation.y = 0;
    [b14a, b14b].forEach(m => {
      m.traverse(o => { if (o.isMesh) { o.castShadow = false; if (Array.isArray(o.material) && o.material.length) o.material = o.material[0]; } });
      mergeStaticGroupByMaterial(m, { castShadow: false, receiveShadow: true });
    });
    this.dynamicGroup.add(b14a, b14b);
    this.spot14Gse = [b14a, b14b];

    // 1B. Scale-Authentic Parked Fleet Positioned Directly on AIP Stands via shared NGO_DEMO_PARKED (T09 R3 + T10 R8)
    this.parkedFleetGroup = new THREE.Group();
    if (!this.compact) {
      NGO_DEMO_PARKED.forEach(cfg => {
        const st = ngoStand(cfg.no);
        if (!st) return;
        const p = AIRCRAFT_PROFILES[cfg.prof] || AIRCRAFT_PROFILES.A320;
        const acSpec = AIRCRAFT_3D_SPECS[cfg.prof] || AIRCRAFT_3D_SPECS.A320;
        const ac = createFleetAircraft3D(cfg.prof, cfg.liveryId, p.visual3d);
        const [px, pz] = ngoParkedAircraftCenter(st, acSpec.lengthM);
        ac.position.set(px, 0, pz);
        ac.rotation.y = ngoStandYaw(st);
        // T12 Section 3 & G3: Distant parked aircraft disable shadow casting & merge static procedural geometry
        const near7 = Math.hypot(px - (-10), pz - 10) < 300;
        ac.traverse(o => { if (o.isMesh) o.castShadow = near7; });
        if (!near7) mergeStaticGroupByMaterial(ac, { castShadow: false, receiveShadow: true });
        this.parkedFleetGroup.add(ac);
      });
    }
    this.dynamicGroup.add(this.parkedFleetGroup);

    // 2. Spot 7 Interactive PBB (Rotunda at st7.x + 31 = 21) + Full Textbook GSE Fleet!
    this.spot7Pbb = this.createPbbMesh(st7.x + 31, st7.x + 12.1, st7.z + 11.5, 3.6);
    this.spot7Pbb.userData.interact = { type: 'pbb', label: 'PBB Dock / Retract' };
    this.dynamicGroup.add(this.spot7Pbb);

    this.spot7Loader = createGseMesh('lowloader', { uldType: 'AKH', deckY: 2.05 });
    this.spot7Loader.position.set(-6.4, 0, 18.5);
    this.spot7Loader.rotation.y = Math.PI / 2;
    this.spot7Loader.userData.interact = { type: 'loader', label: 'High-Lift Loader & ULD' };
    this.dynamicGroup.add(this.spot7Loader);

    this.spot7DollyTrain = buildTurnaroundGseMesh('dolly_train', 1.0);
    this.spot7DollyTrain.position.set(-13.2, 0, 18.0);
    this.dynamicGroup.add(this.spot7DollyTrain);

    this.spot7Belt = buildTurnaroundGseMesh('belt', 2.15);
    this.spot7Belt.position.set(-5.8, 0, -6.2);
    this.spot7Belt.rotation.y = Math.PI / 2;
    this.dynamicGroup.add(this.spot7Belt);

    this.spot7BeltTractor = buildTurnaroundGseMesh('dolly_train', 1.0);
    this.spot7BeltTractor.position.set(-12.2, 0, -6.8);
    this.dynamicGroup.add(this.spot7BeltTractor);

    this.spot7Gpu = buildTurnaroundGseMesh('gpu', 1.55);
    this.spot7Gpu.position.set(-5.4, 0, 26.2);
    this.spot7Gpu.rotation.y = Math.PI * 0.35;
    this.dynamicGroup.add(this.spot7Gpu);

    this.spot7Catering = buildTurnaroundGseMesh('catering', 3.35);
    this.spot7Catering.position.set(-5.8, 0, 23.2);
    this.spot7Catering.rotation.y = Math.PI / 2;
    this.dynamicGroup.add(this.spot7Catering);

    this.spot7Hydrant = buildTurnaroundGseMesh('fuel', 2.65);
    this.spot7Hydrant.position.set(-10.5, 0, 8.8);
    this.spot7Hydrant.rotation.y = 0;
    this.dynamicGroup.add(this.spot7Hydrant);

    this.spot7Lav = buildTurnaroundGseMesh('lav', 2.15);
    this.spot7Lav.position.set(-5.4, 0, -10.2);
    this.spot7Lav.rotation.y = Math.PI / 2;
    this.dynamicGroup.add(this.spot7Lav);

    this.spot7Water = buildTurnaroundGseMesh('water', 2.15);
    this.spot7Water.position.set(5.6, 0, -7.8);
    this.spot7Water.rotation.y = -Math.PI / 2;
    this.dynamicGroup.add(this.spot7Water);

    this.spot7Tug = buildTurnaroundGseMesh('tug', 0.6);
    this.spot7Tug.position.set(14.5, 0, 35.5);
    this.spot7Tug.rotation.y = -Math.PI / 2;
    this.dynamicGroup.add(this.spot7Tug);

    this.deiceTruck = createGseMesh('deice');
    this.deiceTruck.position.set(-41, 0, 34);
    this.dynamicGroup.add(this.deiceTruck);

    // Chocks & Safety Cones
    this.chocksGroup = new THREE.Group();
    const chMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    [[0, 24.0], [-3.4, 8.8], [3.4, 8.8]].forEach(([x, z]) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.42, 0.5), chMat);
      c.position.set(x, 0.21, z);
      this.chocksGroup.add(c);
    });
    this.chocksGroup.userData.interact = { type: 'chocks', label: 'Wheel Chocks' };
    this.dynamicGroup.add(this.chocksGroup);

    this.conesGroup = new THREE.Group();
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x431407, roughness: 0.4 });
    [[0, 31], [-20, 6], [20, 6], [-6.5, 16], [6.5, 16]].forEach(([x, z]) => {
      const cn = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.15, 10), coneMat);
      cn.position.set(x, 0.58, z);
      this.conesGroup.add(cn);
    });
    this.dynamicGroup.add(this.conesGroup);

    // 3 Interactive Glowing 3D FOD Objects
    this.fodMeshes = {};
    [
      { id: 'F1', x: -5.5, z: 24.5 },
      { id: 'F2', x: -13.0, z: 12.0 },
      { id: 'F3', x: 7.5, z: -2.0 }
    ].forEach(fd => {
      const grp = new THREE.Group();
      grp.position.set(fd.x, 0.35, fd.z);
      const box = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.35, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }));
      ring.position.y = -0.25;
      grp.add(box, ring);
      grp.userData.interact = { type: 'fod', id: fd.id };
      this.dynamicGroup.add(grp);
      this.fodMeshes[fd.id] = grp;
    });

    this.tipRing = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 5.2, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    this.tipRing.position.set(0, 0.16, -10.5);
    this.tipRing.visible = false;
    this.dynamicGroup.add(this.tipRing);

    // 86.75m Chubu ATC Tower Rotating Surface-Movement Radar Bar
    this.radarBar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.1, 0.9), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }));
    this.radarBar.position.set(330, 88.2, 175);
    this.dynamicGroup.add(this.radarBar);

    // 3. T11 PURE-LOGIC NGO TRAFFIC ENGINE (InstancedMesh vehicles by type + centerline aircraft pool + Skyway bridge!)
    this.trafficGroup = new THREE.Group();
    this.dynamicGroup.add(this.trafficGroup);
    this.ngoTraffic = createNgoTraffic({ seed: 1, level: this.compact ? 'normal' : 'peak' });
    this._trafficDummy = new THREE.Object3D();
    this._trafficVehInst = {};
    this._trafficAcPool = [];
    this._lastTrafficT = 0;

    if (!this.compact) {
      const addT = (key, mesh) => {
        this.trafficGroup.add(mesh);
        this.trafficActors[key] = mesh;
        return mesh;
      };
      // Offshore Ise Bay visual pattern jet + Centrair Skyway Bridge Meitetsu μ-SKY & buses (G3: merged single-draw-call meshes!)
      const bayJet = createFleetAircraft3D('B738', 'ANA');
      bayJet.traverse(o => { if (o.isMesh) o.castShadow = false; });
      addT('bayJet', bayJet);
      const muTrain = createGseMesh('musky_train');
      mergeStaticGroupByMaterial(muTrain, { castShadow: false, receiveShadow: true });
      addT('muSkyTrain', muTrain);
      const sbInPack = buildGseInstancedGeometry('ramp_bus', { accent: 0x0f766e });
      const sbOutPack = buildGseInstancedGeometry('ramp_bus', { accent: 0x1d4ed8 });
      addT('skywayBusIn', new THREE.Mesh(sbInPack.geometry, sbInPack.material));
      addT('skywayBusOut', new THREE.Mesh(sbOutPack.geometry, sbOutPack.material));

      // T12 G1: Real GSE models merged with vertexColors into 1 InstancedMesh per sim vehicle type!
      this._trafficTugTrails = new Map();
      Object.entries(TRAFFIC_GSE_KIND).forEach(([vType, gseKind]) => {
        const extra = gseKind === 'uld_dolly' ? { type: 'AKE', loaded: true } : {};
        const { geometry, material } = buildGseInstancedGeometry(gseKind, extra);
        const cap = vType === 'dolly' ? 96 : 32;
        const inst = new THREE.InstancedMesh(geometry, material, cap);
        inst.count = 0;
        inst.frustumCulled = false;
        inst.castShadow = false;
        inst.receiveShadow = true;
        this.trafficGroup.add(inst);
        this._trafficVehInst[vType] = inst;
      });

      // Moving aircraft pool driven by ngoTraffic (TWY A/B centerlines + RWY 36 landings/takeoffs)
      const acPoolSpec = [
        ['B788', 'JAL'], ['B763', 'ANA'], ['A320', 'ANA'], ['B738', 'JAL'],
        ['A321', 'ANA'], ['A320', 'JAL'], ['B738', 'ANA'], ['A320', 'ANA'],
        ['B738', 'JAL'], ['A321', 'ANA'], ['A320', 'JAL']
      ];
      acPoolSpec.forEach(([prof, liv]) => {
        const m = createFleetAircraft3D(prof, liv);
        m.traverse(o => { if (o.isMesh) o.castShadow = false; });
        m.visible = false;
        this.trafficGroup.add(m);
        this._trafficAcPool.push(m);
      });
    }

    // 4. Player Drivable Open-Cab TT + All Dolly Type Pools (AKE / AKH / PMC / Bulk) + Interactive World Dolly Staging!
    this.playerVeh = createOpenCabTowingTractor3D();
    this.dynamicGroup.add(this.playerVeh);
    this.towedCartPools = {};
    ['ake', 'akh', 'pmc', 'bulk'].forEach(dt => {
      this.towedCartPools[dt] = [];
      for (let ci = 0; ci < 6; ci++) {
        const cart = createDollyUnit3D(dt, ci);
        cart.visible = false;
        this.dynamicGroup.add(cart);
        this.towedCartPools[dt].push(cart);
      }
    });
    this.towedCarts = this.towedCartPools.ake;

    // T12 G2 + Section 3: Real uld_dolly InstancedMesh for near pools (AKE & PMC with ULD = 2 draw calls), 1 simple proxy > 400 m!
    this.worldDollyMeshes = {};
    const dollyStageGrp = new THREE.Group();
    this.dynamicGroup.add(dollyStageGrp);
    this.worldDollyGroup = dollyStageGrp;
    const MAX_POOL_INST = 200;
    const akePack = buildGseInstancedGeometry('uld_dolly', { type: 'AKE', loaded: true });
    const pmcPack = buildGseInstancedGeometry('uld_dolly', { type: 'PMC', loaded: true });
    const dFarGeo = new THREE.BoxGeometry(1, 0.72, 1);
    this._poolAkeInst = new THREE.InstancedMesh(akePack.geometry, akePack.material, MAX_POOL_INST);
    this._poolPmcInst = new THREE.InstancedMesh(pmcPack.geometry, pmcPack.material, MAX_POOL_INST);
    // Single InstancedMesh proxy for distant dolly pools (> 400 m from camera — T12 Section 3 & G2!)
    this._poolFarInst = new THREE.InstancedMesh(dFarGeo, new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5, metalness: 0.3 }), MAX_POOL_INST);
    // T18: dolly rỗng của bài SC6 (tối đa 12 chiếc, không chở ULD)
    const emptyPack = buildGseInstancedGeometry('uld_dolly', { type: 'AKE' });
    this._poolEmptyInst = new THREE.InstancedMesh(emptyPack.geometry, emptyPack.material, 12);
    [this._poolAkeInst, this._poolPmcInst, this._poolFarInst, this._poolEmptyInst].forEach(im => {
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = true;
      dollyStageGrp.add(im);
    });
    this._poolDummy = new THREE.Object3D();
    this._poolHitchRing = new THREE.Mesh(
      new THREE.RingGeometry(1.6, 2.2, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this._poolHitchRing.visible = false;
    dollyStageGrp.add(this._poolHitchRing);

    // T12 M: Real articulated cargo semi-truck model from gseLibrary3D (<= 3.8 m height, replaces crude box!)
    const semi = buildGse('semi');
    semi.visible = false;
    this.longSemiTrailer = semi;
    this.dynamicGroup.add(semi);

    // BAY 01 Semi-Trailer Reverse Practice Dock at (218, 26) — matches airport3dModule.js!
    const bayGrp = new THREE.Group();
    bayGrp.position.set(218, 0.14, 26);
    const bayLen = 11.4, bayW = 5.0;
    const bayBorderMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5
    });
    this.backingBayBorderMat = bayBorderMat;
    const bayPad = new THREE.Mesh(
      new THREE.PlaneGeometry(bayLen, bayW),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })
    );
    bayPad.rotation.x = -Math.PI / 2;
    bayGrp.add(bayPad);
    const baySign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 2.6),
      new THREE.MeshBasicMaterial({ map: makeRoadMarkingTexture('BAY 01 · DOCK', '#1E293B', '#FACC15', '#FACC15'), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 })
    );
    baySign.rotation.x = -Math.PI / 2;
    baySign.position.set(0.4, 0.03, 0);
    bayGrp.add(baySign);
    const addBayLine = (w, d, x, z) => {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(w, d), bayBorderMat);
      l.rotation.x = -Math.PI / 2;
      l.position.set(x, 0.04, z);
      bayGrp.add(l);
    };
    addBayLine(bayLen, 0.34, 0, -bayW * 0.5);
    addBayLine(bayLen, 0.34, 0, bayW * 0.5);
    addBayLine(0.38, bayW + 0.34, bayLen * 0.5, 0);
    const dockWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 1.25, bayW + 0.8),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 })
    );
    dockWall.position.set(bayLen * 0.5 + 0.45, 0.62, 0);
    dockWall.castShadow = true;
    bayGrp.add(dockWall);
    const bayConeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });
    const bayConeRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    [
      [-5.6, -2.65], [-2.8, -2.65], [0, -2.65], [2.8, -2.65], [5.4, -2.65],
      [-5.6, 2.65], [-2.8, 2.65], [0, 2.65], [2.8, 2.65], [5.4, 2.65]
    ].forEach(([cx, cz]) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.95, 10), bayConeMat);
      cone.position.set(cx, 0.48, cz);
      cone.castShadow = true;
      bayGrp.add(cone);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.16, 10), bayConeRingMat);
      band.position.set(cx, 0.58, cz);
      bayGrp.add(band);
    });
    bayGrp.visible = false;
    this.backingBayGroup = bayGrp;
    this.dynamicGroup.add(bayGrp);

    // 5. Full Articulated 3D Ground Crew Team + 3 Safety Spotters!
    this.crewMarshaller = createArticulatedCrew3D('marshaller');
    this.crewMarshaller.position.set(0, 0, 33.0);
    this.crewMarshaller.rotation.y = Math.PI;
    this.dynamicGroup.add(this.crewMarshaller);

    this.crewWingL = createArticulatedCrew3D('watchman');
    this.crewWingL.position.set(22.2, 0, 8.5);
    this.crewWingL.rotation.y = Math.PI;
    this.dynamicGroup.add(this.crewWingL);

    this.crewWingR = createArticulatedCrew3D('watchman');
    this.crewWingR.position.set(-22.2, 0, 8.5);
    this.crewWingR.rotation.y = Math.PI;
    this.dynamicGroup.add(this.crewWingR);

    this.crewHeadset = createArticulatedCrew3D('headset');
    this.crewHeadset.position.set(-4.6, 0, 24.5);
    this.crewHeadset.rotation.y = Math.PI * 0.75;
    this.dynamicGroup.add(this.crewHeadset);

    this.crewLoadmaster = createArticulatedCrew3D('loadmaster');
    this.crewLoadmaster.position.set(-12.5, 0, 14.0);
    this.crewLoadmaster.rotation.y = Math.PI * 0.45;
    this.dynamicGroup.add(this.crewLoadmaster);

    this.crewFueler = createArticulatedCrew3D('fueler');
    this.crewFueler.position.set(-13.5, 0, 9.5);
    this.crewFueler.rotation.y = Math.PI * 0.45;
    this.dynamicGroup.add(this.crewFueler);

    // T18: giám sát viên của bài lái — chỉ xuất hiện khi bài cần, đứng đúng chỗ do ngoDriveScenarios.js quy định
    this.driveSpotter = createArticulatedCrew3D('spotter');
    this.driveSpotter.visible = false;
    this.dynamicGroup.add(this.driveSpotter);
    this._buildDriveGuides();

    this.jetBlastCone = new THREE.Group();
    this.jetBlastCone.visible = false;
    this.dynamicGroup.add(this.jetBlastCone);

    this.impactRing = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 3.2, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.88, side: THREE.DoubleSide })
    );
    this.impactRing.position.y = 0.25;
    this.impactRing.visible = false;
    this.dynamicGroup.add(this.impactRing);

    // Volumetric Clouds across the 4.37km Island & Ise Bay
    this.cloudGroup = new THREE.Group();
    // Soft high cumulus (unlit, semi-transparent) — no dark grey blobs floating in POV shots
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
    A3D_CLOUDS.forEach((cl, ci) => {
      const cGrp = new THREE.Group();
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(cl.sx * 0.34, 10, 8), cloudMat);
      s1.scale.set(1.6, 0.38, 0.85);
      const s2 = s1.clone(); s2.position.set(-cl.sx * 0.25, 4.5, 8); s2.scale.set(1.1, 0.35, 0.7);
      const s3 = s1.clone(); s3.position.set(cl.sx * 0.24, 3.2, -6); s3.scale.set(1.0, 0.32, 0.65);
      cGrp.add(s1, s2, s3);
      cGrp.position.set(cl.x, cl.y + 650 + (ci % 2) * 60, cl.z);
      cGrp.scale.set(1.6, 0.7, 1.6);
      cGrp.userData = { base: cl };
      this.cloudGroup.add(cGrp);
    });
    this.dynamicGroup.add(this.cloudGroup);

    this.setActiveFleetAircraft('A320');
  }

  // Image-based lighting shared by every 3D scene (src/three3d/envLighting.js)
  _updateEnvironment(key) {
    if (this.envKey === key) return;
    this.envKey = key;
    applySkyEnvironment(this.renderer, this.scene, key);
  }

  _buildNgoCargoDistrict(addBox, addDecal) {
    const grp = new THREE.Group();
    grp.name = 'ngo_cargo_district';
    this.staticGroup.add(grp);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe4e9ef, roughness: 0.62, metalness: 0.18, emissive: 0x1d232b });
    const panelMat = new THREE.MeshStandardMaterial({ color: 0xcfd7e1, roughness: 0.55, metalness: 0.3 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8e9aab, roughness: 0.5, metalness: 0.45 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x3a4555, roughness: 0.7, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x5b87b5, roughness: 0.15, metalness: 0.6 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf3f5f8, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide });
    const box = (w, h, d, m, x, y, z, parent = grp) => {
      const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      me.position.set(x, y, z);
      me.castShadow = h > 1;
      me.receiveShadow = true;
      parent.add(me);
      return me;
    };
    const sign = (text1, text2, w, x, y, z, rotY) => {
      const c = document.createElement('canvas');
      c.width = 1024; c.height = 192;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#0b2e59'; ctx.fillRect(0, 0, 1024, 192);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 74px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
      ctx.fillText(text1, 512, 70);
      ctx.font = '700 40px "Be Vietnam Pro", "Helvetica Neue", Arial, sans-serif';
      ctx.fillText(text2, 512, 150);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.1875), new THREE.MeshBasicMaterial({ map: tex }));
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      grp.add(m);
    };

    NGO_CARGO_DISTRICT.forEach(b => {
      const w = b.x2 - b.x1, d = b.z2 - b.z1, cx = (b.x1 + b.x2) / 2, cz = (b.z1 + b.z2) / 2;
      if (b.kind === 'truckyard') {
        // Painted truck bays + parked 10t trucks
        addBox(w, 0.05, d, 0x5b6472, cx, 0.07, cz, { roughness: 0.85 });
        for (let x = b.x1 + 8; x < b.x2 - 4; x += 6.5) addBox(0.25, 0.04, 15, 0xf8fafc, x, 0.1, b.z1 + 10);
        for (let x = b.x1 + 8; x < b.x2 - 4; x += 6.5) addBox(0.25, 0.04, 15, 0xf8fafc, x, 0.1, b.z2 - 10);
        if (!this.compact) {
          for (let i = 0; i < 10; i++) {
            const tr = buildGse('cargo_truck');
            tr.position.set(b.x1 + 11.25 + i * 6.5 * 4, 0, i % 2 ? b.z2 - 10 : b.z1 + 10);
            tr.rotation.y = i % 2 ? 0 : Math.PI;
            if (tr.position.x < b.x2 - 6) grp.add(tr);
          }
        }
        sign('トラック待機場', 'TRUCK WAITING AREA', 26, cx, 6.5, b.z2 + 1, 0);
        return;
      }
      if (b.kind === 'gate') {
        box(w, b.h, 8, wallMat, cx, b.h / 2, cz);
        box(w + 2, 0.6, 12, roofMat, cx, b.h + 0.3, cz);
        const bar = box(14, 0.18, 0.18, new THREE.MeshStandardMaterial({ color: 0xef4444 }), cx - 20, 1.1, cz + 2);
        bar.castShadow = false;
        addBox(14, 0.05, 0.3, 0xf8fafc, cx - 20, 0.1, cz + 6);
        sign('北ゲート', 'NORTH GATE · CARGO AREA', 12, cx, b.h + 2.2, cz + 6.2, 0);
        return;
      }
      // Building body (2-storey steel shed with ribbed cladding)
      box(w, b.h, d, wallMat, cx, b.h / 2, cz);
      box(w + 0.6, 0.9, d + 0.6, roofMat, cx, b.h + 0.45, cz);
      for (let x = b.x1 + 6; x < b.x2 - 3; x += 6) {
        box(0.35, b.h - 1, 0.25, panelMat, x, (b.h - 1) / 2, b.z1 - 0.15); // airside ribs
      }
      if (b.kind === 'office') {
        for (let fl = 0; fl < 4; fl++) box(w - 2, 1.6, 0.2, glassMat, cx, 3 + fl * 4.4, b.z1 - 0.12);
        sign('貨物事務棟', 'CARGO OFFICE · LAWSON 1F', 30, cx, b.h + 3.2, b.z2 + 0.6, 0);
        return;
      }
      // Airside roll-up doors (ULD in/out) every ~12m + apron-side sign
      const nDoors = Math.max(1, Math.floor((w - 10) / 12));
      for (let i = 0; i < nDoors; i++) {
        const dx = b.x1 + 8 + i * ((w - 16) / Math.max(1, nDoors - 1 || 1));
        box(7.5, 6.0, 0.3, doorMat, nDoors === 1 ? cx : dx, 3.0, b.z1 - 0.2);
      }
      sign(b.ja, b.sign, Math.min(60, w * 0.55), cx, b.h - 2.6, b.z1 - 0.45, Math.PI);
      if (b.canopy) {
        // 20m landside canopy (庇) sheltering 10t trucks at the docks
        box(w - 4, 0.45, 20, canopyMat, cx, 7.2, b.z2 + 10);
        for (let x = b.x1 + 6; x <= b.x2 - 6; x += 18) box(0.5, 7.0, 0.5, panelMat, x, 3.5, b.z2 + 19.5);
        // dock doors + trucks backed in
        for (let x = b.x1 + 8; x < b.x2 - 6; x += 8) box(3.2, 3.6, 0.25, doorMat, x, 2.8, b.z2 + 0.15);
        if (!this.compact) {
          for (let x = b.x1 + 16, n = 0; x < b.x2 - 10 && n < 6; x += 32, n++) {
            const tr = buildGse('cargo_truck');
            tr.position.set(x, 0, b.z2 + 7.2);
            tr.rotation.y = 0; // cab faces landside (+Z), box at the dock door
            grp.add(tr);
          }
        }
        sign(b.ja, b.sign, Math.min(60, w * 0.55), cx, b.h - 2.6, b.z2 + 0.45, 0);
      }
      // Airside build-up / staging lane: ULD dollies (AKE & PMC), forklifts
      if (!this.compact && (b.kind === 'intl' || b.kind === 'dom')) {
        const n = Math.min(10, Math.floor(w / 14));
        for (let i = 0; i < n; i++) {
          const code = i % 3 === 0 ? 'PMC' : 'AKE';
          const dl = buildGse('uld_dolly', 0.5, { uldCode: code });
          dl.position.set(b.x1 + 8 + i * ((w - 16) / Math.max(1, n - 1)), 0, b.z1 - 9);
          grp.add(dl);
        }
        const fl = buildGse('forklift');
        fl.position.set(cx + 6, 0, b.z1 - 3.5);
        fl.rotation.y = Math.PI;
        grp.add(fl);
      }
      // Yellow airside/landside boundary line in front of each shed
      addBox(w, 0.04, 0.35, 0xfacc15, cx, 0.1, b.z1 - 16);
    });

    // 無ナンバー車両通行帯 — unregistered-vehicle lane to the Aichi Logistics District (forwarder sheds)
    addBox(9, 0.05, 150, 0x4a5568, 1250, 0.07, 230, { roughness: 0.85 });
    for (let z = 160; z < 305; z += 12) addBox(0.3, 0.04, 6, 0xf8fafc, 1250, 0.1, z);
    if (addDecal) {
      const tex = makeRoadMarkingTexture('無ナンバー車両通行帯', '#4a5568', '#ffffff');
      addDecal(tex, 8.5, 2.6, 1250, 0.12, 200, Math.PI / 2);
    }
    sign('至 愛知県企業庁総合物流地区', 'TO AICHI LOGISTICS DISTRICT (FORWARDERS)', 22, 1250, 7, 300, 0);
    // A freighter being worked at #103: main-deck loader at the aft port main-deck door + ULD dolly train
    if (!this.compact) {
      const mdl = buildGse('mdl', 5.3);
      mdl.position.set(673.6, 0, -6.5);
      mdl.rotation.y = -Math.PI / 2;
      grp.add(mdl);
      const train = buildGse('dolly_train', 1.0, { uldCode: 'PMC' });
      train.position.set(690, 0, -6.5);
      train.rotation.y = -Math.PI / 2;
      grp.add(train);
    }
    // T12 Section 3: Flatten multi-material tyres & merge entire Cargo District by material (~4,000 meshes -> ~18 draw calls!)
    grp.traverse(o => {
      if (o.isMesh) {
        o.castShadow = false;
        if (Array.isArray(o.material) && o.material.length) o.material = o.material[0];
      }
    });
    mergeStaticGroupByMaterial(grp, { castShadow: false, receiveShadow: true });
    this.cargoDistrictGroup = grp;
  }

  createPbbMesh(rotX, doorX, doorZ, doorH) {
    const grp = new THREE.Group();
    grp.userData = { rotX, doorX, doorZ, doorH };
    const tube = new THREE.Mesh(new THREE.BoxGeometry(1, 2.7, 2.6), this.glassMat);
    tube.castShadow = true;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.95, 2.75), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }));
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, doorH, 10), new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5 }));
    grp.add(tube, canopy, leg);
    grp.userData.tube = tube;
    grp.userData.canopy = canopy;
    grp.userData.leg = leg;
    this.updatePbbExt(grp, 1.0);
    return grp;
  }

  updatePbbExt(grp, ext) {
    const { rotX, doorX, doorZ, doorH, tube, canopy, leg } = grp.userData;
    const tipX = rotX - (rotX - doorX) * (0.28 + 0.72 * Math.max(0, Math.min(1, ext)));
    const len = Math.max(4.5, Math.abs(rotX - tipX));
    const midX = (rotX + tipX) * 0.5;
    tube.scale.x = len;
    tube.position.set(midX, doorH + 1.35, doorZ);
    canopy.position.set(tipX + 0.45, doorH + 1.42, doorZ);
    leg.position.set(tipX + 2.2, doorH * 0.5, doorZ);
  }

  setActiveFleetAircraft(acId, liveryId = 'ANA') {
    const key = `${acId}_${liveryId}`;
    if (this.builtFleetId === key && this.activeAc) return;
    if (this.activeAc) this.dynamicGroup.remove(this.activeAc);
    this.builtFleetId = key;
    // Unified pipeline: every jet uses the same sculpted GLB + livery shader (only DHC8 turboprop is procedural)
    this.activeAc = createFleetAircraft3D(acId, liveryId);
    const spec = this.activeAc.userData.spec || AIRCRAFT_3D_SPECS.A320;
    // Every type is 1:1. Spot 7's centreline (NGO_STAND7_X) leaves ≥ 6 m wingtip clearance to the Centre
    // Pier wall (x = 28.75) even for a 65 m-span B777-300ER; only a hypothetical > 77 m span would be fitted.
    const s = Math.min(1, (28.75 - 6.0 - NGO_STAND7_X) / (spec.wingspanM * 0.5));
    this.activeAc.scale.setScalar(s);
    this.activeAcScale = s;
    // T10 R9: Stop-bar rule unified with all 99 stands: nose = checkpoint + NGO_FRAME.noseAheadOfCheckpoint (6 m)
    const st7 = ngoStand('7') || { x: NGO_STAND7_X, z: 10, heading: '+z' };
    const [, spot7CenterZ] = ngoParkedAircraftCenter(st7, spec.lengthM * s);
    this.acRefOff = spot7CenterZ - st7.z;
    this.activeBlastZone = createJetBlastHazardZone3D(spec);
    this.activeBlastZone.visible = false;
    this.activeAc.add(this.activeBlastZone);
    this.activeAc.position.set(NGO_STAND7_X, 0, 10 + this.acRefOff);
    this.dynamicGroup.add(this.activeAc);
    this._computeSpot7Layout(spec, s);
  }

  activeAcDims() {
    const spec = (this.activeAc && this.activeAc.userData.spec) || AIRCRAFT_3D_SPECS.A320, k = this.activeAcScale || 1;
    return { L: spec.lengthM * k, S: spec.wingspanM * k };
  }

  // T18: vạch dừng, vòng đích và ô trả dolly của bài lái. Dữ liệu `state.drive` do airport3dModule.js tính mỗi khung hình.
  _buildDriveGuides() {
    const root = new THREE.Group();
    root.visible = false;
    this.dynamicGroup.add(root);
    const basic = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    const flat = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 4; root.add(m); return m; };
    const goMat = basic(0x34d399, 0.95), beamMat = basic(0x34d399, 0.3), lineMat = basic(0xf8fafc, 0.98), lineEdge = basic(0xef4444, 0.95), zoneMat = basic(0x34d399, 0.16), zoneEdge = basic(0x34d399, 0.9);
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64;
    const cx = cv.getContext('2d'), gr = cx.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, '#000'); gr.addColorStop(1, '#fff'); cx.fillStyle = gr; cx.fillRect(0, 0, 4, 64);
    beamMat.alphaMap = new THREE.CanvasTexture(cv);
    const ring = flat(new THREE.RingGeometry(0.8, 1, 48), goMat, 0.17);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 1, 32, 1, true), beamMat); beam.renderOrder = 5; root.add(beam);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.5, 20), goMat); arrow.rotation.x = Math.PI; arrow.renderOrder = 6; root.add(arrow);
    const line = flat(new THREE.PlaneGeometry(1, 1), lineMat, 0.18), edge = flat(new THREE.PlaneGeometry(1, 1), lineEdge, 0.175);
    const zone = flat(new THREE.CircleGeometry(1, 48), zoneMat, 0.15), zoneRing = flat(new THREE.RingGeometry(0.965, 1, 64), zoneEdge, 0.16);
    this.driveGuides = { root, ring, beam, arrow, line, edge, zone, zoneRing, goMat, beamMat, lineEdge };
  }

  _updateDriveGuides(state, tSec) {
    const g = this.driveGuides, d = state.subtab === 'drive' ? state.drive : null;
    if (!g) return;
    g.root.visible = Boolean(d && (d.target || d.line || d.zone));
    if (!g.root.visible) return;
    const tg = d.target, hold = tg && tg.kind === 'hold';
    const showRing = Boolean(tg && tg.r > 0 && !hold);
    g.ring.visible = g.beam.visible = showRing;
    g.arrow.visible = Boolean(tg);
    const col = hold ? (d.line && !d.line.stop ? 0x34d399 : 0xfbbf24) : 0x34d399;
    g.goMat.color.setHex(col); g.beamMat.color.setHex(col);
    if (tg) {
      const pulse = 1 + 0.06 * Math.sin(tSec * 3.4);
      if (showRing) {
        g.ring.position.set(tg.x, 0.17, tg.z); g.ring.scale.setScalar(tg.r * pulse);
        g.beam.position.set(tg.x, 4.2, tg.z); g.beam.scale.set(tg.r, 8.4, tg.r);
      }
      g.arrow.position.set(tg.x, (hold ? 4.4 : 5.6) + 0.35 * Math.sin(tSec * 2.6), tg.z);
    }
    g.line.visible = g.edge.visible = Boolean(d.line);
    if (d.line) {
      const alongZ = d.line.along === 'z';
      g.line.position.set(d.line.x, 0.18, d.line.z); g.edge.position.set(d.line.x, 0.175, d.line.z);
      g.line.scale.set(alongZ ? 0.42 : d.line.w, alongZ ? d.line.w : 0.42, 1);
      g.edge.scale.set(alongZ ? 0.95 : d.line.w + 0.3, alongZ ? d.line.w + 0.3 : 0.95, 1);
      g.lineEdge.color.setHex(d.line.stop ? 0xef4444 : 0x22c55e);
    }
    g.zone.visible = g.zoneRing.visible = Boolean(d.zone);
    if (d.zone) { g.zone.position.set(d.zone.x, 0.15, d.zone.z); g.zoneRing.position.set(d.zone.x, 0.16, d.zone.z); g.zone.scale.setScalar(d.zone.r); g.zoneRing.scale.setScalar(d.zone.r); }
  }

  // All Spot 7 GSE / crew / chock / cone / PBB positions derived from the active aircraft's real door
  // attach points → every vehicle docks at the correct door for EVERY aircraft type.
  _computeSpot7Layout(spec, s) {
    const ap = spec.attachPoints;
    const Z0 = 10 + (this.acRefOff || 0);
    const X0 = NGO_STAND7_X;
    const r = spec.fuseRadius * s;
    const W = id => Z0 + ap[id].z * s;
    const noseZ = Z0 + spec.lengthM * 0.5 * s;
    const tailZ = Z0 - spec.lengthM * 0.5 * s;
    const halfSpan = spec.wingspanM * 0.5 * s;
    const isBeltOnly = spec.gseCargoType === 'belt';
    const beltDoor = isBeltOnly ? 'cargoFwd' : 'bulkDoor';
    const L = {
      s, r, noseZ, tailZ, halfSpan, isBeltOnly, x0: X0,
      noseGearZ: W('noseGear'),
      mainGearZ: Z0 + spec.mainGearZOffset * s,
      mainGearX: spec.mainGearTrackX * s,
      loader: { x: X0 - r - 4.05, z: W('cargoFwd') },
      belt: { x: X0 - r - 4.0, z: W(beltDoor) },
      gpu: { x: X0 - r - 3.4, z: W('gpuPort') },
      cat: { x: X0 - r - 3.75, z: W('doorR1') },
      fuel: { x: X0 + ap.fuelPort.dockX * s, z: W('fuelPort') },
      lav: { x: X0 - r - 2.9, z: W('lavPort') },
      water: { x: X0 + r + 2.9, z: W('waterPort') },
      tugCoupleZ: W('noseGear') + 7.1,
      doorL1: { x: X0 + r + 0.25, z: W('doorL1'), h: ap.doorL1.y * s - 1.25 },
      cargoSill: ap.cargoFwd.y * s
    };
    // Standby positions from shared spotLayout.js (T08 H3: >= 1.2m pairwise Box3 gap, inside ESA, >= 1.2m from GSE Spine Road z=43.5)
    const sb = computeSpot7StandbyPositions(X0);
    L.gpuStandby = { x: sb.gpu.x, z: sb.gpu.z };
    L.catStandby = { x: sb.catering.x, z: sb.catering.z };
    L.loaderStandby = { x: sb.loader.x, z: sb.loader.z };
    L.beltStandby = { x: sb.belt.x, z: sb.belt.z };
    L.lavStandby = { x: sb.lav.x, z: sb.lav.z };
    L.dollyStandby = { x: sb.dollyTrain.x, z: sb.dollyTrain.z };
    L.beltTractorStandby = { x: sb.beltTractor.x, z: sb.beltTractor.z };
    L.fuelStandby = { x: sb.hydrant.x, z: sb.hydrant.z };
    L.dolly = { x: L.loader.x - 6.8, z: L.loader.z - 0.5 };
    L.beltTractor = { x: L.belt.x - 6.2, z: L.belt.z - 0.6 };
    L.tugStandby = { x: sb.tug.x, z: sb.tug.z };
    L.waterStandby = { x: sb.water.x, z: sb.water.z };
    this.spot7Layout = L;

    // Type-specific nose-wheel stop bar (yellow "T") on the Spot 7 lead-in line — the marshaller drill target
    if (!this.spot7StopBar) {
      const m = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const g = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.05, 0.45), m);
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 2.2), m);
      stem.position.z = -1.1;
      g.add(bar, stem);
      g.position.y = 0.13;
      this.dynamicGroup.add(g);
      this.spot7StopBar = g;
    }
    this.spot7StopBar.position.set(X0, 0.13, L.noseGearZ);

    // Chocks: nose gear fore/aft + both main gears
    if (this.chocksGroup) {
      const ch = this.chocksGroup.children;
      const pts = [[X0, L.noseGearZ + 0.85], [X0 - L.mainGearX, L.mainGearZ + 1.1], [X0 + L.mainGearX, L.mainGearZ + 1.1]];
      ch.forEach((c, i) => { if (pts[i]) c.position.set(pts[i][0], 0.21, pts[i][1]); });
    }
    // Cones: nose, both wingtips, both engine intakes
    if (this.conesGroup) {
      const eX = spec.engineSpanX * s, eZ = Z0 + (spec.engineZOffset + 3.2) * s;
      const tipZ = L.mainGearZ - 3.0 * s;
      const pts = [[X0, noseZ + 2.5], [X0 - (halfSpan + 1.0), tipZ], [X0 + halfSpan + 1.0, tipZ], [X0 - eX, eZ], [X0 + eX, eZ]];
      this.conesGroup.children.forEach((c, i) => { if (pts[i]) c.position.set(pts[i][0], 0.58, pts[i][1]); });
    }
    // PBB docks the real door L1 (port side)
    if (this.spot7Pbb) {
      const ud = this.spot7Pbb.userData;
      ud.doorX = L.doorL1.x; ud.doorZ = L.doorL1.z; ud.doorH = Math.max(2.4, L.doorL1.h);
      if (ud.leg) { ud.leg.scale.y = ud.doorH / 3.6; }
      this.updatePbbExt(this.spot7Pbb, 1.0);
    }
  }

  handlePointerHover(e) {
    if (!this.onInteract || this.compact) return;
    const hit = this.raycastInteractive(e);
    this.canvas.style.cursor = hit ? 'pointer' : 'grab';
  }

  handlePointerClick(e) {
    if (!this.onInteract || this.compact) return;
    const hit = this.raycastInteractive(e);
    if (hit) this.onInteract(hit);
  }

  raycastInteractive(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets = [
      ...Object.values(this.fodMeshes).filter(m => m.visible),
      this.spot7Pbb,
      this.spot7Loader,
      this.chocksGroup
    ];
    const hits = this.raycaster.intersectObjects(targets, true);
    if (!hits.length) return null;
    let obj = hits[0].object;
    while (obj && !obj.userData.interact) obj = obj.parent;
    return obj ? obj.userData.interact : null;
  }

  // =========================================================================
  // T11 — PURE-LOGIC NGO TRAFFIC RENDERER (InstancedMesh vehicles + centerline aircraft)
  // =========================================================================
  _updateAirportTraffic(state, isFlight, flightPose, tSec) {
    if (this.compact || !this.trafficGroup) return;
    const show = state.gfxQuality !== 'low';
    this.trafficGroup.visible = show;
    if (this.parkedFleetGroup) this.parkedFleetGroup.visible = show;
    if (!show) return;

    const tr = this.trafficActors;
    const aiT = state.aiTime || tSec;
    const dt = this._lastTrafficT ? Math.max(0, Math.min(0.1, aiT - this._lastTrafficT)) : 0.016;
    this._lastTrafficT = aiT;

    // 1. Step pure-logic NGO traffic sim (passing player vehicle OBB so AI vehicles yield — T11 V5)
    if (this.ngoTraffic) {
      if (state.subtab === 'drive' && state.veh) {
        const obb = (x, z, h, hl, hw) => {
          const c = Math.cos(h || 0), s = Math.sin(h || 0);
          return [[x + hl * c - hw * s, z + hl * s + hw * c], [x + hl * c + hw * s, z + hl * s - hw * c], [x - hl * c + hw * s, z - hl * s - hw * c], [x - hl * c - hw * s, z - hl * s + hw * c]];
        };
        this.ngoTraffic.setPlayer([obb(state.veh.x, state.veh.z, state.veh.heading, 2.4, 1.2), ...(state.cartPoses || []).map(cp => obb(cp.x, cp.z, cp.heading, 1.9, 1.1))]);
        this.ngoTraffic.setScenario(state.drive ? state.drive.sim : null);
      } else {
        this.ngoTraffic.setPlayer(null);
        this.ngoTraffic.setScenario(null);
      }
      if (dt > 0) this.ngoTraffic.step(dt);

      const agents = this.ngoTraffic.agents();
      const dummy = this._trafficDummy;
      const counts = {};
      Object.keys(this._trafficVehInst).forEach(k => { counts[k] = 0; });
      this._trafficDollyPos = []; // T14: drawn towed-dolly positions, reused as colliders

      let acIdx = 0;
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        if (a.kind === 'vehicle') {
          const inst = this._trafficVehInst[a.type] || this._trafficVehInst.bus;
          const k = this._trafficVehInst[a.type] ? a.type : 'bus';
          const idx = counts[k];
          const maxCap = inst ? inst.instanceMatrix.count : 0;
          if (inst && idx < maxCap) {
            dummy.position.set(a.x, 0, a.z);
            // buildGse models face +Z; sim yaw 0 = +X → rotY = PI/2 - yaw
            dummy.rotation.set(0, Math.PI * 0.5 - a.yaw, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            inst.setMatrixAt(idx, dummy.matrix);
            counts[k] = idx + 1;
          }
          // T12 G1: Draw all towed dollies following behind any towing tug (a.towing > 0) along its path trail!
          if (a.towing > 0 && this._trafficVehInst.dolly) {
            let trail = this._trafficTugTrails.get(a.id);
            if (!trail) {
              trail = [{ x: a.x, z: a.z, yaw: a.yaw }];
              this._trafficTugTrails.set(a.id, trail);
            } else {
              const head = trail[0];
              if (Math.hypot(a.x - head.x, a.z - head.z) > 0.35) {
                trail.unshift({ x: a.x, z: a.z, yaw: a.yaw });
                if (trail.length > 64) trail.pop();
              }
            }
            const dInst = this._trafficVehInst.dolly;
            const dCap = dInst.instanceMatrix.count;
            for (let ci = 1; ci <= a.towing; ci++) {
              const dIdx = counts.dolly || 0;
              if (dIdx >= dCap) break;
              const targetBack = 2.9 + (ci - 1) * 3.5;
              let acc = 0, px = a.x - Math.cos(a.yaw) * targetBack, pz = a.z - Math.sin(a.yaw) * targetBack, pyaw = a.yaw;
              for (let ti = 0; ti < trail.length - 1; ti++) {
                const seg = Math.hypot(trail[ti + 1].x - trail[ti].x, trail[ti + 1].z - trail[ti].z);
                if (acc + seg >= targetBack && seg > 1e-4) {
                  const f = (targetBack - acc) / seg;
                  px = trail[ti].x + (trail[ti + 1].x - trail[ti].x) * f;
                  pz = trail[ti].z + (trail[ti + 1].z - trail[ti].z) * f;
                  pyaw = trail[ti].yaw;
                  break;
                }
                acc += seg;
              }
              dummy.position.set(px, 0, pz);
              dummy.rotation.set(0, Math.PI * 0.5 - pyaw, 0);
              dummy.scale.set(1, 1, 1);
              dummy.updateMatrix();
              dInst.setMatrixAt(dIdx, dummy.matrix);
              counts.dolly = dIdx + 1;
              this._trafficDollyPos.push({ id: a.id, x: px, z: pz });
            }
          }
        } else if (a.kind === 'aircraft' && a.state !== 'parked') {
          const mesh = this._trafficAcPool[acIdx++];
          if (mesh) {
            mesh.visible = true;
            mesh.position.set(a.x, 0, a.z);
            mesh.rotation.y = Math.PI * 0.5 - a.yaw;
          }
        }
      }
      Object.entries(this._trafficVehInst).forEach(([k, inst]) => {
        inst.count = counts[k] || 0;
        inst.instanceMatrix.needsUpdate = true;
      });
      for (let j = acIdx; j < this._trafficAcPool.length; j++) {
        this._trafficAcPool[j].visible = false;
      }
      if (typeof window !== 'undefined' && window.__a3dDiag) {
        window.__a3dDiag.agentCount = agents.length;
      }
    }

    // 2. West Ise Bay Parallel Visual Pattern / Offshore Flight Corridor (z = -1,280m)
    if (tr.bayJet) {
      const cyc = (aiT * 52) % 4400;
      const bx = -2200 + cyc;
      tr.bayJet.position.set(bx, 185 + Math.sin(cyc * 0.0014) * 45, -1280);
      tr.bayJet.rotation.y = Math.PI / 2;
    }

    // 3. Centrair Skyway Bridge & Meitetsu 2000-Series "μ-SKY" 4-Car Express Train (z = 300 .. 2,780m!)
    const showBridge = (A3D_AIRPORTS[state.airportId] || A3D_AIRPORTS.NGO).bridge;
    if (tr.muSkyTrain) {
      tr.muSkyTrain.visible = Boolean(showBridge);
      if (showBridge) {
        // Ping-pong shuttle between Tokoname mainland (z = 2760) and Centrair Station (z = 310) with station dwell!
        const cyc = (aiT * 24) % 5400;
        let tz = 310, ry = 0;
        if (cyc < 2450) { tz = 2760 - cyc; ry = Math.PI; }
        else if (cyc < 2700) { tz = 310; ry = Math.PI; }
        else if (cyc < 5150) { tz = 310 + (cyc - 2700); ry = 0; }
        else { tz = 2760; ry = 0; }
        tr.muSkyTrain.position.set(134, 9.8, tz);
        tr.muSkyTrain.rotation.y = ry;
      }
    }
    if (tr.skywayBusIn && tr.skywayBusOut) {
      tr.skywayBusIn.visible = Boolean(showBridge);
      tr.skywayBusOut.visible = Boolean(showBridge);
      if (showBridge) {
        tr.skywayBusIn.position.set(108.5, 9.55, 2780 - ((aiT * 19) % 2420));
        tr.skywayBusIn.rotation.y = Math.PI;
        tr.skywayBusOut.position.set(117.5, 9.55, 360 + (((aiT * 18.5) + 900) % 2420));
        tr.skywayBusOut.rotation.y = 0;
      }
    }
  }

  _animateSpot7GseFleet(isFlight, isOps3d, state, flightPose, tSec) {
    const lerp = (a, b, u) => a + (b - a) * Math.max(0, Math.min(1, u));
    const ease = u => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x); };
    const ph = state.flightPhaseIdx;
    const p = state.flightProgress || 0;
    const L = this.spot7Layout;
    const PI = Math.PI;

    const stage = (mesh, x, z, yaw) => {
      mesh.visible = !this.compact;
      mesh.position.set(x, 0, z);
      mesh.rotation.y = yaw;
    };
    // Drive a vehicle from its ESA standby box to its docking point (u: 0 = standby, 1 = docked)
    const drive = (mesh, from, to, yaw, u) => stage(mesh, lerp(from.x, to.x, ease(u)), lerp(from.z, to.z, ease(u)), yaw);
    // Multi-waypoint drive so aft-of-wing GSE route around the wingtip instead of cutting under wings/engines
    const drivePath = (mesh, pts, dockYaw, u) => {
      const eu = ease(u);
      if (eu <= 0.001) return stage(mesh, pts[0].x, pts[0].z, dockYaw);
      if (eu >= 0.999) return stage(mesh, pts[pts.length - 1].x, pts[pts.length - 1].z, dockYaw);
      const segs = [];
      let total = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
        segs.push(len);
        total += len;
      }
      let d = eu * total;
      for (let i = 0; i < segs.length; i++) {
        if (d <= segs[i] || i === segs.length - 1) {
          const f = segs[i] > 1e-4 ? d / segs[i] : 1;
          const x = lerp(pts[i].x, pts[i + 1].x, f);
          const z = lerp(pts[i].z, pts[i + 1].z, f);
          const segYaw = Math.atan2(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
          return stage(mesh, x, z, i === segs.length - 1 && f > 0.7 ? dockYaw : segYaw);
        }
        d -= segs[i];
      }
    };
    const clearXNeg = L.x0 - (L.halfSpan + 4.5);
    const clearXPos = L.x0 + (L.halfSpan + 4.5);
    const aroundWingNeg = (from, to) => [from, { x: clearXNeg, z: from.z }, { x: clearXNeg, z: to.z }, to];
    const aroundWingPos = (from, to) => [from, { x: clearXPos, z: from.z }, { x: clearXPos, z: to.z }, to];

    // Default: every vehicle waits in its ESA standby box outside the ERA
    stage(this.spot7Gpu, L.gpuStandby.x, L.gpuStandby.z, PI * 0.5);
    stage(this.spot7Catering, L.catStandby.x, L.catStandby.z, PI / 2);
    stage(this.spot7DollyTrain, L.dollyStandby.x, L.dollyStandby.z, 0);
    stage(this.spot7Belt, L.beltStandby.x, L.beltStandby.z, PI / 2);
    stage(this.spot7BeltTractor, L.beltTractorStandby.x, L.beltTractorStandby.z, 0);
    stage(this.spot7Hydrant, L.fuelStandby.x, L.fuelStandby.z, PI / 2);
    stage(this.spot7Lav, L.lavStandby.x, L.lavStandby.z, PI / 2);
    stage(this.spot7Water, L.waterStandby.x, L.waterStandby.z, -PI / 2);
    stage(this.spot7Tug, L.tugStandby.x, L.tugStandby.z, -PI / 2);

    const gpuUd = this.spot7Gpu.userData;
    const catUd = this.spot7Catering.userData;
    const beltUd = this.spot7Belt.userData;
    const fuelUd = this.spot7Hydrant.userData;
    const lavUd = this.spot7Lav.userData;
    const watUd = this.spot7Water.userData;
    const tugUd = this.spot7Tug.userData;
    const ldUd = this.spot7Loader.userData;
    const sillLift = Math.max(0.85, L.cargoSill - 0.12);

    if (gpuUd.cableGrp) gpuUd.cableGrp.visible = false;
    if (catUd.vanGroup) catUd.vanGroup.position.y = catUd.restY;
    if (catUd.scissorPivot) catUd.scissorPivot.scale.y = 1;
    if (catUd.outriggers) catUd.outriggers.forEach(o => { o.group.visible = false; });
    if (beltUd.boomGroup) beltUd.boomGroup.rotation.x = -beltUd.restAng;
    if (beltUd.bags) beltUd.bags.forEach(b => { b.visible = false; });
    if (fuelUd.fuelHookups) fuelUd.fuelHookups.visible = false;
    if (fuelUd.liftDeck) fuelUd.liftDeck.position.y = 1.55;
    if (lavUd.serviceHose) lavUd.serviceHose.visible = false;
    if (watUd.serviceHose) watUd.serviceHose.visible = false;

    const loaderAt = (u, liftY, uldZ) => {
      this.spot7Loader.visible = (!L.isBeltOnly || isOps3d) && !this.compact;
      drive(this.spot7Loader, L.loaderStandby, L.loader, PI / 2, u);
      ldUd.liftGroup.position.y = liftY;
      ldUd.uldMesh.position.z = uldZ;
    };
    const dockBelt = (u, dir) => {
      if (L.isBeltOnly) {
        drive(this.spot7Belt, L.beltStandby, L.belt, PI / 2, u);
        drive(this.spot7BeltTractor, L.beltTractorStandby, L.beltTractor, 0, u);
      } else {
        drivePath(this.spot7Belt, aroundWingNeg(L.beltStandby, L.belt), PI / 2, u);
        drivePath(this.spot7BeltTractor, aroundWingNeg(L.beltTractorStandby, L.beltTractor), 0, u);
      }
      if (u >= 0.92 && beltUd.boomGroup) {
        beltUd.boomGroup.rotation.x = -beltUd.dockAng;
        beltUd.bags.forEach((b, bi) => {
          b.visible = true;
          const v = ((bi * 0.25 + tSec * 0.28 * dir) % 1.0 + 1.0) % 1.0;
          b.position.z = 0.55 + v * (beltUd.boomLen - 1.1);
        });
      }
    };
    const dockGpu = u => {
      drive(this.spot7Gpu, L.gpuStandby, L.gpu, PI * 0.35, u);
      if (gpuUd.cableGrp) gpuUd.cableGrp.visible = u >= 0.95;
    };

    if (this.compact) {
      loaderAt(1, 0.85, -1.2);
      return { cargoOpen: false, galleyOpen: false };
    }

    if (isOps3d) {
      const ho = state.handsOn;
      // Xe nâng chờ ở ESA, được gọi mới vào sát cửa khoang (nửa đầu) rồi nâng sàn (nửa sau)
      const near = Math.min(1, ho.loaderH * 2), up = Math.max(0, ho.loaderH * 2 - 1);
      loaderAt(near, 0.65 + up * (sillLift - 0.65), ho.uldLoaded ? 3.8 : -1.2);
      if (!ho.beaconOn && ho.chocksOn) dockGpu(1);
      return { cargoOpen: up > 0.1, galleyOpen: false };
    }

    if (!isFlight) {
      const drvSc = state.ngoLiveAc || null;
      const isDep = drvSc && drvSc.mode !== 'parked';
      if (!isDep) {
        loaderAt(1, sillLift, -1.2);
        dockGpu(1);
        dockBelt(1, 1);
      } else {
        loaderAt(0, 0.85, -1.2);
        stage(this.spot7Tug, L.tugStandby.x, L.tugStandby.z, -PI / 2);
        if (drvSc.mode === 'pushback' && flightPose === null) {
          const nz = L.tugCoupleZ - 10;
          const noseX = drvSc.x + Math.cos(drvSc.heading) * nz;
          const noseZ = drvSc.z + Math.sin(drvSc.heading) * nz;
          stage(this.spot7Tug, noseX, noseZ, PI / 2 - (drvSc.heading + PI));
        }
      }
      return { cargoOpen: !isDep, galleyOpen: false };
    }

    // Marshal lead-in drill: aircraft is moving into spot → all GSE must remain outside ERA in ESA
    if (state.marshalDrill && state.marshalDrill.active) {
      loaderAt(0, 0.85, -1.2);
      return { cargoOpen: false, galleyOpen: false };
    }

    let cargoOpen = false, galleyOpen = false;

    if (ph <= 1 || ph >= 9) {
      loaderAt(0, 0.85, -1.2);
    } else if (ph === 2) {
      // Chocks on → GPU connects first (beacon OFF)
      dockGpu(Math.min(1, p * 1.6));
      loaderAt(0, 0.85, -1.2);
    } else if (ph === 3 || ph === 5) {
      // Unload (3) / Load (5): high-lift loader + ULD dolly train at fwd hold, belt loader at bulk
      cargoOpen = true;
      const app = ph === 3 ? Math.min(1, p * 2.0) : 1.0;
      dockGpu(1);
      const cyc = (tSec * 0.28) % 1.0;
      const liftFrac = cyc < 0.45 ? (cyc / 0.45) : (cyc < 0.7 ? 1.0 : Math.max(0, 1 - (cyc - 0.7) / 0.3));
      const uldZ = (app >= 0.95 && cyc >= 0.42 && cyc < 0.72)
        ? (ph === 5 ? (-1.2 + ((cyc - 0.42) / 0.3) * 4.2) : (3.0 - ((cyc - 0.42) / 0.3) * 4.2))
        : -1.2;
      loaderAt(app, app >= 0.95 ? (0.72 + liftFrac * (sillLift - 0.72)) : 0.85, uldZ);
      if (!L.isBeltOnly) drive(this.spot7DollyTrain, L.dollyStandby, L.dolly, 0, app);
      dockBelt(app, ph === 5 ? 1 : -1);
    } else if (ph === 4) {
      // Servicing: catering R1, hydrant fuel under starboard wing, lav & potable water at aft panels
      cargoOpen = true;
      galleyOpen = true;
      const app = Math.min(1, p * 2.0);
      dockGpu(1);
      loaderAt(1, sillLift, -1.2);
      drive(this.spot7Catering, L.catStandby, L.cat, PI / 2, app);
      if (app >= 0.92 && catUd.vanGroup) {
        const liftAmt = Math.min(1, Math.max(0, (p - 0.45) * 2.5));
        const dockY = Math.max(catUd.restY, L.doorL1.h + 0.98); // van floor 19cm below R1 sill
        catUd.vanGroup.position.y = lerp(catUd.restY, dockY, liftAmt);
        catUd.scissorPivot.scale.y = Math.max(0.3, catUd.vanGroup.position.y - 0.92);
        catUd.outriggers.forEach(o => { o.group.visible = true; o.group.scale.x = 1.0; });
      }
      drivePath(this.spot7Hydrant, aroundWingNeg(L.fuelStandby, L.fuel), 0, app);
      if (app >= 0.92 && fuelUd.fuelHookups) {
        fuelUd.fuelHookups.visible = true;
        fuelUd.liftDeck.position.y = fuelUd.dockDeckY;
      }
      drivePath(this.spot7Lav, aroundWingNeg(L.lavStandby, L.lav), PI / 2, app);
      if (app >= 0.92 && lavUd.serviceHose) { lavUd.serviceHose.visible = true; lavUd.serviceLift.position.y = lavUd.dockLiftY; }
      drivePath(this.spot7Water, aroundWingPos(L.waterStandby, L.water), -PI / 2, app);
      if (app >= 0.92 && watUd.serviceHose) { watUd.serviceHose.visible = true; watUd.serviceLift.position.y = watUd.dockLiftY; }
    } else if (ph === 6) {
      // Departure prep: GSE withdraws to ESA, pushback tug couples to nose gear
      dockGpu(1 - p);
      loaderAt(1 - p, 0.85, -1.2);
      if (!L.isBeltOnly) drive(this.spot7DollyTrain, L.dollyStandby, L.dolly, 0, 1 - p);
      dockBelt(1 - p, 1);
      const tugU = Math.min(1, p * 1.4);
      stage(this.spot7Tug, lerp(L.tugStandby.x, 0, ease(tugU)), lerp(L.tugStandby.z, L.tugCoupleZ, ease(tugU)), tugU > 0.6 ? PI : -PI / 2 + (PI / 2) * ease((tugU - 0.2) / 0.4));
    } else if (ph === 7 && flightPose) {
      loaderAt(0, 0.85, -1.2);
      const ac = flightPose.ac;
      const nz = L.tugCoupleZ - 10;
      const noseX = ac.x + Math.cos(ac.heading) * nz;
      const noseZ = ac.z + Math.sin(ac.heading) * nz;
      stage(this.spot7Tug, noseX, noseZ, PI / 2 - (ac.heading + PI));
      if (tugUd.beacon) tugUd.beacon.visible = Math.floor(tSec * 4.5) % 2 === 0;
    } else if (ph === 8) {
      loaderAt(0, 0.85, -1.2);
      const u = Math.min(1, p * 2.0);
      drivePath(this.spot7Tug, [{ x: -16, z: -58 }, { x: clearXPos, z: -42 }, { x: clearXPos, z: L.tugStandby.z }, L.tugStandby], -PI / 2, u);
    }

    return { cargoOpen, galleyOpen };
  }

  _animateGroundCrewChoreography(isFlight, isOps3d, state, flightPose, acPose, tSec) {
    if (this.compact) {
      [this.crewMarshaller, this.crewWingL, this.crewWingR, this.crewHeadset, this.crewLoadmaster, this.crewFueler].forEach(c => {
        if (c) c.visible = false;
      });
      return;
    }

    [this.crewMarshaller, this.crewWingL, this.crewWingR, this.crewHeadset].forEach(c => { c.visible = true; });
    this.crewLoadmaster.visible = false;
    this.crewFueler.visible = false;

    const demoSig = state.marshallerDemoSignal;
    const L = this.spot7Layout;
    const X0 = L.x0 || 0;
    // Wingwalkers stand strictly OUTSIDE the red ERA line (halfSpan + 3.8m) & wing-sweep corridor!
    const tipX = L.halfSpan + 4.8, tipZ = L.mainGearZ - 1.5;

    if (!isFlight) {
      this.crewMarshaller.position.set(X0, 0, L.noseZ + 6.0);
      this.crewMarshaller.rotation.y = Math.PI;
      animateCrewSignal(this.crewMarshaller, demoSig || (acPose.beaconOn ? 'm_stop' : 'm_chocks'), tSec);

      this.crewWingL.position.set(X0 + tipX, 0, tipZ);
      this.crewWingL.rotation.y = Math.PI;
      animateCrewSignal(this.crewWingL, 'watchman_clear', tSec);

      this.crewWingR.position.set(X0 - tipX, 0, tipZ);
      this.crewWingR.rotation.y = Math.PI;
      animateCrewSignal(this.crewWingR, 'watchman_clear', tSec);

      this.crewHeadset.position.set(X0 - (L.r + 1.6), 0, L.noseGearZ + 0.4);
      this.crewHeadset.rotation.y = Math.PI * 0.65;
      animateCrewSignal(this.crewHeadset, isOps3d ? 'point_and_call' : 'm_allclear', tSec);

      const mode = state.ngoLiveAc ? state.ngoLiveAc.mode : 'parked';
      if (state.subtab === 'drive' && mode === 'pushback') {
        // Tổ đẩy lùi đi theo máy bay: người đeo tai nghe cạnh mũi, hai người canh đầu cánh
        const h = acPose.heading, ch = Math.cos(h), sh = Math.sin(h);
        const put = (crew, fwd, port) => {
          crew.position.set(acPose.x + ch * fwd - sh * port, 0, acPose.z + sh * fwd + ch * port);
          crew.rotation.y = Math.PI / 2 - h + Math.PI;
          animateCrewSignal(crew, 'walk_escort', tSec);
        };
        put(this.crewHeadset, 7.5, 5.6);
        put(this.crewWingL, tipZ - 10, tipX);
        put(this.crewWingR, tipZ - 10, -tipX);
      } else if (state.subtab === 'drive' && mode === 'taxi_cross') {
        [this.crewMarshaller, this.crewWingL, this.crewWingR, this.crewHeadset].forEach(c => { c.visible = false; });
      }
      const sp = state.subtab === 'drive' && state.drive ? state.drive.spotter : null;
      this.driveSpotter.visible = Boolean(sp);
      if (sp) {
        this.driveSpotter.position.set(sp.x, 0, sp.z);
        this.driveSpotter.rotation.y = Math.PI / 2 - sp.yaw;
        animateCrewSignal(this.driveSpotter, sp.stop ? 'spotter_stop' : 'spotter_clear', tSec);
      }
      return;
    }

    this.driveSpotter.visible = false;
    const ph = state.flightPhaseIdx;
    const p = state.flightProgress || 0;

    if (ph === 0) {
      this.crewMarshaller.position.set(X0 + 11.5, 0, L.noseZ + 8.5);
      this.crewMarshaller.rotation.y = Math.PI;
      animateCrewSignal(this.crewMarshaller, demoSig || 'm_stop', tSec);

      this.crewWingL.position.set(X0 + 15.5, 0, L.noseZ + 7.5);
      this.crewWingL.rotation.y = Math.PI;
      animateCrewSignal(this.crewWingL, 'm_stop', tSec);

      this.crewWingR.position.set(X0 - 15.5, 0, L.noseZ + 7.5);
      this.crewWingR.rotation.y = Math.PI;
      animateCrewSignal(this.crewWingR, 'm_stop', tSec);

      this.crewHeadset.position.set(X0 - 12.5, 0, L.noseZ + 8.5);
      this.crewHeadset.rotation.y = Math.PI;
      animateCrewSignal(this.crewHeadset, 'point_and_call', tSec);
    } else if (ph === 1) {
      this.crewMarshaller.position.set(X0, 0, L.noseZ + 6.5);
      this.crewMarshaller.rotation.y = Math.PI;
      const mSig = demoSig || (p < 0.72 ? 'm_straight' : (p < 0.92 ? 'm_slow' : 'm_stop'));
      animateCrewSignal(this.crewMarshaller, mSig, tSec);

      this.crewWingL.position.set(X0 + tipX, 0, tipZ);
      this.crewWingL.rotation.y = Math.PI;
      animateCrewSignal(this.crewWingL, 'watchman_clear', tSec);

      this.crewWingR.position.set(X0 - tipX, 0, tipZ);
      this.crewWingR.rotation.y = Math.PI;
      animateCrewSignal(this.crewWingR, 'watchman_clear', tSec);

      this.crewHeadset.position.set(X0 - 13.5, 0, L.noseZ + 7.5);
      this.crewHeadset.rotation.y = Math.PI * 0.75;
      animateCrewSignal(this.crewHeadset, 'm_stop', tSec);
    } else if (ph === 2) {
      this.crewMarshaller.position.set(X0, 0, L.noseZ + 6.5);
      this.crewMarshaller.rotation.y = Math.PI;
      animateCrewSignal(this.crewMarshaller, demoSig || 'm_chocks', tSec);

      this.crewHeadset.position.set(X0 - (L.r + 1.2), 0, L.noseGearZ + 0.6);
      this.crewHeadset.rotation.y = Math.PI * 0.55;
      animateCrewSignal(this.crewHeadset, 'point_and_call', tSec);

      this.crewWingL.position.set(X0 + L.r + 8.0, 0, L.noseGearZ - 1.0);
      this.crewWingL.rotation.y = -Math.PI * 0.5;
      animateCrewSignal(this.crewWingL, 'point_and_call', tSec);

      this.crewWingR.position.set(X0 - (L.r + 6.5), 0, L.noseGearZ + 2.0);
      this.crewWingR.rotation.y = Math.PI * 0.4;
      animateCrewSignal(this.crewWingR, 'guideman_beckon', tSec);
    } else if (ph >= 3 && ph <= 5) {
      this.crewMarshaller.position.set(X0 + L.r + 10.5, 0, L.noseGearZ + 1.0);
      this.crewMarshaller.rotation.y = -Math.PI * 0.5;
      animateCrewSignal(this.crewMarshaller, demoSig || 'point_and_call', tSec);

      this.crewHeadset.position.set(X0 - (L.r + 2.2), 0, L.noseGearZ + 1.0);
      this.crewHeadset.rotation.y = Math.PI * 0.45;
      animateCrewSignal(this.crewHeadset, 'point_and_call', tSec);

      this.crewWingL.position.set(L.water.x + 3.0, 0, L.water.z - 2.0);
      this.crewWingL.rotation.y = -Math.PI * 0.65;
      animateCrewSignal(this.crewWingL, ph === 4 ? 'point_and_call' : 'spotter_clear', tSec);

      this.crewWingR.position.set(X0 - (L.r + 7.5), 0, ph === 4 ? L.cat.z + 2.0 : L.loader.z + 3.3);
      this.crewWingR.rotation.y = -Math.PI * 0.75;
      animateCrewSignal(this.crewWingR, p < 0.45 ? 'guideman_beckon' : 'point_and_call', tSec);

      this.crewLoadmaster.visible = (ph === 3 || ph === 5);
      this.crewLoadmaster.position.set(L.loader.x - 5.8, 0, L.loader.z - 5.7);
      this.crewLoadmaster.rotation.y = Math.PI * 0.42;
      animateCrewSignal(this.crewLoadmaster, 'point_and_call', tSec);

      this.crewFueler.visible = (ph === 4);
      this.crewFueler.position.set(L.fuel.x - 2.9, 0, L.fuel.z + 0.4);
      this.crewFueler.rotation.y = Math.PI * 0.45;
      animateCrewSignal(this.crewFueler, 'point_and_call', tSec);
    } else if (ph === 6) {
      const ang = p * Math.PI * 1.4;
      this.crewHeadset.position.set(X0 - Math.cos(ang) * (L.r + 3.5), 0, 10 + Math.sin(ang) * (L.noseZ - 8));
      this.crewHeadset.rotation.y = Math.atan2(this.crewHeadset.position.x, 10 - this.crewHeadset.position.z);
      animateCrewSignal(this.crewHeadset, 'point_and_call', tSec);

      this.crewMarshaller.position.set(X0 + 13.5, 0, L.noseZ + 6.0);
      animateCrewSignal(this.crewMarshaller, demoSig || 'm_allclear', tSec);
      this.crewWingL.position.set(X0 + tipX, 0, tipZ);
      animateCrewSignal(this.crewWingL, 'watchman_clear', tSec);
      this.crewWingR.position.set(X0 - tipX, 0, tipZ);
      animateCrewSignal(this.crewWingR, 'watchman_clear', tSec);
    } else if (ph === 7 && flightPose) {
      const ac = flightPose.ac;
      const yaw3d = Math.PI / 2 - ac.heading;
      const noseOff = L.noseZ - 10 - 1.5;
      const noseX = ac.x + Math.cos(ac.heading) * noseOff;
      const noseZ = ac.z + Math.sin(ac.heading) * noseOff;
      const portDX = -Math.sin(ac.heading), portDZ = Math.cos(ac.heading);

      this.crewHeadset.position.set(noseX + portDX * 5.2, 0, noseZ + portDZ * 5.2);
      this.crewHeadset.rotation.y = yaw3d + Math.PI;
      animateCrewSignal(this.crewHeadset, 'walk_escort', tSec);

      this.crewWingL.position.set(ac.x + portDX * tipX, 0, ac.z + portDZ * tipX);
      this.crewWingL.rotation.y = yaw3d + Math.PI;
      animateCrewSignal(this.crewWingL, 'walk_escort', tSec);

      this.crewWingR.position.set(ac.x - portDX * tipX, 0, ac.z - portDZ * tipX);
      this.crewWingR.rotation.y = yaw3d + Math.PI;
      animateCrewSignal(this.crewWingR, 'walk_escort', tSec);

      this.crewMarshaller.position.set(X0 - 30.0, 0, -205.0);
      this.crewMarshaller.rotation.y = Math.PI;
      animateCrewSignal(this.crewMarshaller, demoSig || 'm_allclear', tSec);
    } else if (ph === 8) {
      this.crewHeadset.position.set(X0 - 29.0, 0, -205.0);
      this.crewHeadset.rotation.y = Math.atan2(acPose.x - (X0 - 29.0), acPose.z - (-205.0));
      animateCrewSignal(this.crewHeadset, p < 0.32 ? 'bypass_pin_salute' : 'wave_off', tSec);

      this.crewLoadmaster.visible = true;
      [
        [this.crewMarshaller, -16.0, -202.0],
        [this.crewLoadmaster, -19.0, -202.0],
        [this.crewWingL,      -22.0, -202.0],
        [this.crewWingR,      -25.0, -202.0]
      ].forEach(([cr, cx, cz]) => {
        cr.position.set(X0 + cx, 0, cz);
        cr.rotation.y = Math.atan2(acPose.x - (X0 + cx), acPose.z - cz);
        animateCrewSignal(cr, 'wave_off', tSec);
      });
    } else {
      this.crewMarshaller.position.set(X0 + 11.5, 0, L.noseZ + 8.5);
      animateCrewSignal(this.crewMarshaller, demoSig || 'wave_off', tSec);
      this.crewHeadset.position.set(X0 - 12.5, 0, L.noseZ + 8.5);
      animateCrewSignal(this.crewHeadset, 'wave_off', tSec);
      this.crewWingL.position.set(X0 + 15.5, 0, L.noseZ + 7.5);
      animateCrewSignal(this.crewWingL, 'wave_off', tSec);
      this.crewWingR.position.set(X0 - 15.5, 0, L.noseZ + 7.5);
      animateCrewSignal(this.crewWingR, 'wave_off', tSec);
    }
  }

  getDynamicColliders() {
    const out = [];
    const pushVeh = (id, mesh, r = 2.6, nameJa = '構内車両', nameVi = 'Phương tiện sân đỗ', nameEn = 'Airside Vehicle') => {
      if (!mesh || !mesh.visible) return;
      out.push({ id, kind: 'vehicle', x: mesh.position.x, z: mesh.position.z, r, nameJa, nameVi, nameEn });
    };
    const pushPer = (id, mesh, r = 1.25, nameJa = '地上作業員', nameVi = 'Nhân viên mặt đất', nameEn = 'Ground Crew') => {
      if (!mesh || !mesh.visible) return;
      out.push({ id, kind: 'person', x: mesh.position.x, z: mesh.position.z, r, nameJa, nameVi, nameEn });
    };

    const tr = this.trafficActors || {};
    pushVeh('tr_busE1', tr.spineBusE1, 3.4, 'ランプバス', 'Xe buýt sân đỗ', 'Apron Bus');
    pushVeh('tr_busE2', tr.spineBusE2, 3.4, 'ランプバス', 'Xe buýt sân đỗ', 'Apron Bus');
    pushVeh('tr_busW1', tr.spineBusW1, 3.4, 'ランプバス', 'Xe buýt sân đỗ', 'Apron Bus');
    pushVeh('tr_dollyE1', tr.spineDollyE1, 2.8, '牽引ドーリー車列', 'Đoàn xe kéo Dolly', 'Dolly Train');
    pushVeh('tr_dollyE2', tr.spineDollyE2, 2.8, '牽引ドーリー車列', 'Đoàn xe kéo Dolly', 'Dolly Train');
    pushVeh('tr_dollyW1', tr.spineDollyW1, 2.8, '牽引ドーリー車列', 'Đoàn xe kéo Dolly', 'Dolly Train');
    pushVeh('tr_dollyW2', tr.spineDollyW2, 2.8, '牽引ドーリー車列', 'Đoàn xe kéo Dolly', 'Dolly Train');
    pushVeh('tr_catE', tr.spineCatE, 3.0, 'ケータリング車', 'Xe suất ăn Catering', 'Catering Truck');
    pushVeh('tr_fuelW', tr.spineFuelW, 2.8, 'ハイドラント給油車', 'Xe tiếp dầu Hydrant', 'Hydrant Servicer');
    pushVeh('tr_behind1', tr.behindDolly1, 2.8, '牽引ドーリー車列', 'Xe kéo sau bến đỗ', 'Behind-Stand Dolly');
    pushVeh('tr_behind2', tr.behindTractor2, 2.2, 'トーイングトラクター', 'Xe đầu kéo TT', 'Towing Tractor');
    pushVeh('tr_patrol', tr.perimPatrol, 2.4, '場周パトロール車', 'Xe tuần tra an ninh', 'Perimeter Patrol SUV');

    pushVeh('gse_loader', this.spot7Loader, 2.8, 'ハイリフトローダー', 'Xe nâng High-Loader', 'High-Lift Loader');
    pushVeh('gse_dolly', this.spot7DollyTrain, 2.6, '駐機ドーリー', 'Đoàn Dolly tại bến', 'Stand Dolly Train');
    (this.spot14Gse || []).forEach((m, i) => pushVeh(`gse_b14_${i}`, m, 2.8, 'Spot 14 ローダー', 'Xe nâng Spot 14', 'Spot 14 Loader'));

    // T14 R2: NGO sim vehicles (T11 traffic) + their towed dollies are obstacles too (capsule circles).
    if (this.ngoTraffic && typeof this.ngoTraffic.agents === 'function') {
      for (const c of simVehicleColliders(this.ngoTraffic.agents(), this._trafficDollyPos)) out.push(c);
    }

    pushPer('crew_marsh', this.crewMarshaller, 1.35, 'マーシャラー', 'Nhân viên Marshaller', 'Marshaller');
    pushPer('crew_head', this.crewHeadset, 1.35, 'ヘッドセットマン', 'Nhân viên Headset', 'Headset Man');
    pushPer('crew_load', this.crewLoadmaster, 1.35, 'ロードマスター', 'Nhân viên Loadmaster', 'Loadmaster');
    pushPer('crew_wingL', this.crewWingL, 1.25, 'ウォッチマン(左)', 'Người canh cánh trái', 'Port Wingwalker');
    pushPer('crew_wingR', this.crewWingR, 1.25, 'ウォッチマン(右)', 'Người canh cánh phải', 'Starboard Wingwalker');
    pushPer('crew_spot', this.driveSpotter, 1.35, '地上監視員', 'Giám sát viên', 'Ground Marshal');
    return out;
  }

  renderFrame(state, now) {
    if (this.disposed || this._ctxLost) return;
    const rect = this.canvas.getBoundingClientRect();
    const W = Math.max(240, Math.round(rect.width));
    const H = Math.max(200, Math.round(rect.height));
    const rawDpr = window.devicePixelRatio || 1;
    const isIOS = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    const camPos = this.smoothCam ? this.smoothCam.pos : [0, 20, 40];
    const camTgt = this.smoothCam ? this.smoothCam.target : [0, 0, 0];
    // T07 V3: Measure viewing distance |pos - target| (not distance from origin) with 600m/500m hysteresis
    const viewDist = Math.hypot(camPos[0] - camTgt[0], camPos[1] - camTgt[1], camPos[2] - camTgt[2]);
    if (!this._farLod && viewDist > 600) this._farLod = true;
    else if (this._farLod && viewDist < 500) this._farLod = false;
    const farLod = this._farLod;
    const maxDpr = farLod ? 1.0 : (isIOS ? 1.25 : 1.5);
    const dpr = state.gfxQuality === 'low' ? 0.85 : (state.gfxQuality === 'med' ? Math.min(rawDpr, Math.min(1.2, maxDpr)) : Math.min(rawDpr, maxDpr));

    if (this.canvas.width !== Math.round(W * dpr) || this.canvas.height !== Math.round(H * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(W, H, false);
      this.camera.aspect = W / H;
      this.camera.updateProjectionMatrix();
      if (this.composer) this.composer.setSize(W, H);
    }

    if (this.builtAirportId !== state.airportId) {
      this.buildStaticAirport(state.airportId);
    }
    this.setActiveFleetAircraft(state.fleetAircraftId || 'A320', state.liveryId || 'ANA');

    const tod = state.timeOfDay || 'day';
    const wx = state.weather || 'clear';
    const isNight = tod === 'night';
    const isSunset = tod === 'sunset';

    this.sunLight.intensity = isNight ? 0.45 : (isSunset ? 1.85 : (wx === 'rain' || wx === 'fog' ? 1.15 : 2.6)); // T15: cinematic day
    this.sunLight.color.setHex(isNight ? 0x6b8cc9 : (isSunset ? 0xff9f5a : 0xffeccc));
    this.sunLight.castShadow = state.gfxQuality !== 'low' && !farLod;
    if (farLod) {
      [this.crewMarshaller, this.crewWingL, this.crewWingR, this.crewHeadset, this.crewLoadmaster, this.crewFueler].forEach(c => { if (c) c.visible = false; });
    }
    this.hemiLight.intensity = isNight ? 0.3 : (isSunset ? 0.45 : 0.42);
    if (!isNight && !isSunset) { this.hemiLight.color.setHex(0xcfe2ff); this.hemiLight.groundColor.setHex(0x5a5146); }
    const glassEm = isNight ? 0x403214 : (isSunset ? 0x261808 : 0x000000);
    if (this.glassMat) this.glassMat.emissive.setHex(glassEm);
    if (this.glassMeshes) this.glassMeshes.forEach(m => m.material.emissive && m.material.emissive.setHex(glassEm));
    if (this.playerVeh && this.playerVeh.userData.beams) this.playerVeh.userData.beams.forEach(b => { b.visible = isNight || wx === 'fog'; });
    this._updateEnvironment(isNight ? 'night' : (isSunset ? 'sunset' : (wx === 'rain' || wx === 'fog' || wx === 'snow' ? 'overcast' : 'day')));
    if (this.runwayMat) this.runwayMat.roughness = wx === 'rain' ? 0.14 : 0.72;
    if (this.apronMat) {
      this.apronMat.roughness = wx === 'rain' ? 0.5 : 0.84;
      if (this.apronMat.userData.weatherWet) this.apronMat.userData.weatherWet.value = wx === 'rain' ? 1 : 0; // T16: damp darkening + puddle sheen
    }

    const fogHex = isNight ? 0x0a1428 : (isSunset ? 0xd98f6c : (wx === 'fog' || wx === 'snow' ? 0xc6d3e1 : (wx === 'rain' ? 0x7c90a6 : 0xc4d6ea)));
    this.scene.fog.color.setHex(fogHex);
    this.scene.fog.near = wx === 'fog' ? 55 : (wx === 'snow' ? 140 : 320);
    this.scene.fog.far = wx === 'fog' ? 360 : (wx === 'snow' ? 920 : 4800);

    const sunDirOff = isSunset ? [260, 75, -190] : [230, 210, 120]; // T15: lower day sun → longer shadows
    this.skyMat.uniforms.uTopCol.value.setHex(isNight ? 0x040918 : (isSunset ? 0x2b396b : 0x0f4fa8));
    this.skyMat.uniforms.uHorizonCol.value.setHex(fogHex);
    this.skyMat.uniforms.uSunDir.value.set(sunDirOff[0], sunDirOff[1], sunDirOff[2]).normalize();
    this.skyMat.uniforms.uNight.value = isNight ? 1.0 : 0.0;
    // T16: distant ridges fade into the same horizon haze; sea ripples drift; ground contact shadows on new objects
    if (this.ridges) updateRidgeColors(this.ridges, fogHex, isNight ? 0x0d1626 : (isSunset ? 0x4a3d52 : (this.builtAirportSnow ? 0x8fa3ba : 0x4a5e70)));
    const tNow = (now || 0) * 0.001;
    const dtW = Math.min(0.1, Math.max(0, tNow - (this._lastWaterT || tNow)));
    this._lastWaterT = tNow;
    if (this.seaMat && this.seaMat.userData.scrollWater) this.seaMat.userData.scrollWater(dtW);
    if (!this._csNext || tNow >= this._csNext) {
      this._csNext = tNow + 1.5;
      if (state.gfxQuality !== 'low') { const _n = ensureContactShadows(this.scene); if (globalThis.__RL_DEBUG) console.log("contact shadows added", _n); }
    }

    const isFlight = state.subtab === 'flight';
    const isOps3d = state.subtab === 'ops3d';
    const flightPose = isFlight ? computeFlightCyclePose(state.flightPhaseIdx, state.flightProgress) : null;
    // Marshaller drill: the aircraft is driven by the trainee's hand signals (physics in airport3dModule)
    if (flightPose && state.marshalDrill && state.marshalDrill.active) {
      const md = state.marshalDrill;
      Object.assign(flightPose.ac, { x: NGO_STAND7_X + md.x, z: md.z, heading: md.heading, y: 0, pitch: 0, beaconOn: true, gs: md.v });
    }
    const tSec = (now || 0) * 0.001;
    this.radarBar.rotation.y = tSec * 1.4;

    if (this.ilsLamps && this.ilsLamps.length) {
      const redCol = state.ilsRedOn ? 0xef4444 : 0x38bdf8;
      this.ilsLamps.forEach(l => l.material.color.setHex(redCol));
    }

    this.cloudGroup.visible = state.gfxQuality !== 'low' && wx !== 'fog';
    this.cloudGroup.children.forEach(c => {
      const b = c.userData.base;
      c.position.x = ((b.x + state.aiTime * b.spd * 2.2 + 2200) % 4400) - 2200;
    });

    // Update Synchronized Multi-Lane Airside, Flight & Skyway Traffic!
    this._updateAirportTraffic(state, isFlight, flightPose, tSec);

    this.deiceTruck.visible = (wx === 'snow' || state.airportId === 'CTS');
    if (this.deiceTruck.userData.boom) this.deiceTruck.userData.boom.rotation.y = Math.sin(tSec * 2.4) * 0.25;

    const prof = AIRCRAFT_PROFILES[state.fleetAircraftId] || AIRCRAFT_PROFILES.A320;
    const wbConseq = state.wbConseq || null;
    const beaconBlink = Math.floor((now || 0) / 420) % 2 === 0;
    const strobeOn = ((now || 0) % 1100) < 110;

    let acPose = { x: NGO_STAND7_X, y: 0, z: 10, heading: Math.PI / 2, pitch: 0, beaconOn: false };
    if (this.compact) {
      const tipPitch = wbConseq && wbConseq.stressFlags.tailTip ? -0.22 : (wbConseq && wbConseq.stressFlags.noseHeavy ? 0.08 : 0);
      acPose = { x: NGO_STAND7_X, y: tipPitch < -0.1 ? 0.35 : 0, z: 10, heading: Math.PI / 2, pitch: tipPitch, beaconOn: false };
      this.updatePbbExt(this.spot7Pbb, prof.isFreighter ? 0 : 1);
      this.chocksGroup.visible = true;
      this.conesGroup.visible = true;
      this.playerVeh.visible = false;
      Object.values(this.fodMeshes).forEach(m => { m.visible = false; });
      this.tipRing.visible = Boolean(wbConseq && wbConseq.stressFlags.tailTip);
    } else if (isOps3d) {
      const ho = state.handsOn;
      acPose = { x: NGO_STAND7_X, y: 0, z: 10, heading: Math.PI / 2, pitch: 0, beaconOn: ho.beaconOn };
      this.updatePbbExt(this.spot7Pbb, ho.pbbExt);
      this.chocksGroup.visible = ho.chocksOn;
      this.conesGroup.visible = ho.conesOn;
      this.playerVeh.visible = false;
      this.tipRing.visible = false;
      ho.fods.forEach(f => {
        const m = this.fodMeshes[f.id];
        if (m) {
          m.visible = !f.cleared;
          m.rotation.y = tSec * 2.2;
        }
      });
    } else if (isFlight && flightPose) {
      acPose = { ...flightPose.ac };
      const isTip = state.syncWbFailure && wbConseq && wbConseq.stressFlags.tailTip && state.flightPhaseIdx >= 2 && state.flightPhaseIdx <= 6;
      if (isTip) {
        acPose.pitch = -0.21 - Math.sin(tSec * 4) * 0.012;
        acPose.y = 0.35;
      }
      this.tipRing.visible = Boolean(isTip);
      this.updatePbbExt(this.spot7Pbb, prof.isFreighter ? 0 : flightPose.pbbExt);
      this.chocksGroup.visible = flightPose.chocksOn;
      this.conesGroup.visible = flightPose.conesOn;
      this.playerVeh.visible = false;
      Object.values(this.fodMeshes).forEach(m => { m.visible = false; });
    } else {
      const drvSc = state.ngoLiveAc || null;
      if (drvSc) {
        acPose = { x: drvSc.x, y: 0, z: drvSc.z, heading: drvSc.heading, pitch: 0, beaconOn: drvSc.beaconOn };
      }
      const isDeparting = drvSc && drvSc.mode !== 'parked'; // đẩy lùi, đang lăn hoặc thử động cơ: ống lồng đã thu, cọc tiêu đã cất
      this.updatePbbExt(this.spot7Pbb, isDeparting ? 0.0 : 1.0);
      this.chocksGroup.visible = drvSc ? drvSc.chocksOn : true;
      this.conesGroup.visible = !isDeparting;
      this.tipRing.visible = false;
      this.playerVeh.visible = true;
      this.playerVeh.position.set(state.veh.x, 0, state.veh.z);
      this.playerVeh.rotation.y = Math.PI / 2 - state.veh.heading;

      const ud = this.playerVeh.userData || {};
      const isCab = state.camMode === 'gse_cab';
      if (ud.driverGroup) ud.driverGroup.visible = !isCab;
      if (ud.frontPivots) ud.frontPivots.forEach(p => { p.rotation.y = -(state.veh.steerAngle || 0); });
      if (ud.steerWheel) ud.steerWheel.rotation.z = -(state.veh.steerAngle || 0) * 3.2;
      if (ud.allWheels) ud.allWheels.forEach(w => { w.rotation.x += (state.veh.speed || 0) * 0.055; });
      if (ud.beaconHalo) ud.beaconHalo.visible = beaconBlink;
      if (ud.highMast) ud.highMast.visible = !isCab && state.ngoVehMode === 'high38';

      animateTractorDriver(this.playerVeh, {
        steerAngle: state.veh.steerAngle || 0,
        reversing: (state.veh.speed || 0) < -0.15,
        yubikoshiTimer: state.yubikoshi ? state.yubikoshi.timer : 0,
        yubikoshiDir: state.yubikoshi ? state.yubikoshi.dir : 'fwd',
        tSec
      });

      const isBackingMode = state.ngoDriveScenario === 'SC5' || state.ngoVehMode === 'backing' || (state.coupledDolly && state.coupledDolly.type === 'semi');
      if (this.backingBayGroup) {
        this.backingBayGroup.visible = state.ngoDriveScenario === 'SC5' || state.ngoVehMode === 'backing';
        if (this.backingBayGroup.visible && this.backingBayBorderMat) {
          const bk = state.backingStatus || {};
          this.backingBayBorderMat.color.setHex(bk.parked ? 0x22c55e : (bk.jackknife ? 0xef4444 : 0xfacc15));
        }
      }
      if (this.longSemiTrailer) {
        if (isBackingMode && Array.isArray(state.cartPoses) && state.cartPoses[0]) {
          this.longSemiTrailer.visible = true;
          this.longSemiTrailer.position.set(state.cartPoses[0].x, 0, state.cartPoses[0].z);
          this.longSemiTrailer.rotation.y = Math.PI / 2 - state.cartPoses[0].heading;
        } else {
          this.longSemiTrailer.visible = false;
        }
      }
      const activeDollyType = (state.coupledDolly && state.coupledDolly.type) || state.dollyType || 'ake';
      const showCarts = !isBackingMode && (state.ngoVehMode === 'towing' || Boolean(state.coupledDolly)) && Array.isArray(state.cartPoses);
      Object.entries(this.towedCartPools || {}).forEach(([dtKey, pool]) => {
        const usePool = showCarts && dtKey === activeDollyType;
        pool.forEach((cart, ci) => {
          const cp = state.cartPoses[ci];
          if (usePool && cp) {
            cart.visible = true;
            (cart.userData.cargo || []).forEach(m => { m.visible = state.dollyLoad !== 'empty'; });
            const visPhi = cp.heading + (cp.visualSway || 0);
            cart.position.set(cp.x, 0, cp.z);
            cart.rotation.y = Math.PI / 2 - visPhi;
            // Aim articulated drawbar directly at parent hitch H_i so tip never gaps or clips
            const piv = cart.userData && cart.userData.drawbarPivot;
            if (piv && cp.hx != null && cp.hz != null) {
              const pz = cart.userData.pivotZ || 0;
              const pvX = cp.x + Math.cos(visPhi) * pz;
              const pvZ = cp.z + Math.sin(visPhi) * pz;
              const barWorldHdg = Math.atan2(cp.hz - pvZ, cp.hx - pvX);
              let relYaw = visPhi - barWorldHdg;
              while (relYaw > Math.PI) relYaw -= Math.PI * 2;
              while (relYaw < -Math.PI) relYaw += Math.PI * 2;
              piv.rotation.y = relYaw;
            }
          } else {
            cart.visible = false;
          }
        });
      });

      // T12 G2 + Section 3: Render Parked Pool Dollies with real uld_dolly InstancedMesh (AKE/PMC with ULD near; 1 simple InstancedMesh > 400 m!)
      if (this.worldDollyGroup && Array.isArray(state.worldDollies)) {
        this.worldDollyGroup.visible = true;
        const camP = this.camera ? this.camera.position : { x: 0, z: 0 };
        const dm = this._poolDummy;
        let nAke = 0, nPmc = 0, nFar = 0, nEmpty = 0;
        let ringShown = false;
        const MAX_POOL_INST = 200;

        for (let wi = 0; wi < state.worldDollies.length; wi++) {
          const wd = state.worldDollies[wi];
          if (wd.coupled) continue;
          const isPmc = wd.type === 'pmc';
          const dw = isPmc ? 2.6 : 1.7;
          const dl = isPmc ? 2.1 : 1.7;
          const pitch = isPmc ? 3.9 : 3.5;
          const rotY = Math.PI / 2 - wd.heading;
          const fx = Math.cos(wd.heading), fz = Math.sin(wd.heading);
          const distCam = Math.hypot(wd.x - camP.x, wd.z - camP.z);
          const isFar = distCam > 400;

          for (let ui = 0; ui < (wd.count || 1); ui++) {
            const ux = wd.x - fx * ui * pitch;
            const uz = wd.z - fz * ui * pitch;
            if (isFar) {
              if (nFar < MAX_POOL_INST) {
                dm.position.set(ux, 0.36, uz);
                dm.rotation.set(0, rotY, 0);
                dm.scale.set(dw, 1, dl + 0.8);
                dm.updateMatrix();
                this._poolFarInst.setMatrixAt(nFar++, dm.matrix);
              }
            } else if (wd.empty && nEmpty < 12) {
              dm.position.set(ux, 0, uz);
              dm.rotation.set(0, rotY, 0);
              dm.scale.set(1, 1, 1);
              dm.updateMatrix();
              this._poolEmptyInst.setMatrixAt(nEmpty++, dm.matrix);
            } else if (isPmc && nPmc < MAX_POOL_INST) {
              dm.position.set(ux, 0, uz);
              dm.rotation.set(0, rotY, 0);
              dm.scale.set(1, 1, 1);
              dm.updateMatrix();
              this._poolPmcInst.setMatrixAt(nPmc++, dm.matrix);
            } else if (!isPmc && nAke < MAX_POOL_INST) {
              dm.position.set(ux, 0, uz);
              dm.rotation.set(0, rotY, 0);
              dm.scale.set(1, 1, 1);
              dm.updateMatrix();
              this._poolAkeInst.setMatrixAt(nAke++, dm.matrix);
            }
          }

          if (!ringShown && state.nearbyDolly && state.nearbyDolly.id === wd.id) {
            ringShown = true;
            this._poolHitchRing.visible = true;
            this._poolHitchRing.position.set(wd.x + fx * 2.2, 0.14, wd.z + fz * 2.2);
            const sc = 1.0 + Math.sin(tSec * 6) * 0.14;
            this._poolHitchRing.scale.set(sc, sc, 1);
          }
        }
        this._poolAkeInst.count = nAke;
        this._poolPmcInst.count = nPmc;
        this._poolFarInst.count = nFar;
        this._poolEmptyInst.count = nEmpty;
        this._poolEmptyInst.instanceMatrix.needsUpdate = true;
        this._poolAkeInst.instanceMatrix.needsUpdate = true;
        this._poolPmcInst.instanceMatrix.needsUpdate = true;
        this._poolFarInst.instanceMatrix.needsUpdate = true;
        if (!ringShown) this._poolHitchRing.visible = false;
      }

      // T12 Section 3 & G3: Distance LOD (> 450 m hides tiny Spot 7/14 GSE; > 600 m hides cones/chocks/marshaller)
      if (this.camera) {
        const dist7 = Math.hypot(this.camera.position.x - (-10), this.camera.position.z - 10);
        const showGse7 = dist7 < 450;
        const showNear7 = dist7 < 600;
        if (!showGse7) {
          [this.spot7Loader, this.spot7DollyTrain, this.spot7Belt, this.spot7BeltTractor, this.spot7Gpu, this.spot7Catering, this.spot7Hydrant, this.spot7Lav, this.spot7Water, this.spot7Tug].forEach(m => {
            if (m) m.visible = false;
          });
        }
        if (this.spot14Gse) {
          const dist14 = Math.hypot(this.camera.position.x - (-286), this.camera.position.z - (-310));
          this.spot14Gse.forEach(m => { if (m) m.visible = dist14 < 500; });
        }
        this._near7 = showNear7; // dùng lại sau khi xếp vị trí tổ mặt đất (bên dưới)
        this.chocksGroup.visible = showNear7 && this.chocksGroup.visible;
        this.conesGroup.visible = showNear7 && this.conesGroup.visible;
      }

      if (this.impactRing) {
        if ((state.impactFlash || 0) > 0.02) {
          this.impactRing.visible = true;
          this.impactRing.position.set(state.impactPos ? state.impactPos.x : state.veh.x, 0.3, state.impactPos ? state.impactPos.z : state.veh.z);
          const sc = 1 + (1 - state.impactFlash) * 2.4;
          this.impactRing.scale.set(sc, sc, 1);
          this.impactRing.material.opacity = state.impactFlash;
        } else {
          this.impactRing.visible = false;
        }
      }
      Object.values(this.fodMeshes).forEach(m => { m.visible = false; });
    }

    if (isFlight || isOps3d || this.compact) {
      Object.values(this.towedCartPools || {}).forEach(pool => pool.forEach(c => { c.visible = false; }));
      if (this.worldDollyGroup) this.worldDollyGroup.visible = false;
      if (this.longSemiTrailer) this.longSemiTrailer.visible = false;
      if (this.backingBayGroup) this.backingBayGroup.visible = false;
      if (this.impactRing) this.impactRing.visible = false;
    }

    // Dynamic Directional Shadow-Map Tracking across the entire 4.37km Island!
    const focusX = isFlight ? acPose.x : (state.subtab === 'drive' ? state.veh.x : NGO_STAND7_X);
    const focusZ = isFlight ? acPose.z : (state.subtab === 'drive' ? state.veh.z : 10);
    this.sunLight.target.position.set(focusX, 0, focusZ);
    this.sunLight.position.set(focusX + sunDirOff[0], sunDirOff[1], focusZ + sunDirOff[2]);

    const doorFlags = this._animateSpot7GseFleet(isFlight, isOps3d, state, flightPose, tSec);
    this._animateGroundCrewChoreography(isFlight, isOps3d, state, flightPose, acPose, tSec);
    if (state.subtab === 'drive' && this._near7 === false) {
      [this.crewMarshaller, this.crewWingL, this.crewWingR, this.crewHeadset].forEach(c => { c.visible = false; });
    }
    this._updateDriveGuides(state, tSec);

    // Apply physical knockback / tumble effects on collided crew & traffic vehicles
    if (state.hitEffects && !isFlight) {
      const actorMap = {
        tr_busE1: this.trafficActors.spineBusE1, tr_busE2: this.trafficActors.spineBusE2,
        tr_busW1: this.trafficActors.spineBusW1, tr_dollyE1: this.trafficActors.spineDollyE1,
        tr_dollyE2: this.trafficActors.spineDollyE2, tr_dollyW1: this.trafficActors.spineDollyW1,
        tr_dollyW2: this.trafficActors.spineDollyW2, tr_catE: this.trafficActors.spineCatE,
        tr_fuelW: this.trafficActors.spineFuelW, tr_behind1: this.trafficActors.behindDolly1,
        tr_behind2: this.trafficActors.behindTractor2, tr_patrol: this.trafficActors.perimPatrol,
        gse_loader: this.spot7Loader, gse_dolly: this.spot7DollyTrain,
        crew_marsh: this.crewMarshaller, crew_head: this.crewHeadset,
        crew_load: this.crewLoadmaster, crew_wingL: this.crewWingL, crew_wingR: this.crewWingR,
        crew_spot: this.driveSpotter
      };
      this._hitTouched = this._hitTouched || new Set();
      const live = new Set();
      Object.entries(state.hitEffects).forEach(([cid, eff]) => {
        const m = actorMap[cid];
        if (!m || !eff) return;
        live.add(cid); this._hitTouched.add(cid);
        const tt = eff.t || 0;
        const fly = Math.min(1, tt / 0.55);                 // 0.55 s throw / shove
        const ease = 1 - Math.pow(1 - fly, 3);
        const rec = eff.release != null ? Math.max(0, 1 - (tt - eff.release) / 1.6) : 1; // recovery after the incident is closed
        const k = ease * rec;
        m.position.x += eff.dx * k;
        m.position.z += eff.dz * k;
        if (eff.kind === 'person') {
          m.position.y = Math.sin(Math.PI * fly) * 0.9 * (1 - fly * 0.3) * rec;  // airborne arc
          m.rotation.x = (Math.PI / 2) * Math.min(1, tt / 0.7) * rec;          // ends lying on the apron
          m.rotation.y += (eff.spin || 0) * k;
        } else {
          m.rotation.y += eff.spin * k;
          const wob = Math.max(0, 1 - tt / 1.2);
          m.rotation.z = Math.sin(tSec * 26) * 0.09 * wob * rec;
          m.position.y = Math.abs(Math.sin(tSec * 26)) * 0.12 * wob * rec;
        }
      });
      // Restore anything whose effect just ended (crew/vehicles would otherwise stay tilted)
      this._hitTouched.forEach(cid => {
        if (live.has(cid)) return;
        const m = actorMap[cid];
        if (m) { m.rotation.x = 0; m.rotation.z = 0; m.position.y = 0; }
        this._hitTouched.delete(cid);
      });
    }

    const refOff = this.acRefOff || 0;
    this.activeAc.position.set(acPose.x + Math.cos(acPose.heading) * refOff, acPose.y, acPose.z + Math.sin(acPose.heading) * refOff);
    this.activeAc.rotation.order = 'YXZ';
    this.activeAc.rotation.y = Math.PI / 2 - acPose.heading;
    this.activeAc.rotation.x = -(acPose.pitch || 0);
    if (this.activeAc.userData.gearGroup) this.activeAc.userData.gearGroup.visible = acPose.y < 22;

    animateAircraft3D(this.activeAc, tSec, {
      dt: 0.016,
      beaconOn: acPose.beaconOn,
      strobeOn: acPose.beaconOn && strobeOn,
      cargoOpen: doorFlags.cargoOpen,
      galleyOpen: doorFlags.galleyOpen
    });
    const fanSpeed = acPose.beaconOn ? 0.38 : 0.025;
    if (this.activeAc.userData.fans) this.activeAc.userData.fans.forEach(f => { f.rotation.z += fanSpeed; });
    const lts = this.activeAc.userData.lights || {};
    if (lts.strobeL) lts.strobeL.visible = Boolean(acPose.beaconOn && strobeOn);
    if (lts.strobeR) lts.strobeR.visible = Boolean(acPose.beaconOn && strobeOn);
    if (lts.noseLight) lts.noseLight.visible = Boolean(acPose.beaconOn);

    const onGround = acPose.y < 1.5;
    const drvSc2 = state.ngoLiveAc || null;
    const blastShouldShow = onGround && (
      Boolean(drvSc2 && drvSc2.blastOn) ||
      Boolean(acPose.beaconOn) ||
      Boolean(state.blastActive)
    );
    if (this.activeBlastZone) {
      animateJetBlastZone3D(this.activeBlastZone, tSec, blastShouldShow);
    }

    // Camera Smooth Damping
    let targetCam;
    if (this.compact) {
      const ang = tSec * 0.22;
      const cS = Math.max(1, (this.spot7Layout ? this.spot7Layout.halfSpan : 18) / 18); // frame wide-bodies too
      targetCam = { pos: [NGO_STAND7_X + Math.cos(ang) * 34 * cS - 6, 12.5 * cS, 10 + Math.sin(ang) * 32 * cS], target: [NGO_STAND7_X, 3.8, 10 + (this.acRefOff || 0)], fov: 44, povKind: 'compact' };
    } else {
      const isBack = state.ngoDriveScenario === 'SC5' || state.ngoVehMode === 'backing';
      const camExtra = {
        driveZoom: state.driveZoom || 1.0,
        backingBay: isBack ? (state.backingBay || { cx: 218, cz: 26 }) : null,
        trailerPose: isBack && Array.isArray(state.cartPoses) && state.cartPoses[0] ? state.cartPoses[0] : state.veh
      };
      const L = this.spot7Layout;
      const spec = (this.activeAc && this.activeAc.userData.spec) || AIRCRAFT_3D_SPECS.A320;
      const sc = this.activeAcScale || 1;
      const crewPos = c => (c && c.visible ? [c.position.x, c.position.z] : null);
      camExtra.acInfo = { halfL: spec.lengthM * 0.5 * sc, cockpitY: (spec.bellyClearanceM + spec.fuseRadius * 1.45) * sc, refOff: this.acRefOff || 0 };
      camExtra.noseZ = L ? L.noseZ : 29;
      camExtra.cargoDoor = L ? [L.loader.x + 4.0, Math.max(1.6, L.cargoSill), L.loader.z] : null;
      // Belt-loader driver seat (outboard of the belt, facing the bulk/cargo door) — the GSE cab POV during a turnaround
      camExtra.beltCab = L ? { pos: [L.belt.x - 5.2, 2.15, L.belt.z - 1.2], target: [L.belt.x + 3.6, Math.max(1.4, L.cargoSill * 0.8), L.belt.z + 0.4] } : null;
      camExtra.crew = {
        marshaller: crewPos(this.crewMarshaller),
        headset: crewPos(this.crewHeadset),
        loadmaster: crewPos(this.crewLoadmaster)
      };
      camExtra.freeCam = state.freeCam || null;
      camExtra.aspect = W / H;
      targetCam = computeViewpointCamera(state.camMode, isFlight, flightPose, state.veh, state.cam, state.flightPhaseIdx, camExtra);
    }

    // ---- Camera rig: time-based damping + short eased cut between viewpoints (no fly-through) ----
    const nowMs = now || performance.now();
    const dt = this._lastCamMs ? Math.min(0.1, Math.max(0.001, (nowMs - this._lastCamMs) / 1000)) : 0.016;
    this._lastCamMs = nowMs;
    // Ease orbit FOV smoothly from previous viewpoint FOV to 48° over 0.6s (zero FOV snap on drag start)
    if (state.camMode === 'orbit' && state.cam && state.cam.fovFrom != null && state.cam.fovBlendT < 0.6) {
      state.cam.fovBlendT = Math.min(0.6, state.cam.fovBlendT + dt);
      const u0 = state.cam.fovBlendT / 0.6;
      const u = u0 * u0 * (3 - 2 * u0);
      state.cam.fov = state.cam.fovFrom + (48 - state.cam.fovFrom) * u;
      targetCam.fov = state.cam.fov;
    }
    const tp = targetCam.pos, tt = targetCam.target;
    tp[1] = Math.max(1.3, tp[1]); // never below eye height / ground
    const modeKey = `${state.camMode}|${state.subtab}`;
    const isCrewPov = targetCam.povKind === 'marshaller' || targetCam.povKind === 'headset' || targetCam.povKind === 'loadmaster';
    if (!this.smoothCam || state.dragging) {
      this.smoothCam = { pos: [...tp], target: [...tt], fov: targetCam.fov };
      this._camTrans = null;
    } else if (modeKey !== this._camModeKey) {
      const jump = Math.hypot(tp[0] - this.smoothCam.pos[0], tp[1] - this.smoothCam.pos[1], tp[2] - this.smoothCam.pos[2]);
      // Far jumps (e.g. island overview → marshaller) cut instantly; near ones blend in 0.6s
      this._camTrans = jump > 450 ? null : { from: { pos: [...this.smoothCam.pos], target: [...this.smoothCam.target], fov: this.smoothCam.fov }, t: 0, dur: 0.6 };
      if (!this._camTrans) this.smoothCam = { pos: [...tp], target: [...tt], fov: targetCam.fov };
    } else if (isCrewPov && !this._camTrans && this._lastTargetPos) {
      // Smooth 0.6s glide when attached crew member repositions > 3m between turnaround phases
      const crewJump = Math.hypot(tp[0] - this._lastTargetPos[0], tp[1] - this._lastTargetPos[1], tp[2] - this._lastTargetPos[2]);
      if (crewJump > 3.0) {
        this._camTrans = { from: { pos: [...this.smoothCam.pos], target: [...this.smoothCam.target], fov: this.smoothCam.fov }, t: 0, dur: 0.6 };
      }
    }
    this._camModeKey = modeKey;
    this._lastTargetPos = [...tp];
    if (this._camTrans) {
      const tr = this._camTrans;
      tr.t += dt;
      const u0 = Math.min(1, tr.t / tr.dur);
      const u = u0 * u0 * (3 - 2 * u0);
      for (let i = 0; i < 3; i++) {
        this.smoothCam.pos[i] = tr.from.pos[i] + (tp[i] - tr.from.pos[i]) * u;
        this.smoothCam.target[i] = tr.from.target[i] + (tt[i] - tr.from.target[i]) * u;
      }
      this.smoothCam.fov = tr.from.fov + (targetCam.fov - tr.from.fov) * u;
      if (u0 >= 1) this._camTrans = null;
    } else if (!state.dragging) {
      // Attached first-person views are rigid; follow / overview cameras ease gently
      const pk = targetCam.povKind;
      const rate = (pk === 'pilot' || pk === 'gse_cab' || pk === 'headset' || pk === 'marshaller' || pk === 'loadmaster') ? 16
        : (pk === 'orbit' ? 12 : (pk === 'flight_follow' || pk === 'chase' || pk === 'backing' ? 4.5 : 6));
      const k = 1 - Math.exp(-rate * dt);
      for (let i = 0; i < 3; i++) {
        this.smoothCam.pos[i] += (tp[i] - this.smoothCam.pos[i]) * k;
        this.smoothCam.target[i] += (tt[i] - this.smoothCam.target[i]) * Math.min(1, k * 1.6);
      }
      this.smoothCam.fov += (targetCam.fov - this.smoothCam.fov) * k;
    }

    this.camera.fov = this.smoothCam.fov;
    this.camera.near = targetCam.povKind === 'gse_cab' ? 0.14 : Math.max(1.2, Math.min(28, this.smoothCam.pos[1] * 0.014));
    this.camera.updateProjectionMatrix();
    const shk = state.camShake || 0;
    const sx = shk > 0.01 ? (Math.random() - 0.5) * shk * 1.4 : 0;
    const sy = shk > 0.01 ? (Math.random() - 0.5) * shk * 1.1 : 0;
    this.camera.position.set(this.smoothCam.pos[0] + sx, this.smoothCam.pos[1] + sy, this.smoothCam.pos[2]);
    this.camera.lookAt(...this.smoothCam.target);
    if (this.skyMesh) this.skyMesh.position.set(this.camera.position.x, 0, this.camera.position.z);

    // First-person crew POV: hide that crew member's own body/arms so they never block the lens
    const povOwner = { marshaller: this.crewMarshaller, headset: this.crewHeadset, loadmaster: this.crewLoadmaster }[targetCam.povKind];
    const hideOwner = Boolean(povOwner && povOwner.visible);
    if (hideOwner) povOwner.visible = false;

    // Render live left & right Rear-View Mirrors when in TT Driver Cab (gse_cab)
    // Mirrors re-render every 3rd frame (2 extra scene passes are expensive on phones)
    this._mirrorTick = ((this._mirrorTick || 0) + 1) % 3;
    if (targetCam.povKind === 'gse_cab' && state.subtab === 'drive' && !this.compact && this.mirrorRT_L && this.playerVeh && this._mirrorTick === 0) {
      const ud = this.playerVeh.userData || {};
      const vh = state.veh.heading || 0;
      const vch = Math.cos(vh), vsh = Math.sin(vh);
      const toW = (lx, ly, lz) => [state.veh.x + lz * vch + lx * vsh, ly, state.veh.z + lz * vsh - lx * vch];
      const wasVis = this.playerVeh.visible;
      this.playerVeh.visible = false; // avoid mirror housing occluding its own camera

      const pL = toW(0.88, 1.56, 0.26), tL = toW(1.55, 1.05, -24.0);
      this.mirrorCamL.position.set(pL[0], pL[1], pL[2]);
      this.mirrorCamL.lookAt(tL[0], tL[1], tL[2]);
      this.renderer.setRenderTarget(this.mirrorRT_L);
      this.renderer.render(this.scene, this.mirrorCamL);

      const pR = toW(-0.88, 1.56, 0.26), tR = toW(-1.55, 1.05, -24.0);
      this.mirrorCamR.position.set(pR[0], pR[1], pR[2]);
      this.mirrorCamR.lookAt(tR[0], tR[1], tR[2]);
      this.renderer.setRenderTarget(this.mirrorRT_R);
      this.renderer.render(this.scene, this.mirrorCamR);

      this.renderer.setRenderTarget(null);
      this.playerVeh.visible = wasVis;
      if (ud.mirrorFaceL && ud.mirrorFaceL.material.map !== this.mirrorRT_L.texture) {
        ud.mirrorFaceL.material.map = this.mirrorRT_L.texture;
        ud.mirrorFaceL.material.color.setHex(0xffffff);
        ud.mirrorFaceL.material.needsUpdate = true;
      }
      if (ud.mirrorFaceR && ud.mirrorFaceR.material.map !== this.mirrorRT_R.texture) {
        ud.mirrorFaceR.material.map = this.mirrorRT_R.texture;
        ud.mirrorFaceR.material.color.setHex(0xffffff);
        ud.mirrorFaceR.material.needsUpdate = true;
      }
    }

    if (this.composer && state.gfxQuality !== 'low') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    if (typeof window !== 'undefined' && window.__a3dDiag && this.renderer && this.renderer.info) {
      window.__a3dDiag.drawCalls = this.renderer.info.render.calls;
      window.__a3dDiag.triangles = this.renderer.info.render.triangles;
      this._fpsFrames = (this._fpsFrames || 0) + 1;
      if (!this._fpsT0) this._fpsT0 = now;
      if (now - this._fpsT0 >= 1000) {
        window.__a3dDiag.fps = Math.round((this._fpsFrames * 1000) / (now - this._fpsT0));
        this._fpsFrames = 0;
        this._fpsT0 = now;
      }
    }
    if (hideOwner) povOwner.visible = true;

    if (this.hudCanvas && !this.compact) {
      this.renderHudOverlay(state, W, H, dpr, targetCam.povKind, flightPose, now);
    }
  }

  projectToScreen(pt, W, H) {
    const v = new THREE.Vector3(pt[0], pt[1], pt[2]).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * W, y: (0.5 - v.y * 0.5) * H };
  }

  renderHudOverlay(state, W, H, dpr, povKind, flightPose, now) {
    const ctx = this.hudCanvas.getContext('2d');
    if (this.hudCanvas.width !== Math.round(W * dpr) || this.hudCanvas.height !== Math.round(H * dpr)) {
      this.hudCanvas.width = Math.round(W * dpr);
      this.hudCanvas.height = Math.round(H * dpr);
    }
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const tSec = (now || 0) * 0.001;
    if (state.weather === 'rain' || state.weather === 'snow') {
      const cnt = state.gfxQuality === 'low' ? 35 : (state.gfxQuality === 'med' ? 75 : 130);
      if (state.weather === 'rain') {
        ctx.strokeStyle = 'rgba(186,230,253,0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i < cnt; i++) {
          const rx = ((i * 97 + tSec * 150) % (W + 40)) - 20;
          const ry = ((i * 53 + tSec * 720) % (H + 30)) - 15;
          ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 14);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(248,250,252,0.85)';
        for (let i = 0; i < cnt; i++) {
          const sx = (i * 89 + Math.sin(tSec + i) * 24 + W) % W;
          const sy = (i * 61 + tSec * (55 + (i % 4) * 18)) % H;
          ctx.beginPath(); ctx.arc(sx, sy, 1.5 + (i % 3) * 0.8, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    const placed = [];
    const drawTag = (pt, text, bg, fg = '#FFF', priority = 1) => {
      if (state.labelMode === 'min' && priority < 2) return;
      if (state.labelMode === 'smart' && priority < 1) return;
      const p = this.projectToScreen(pt, W, H);
      if (!p || p.x < -30 || p.x > W + 30 || p.y < 44 || p.y > H - 46) return;
      ctx.font = '600 11px "Be Vietnam Pro", "Hiragino Sans", "Noto Sans JP", -apple-system, sans-serif';
      const tw = ctx.measureText(text).width + 12;
      const th = 20;
      let rx = p.x - tw / 2, ry = p.y - th / 2;
      const hit = (x1, y1) => placed.some(r => !(x1 + tw + 4 < r.x || x1 > r.x + r.w + 4 || y1 + th + 3 < r.y || y1 > r.y + r.h + 3));
      if (hit(rx, ry)) {
        if (priority >= 2 && !hit(rx, ry - 22)) ry -= 22;
        else if (priority < 2) return;
      }
      placed.push({ x: rx, y: ry, w: tw, h: th });
      ctx.fillStyle = bg;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(rx, ry, tw, th, 4); else ctx.fillRect(rx, ry, tw, th);
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, rx + tw / 2, ry + th / 2);
    };

    const ap = A3D_AIRPORTS[state.airportId] || A3D_AIRPORTS.NGO;
    const lang = state.lang || 'ja';
    if (state.subtab === 'ops3d') {
      state.handsOn.fods.filter(f => !f.cleared).forEach(f => {
        drawTag([f.x, 1.8, f.z], `⚠ FOD ${f.id}`, 'rgba(225,29,72,0.95)', '#FEF08A', 2);
      });
      drawTag([this.spot7Layout ? this.spot7Layout.doorL1.x + 8 : 10, 6.2, this.spot7Layout ? this.spot7Layout.doorL1.z : 21.5], lang === 'ja' ? 'タップ：PBB' : (lang === 'en' ? 'Tap: PBB' : 'Chạm: PBB'), 'rgba(14,116,144,0.88)', '#FFF', 1);
      drawTag([this.spot7Loader.position.x, 4.5, this.spot7Loader.position.z], lang === 'ja' ? 'タップ：ハイリフトローダー' : (lang === 'en' ? 'Tap: high-lift loader' : 'Chạm: xe nâng High-Loader'), 'rgba(14,116,144,0.88)', '#FFF', 1);
    } else if (state.subtab === 'flight' && flightPose) {
      const ph = A3D_FLIGHT_PHASES[state.flightPhaseIdx];
      const phTag = lang === 'ja' ? ph.tagJa : (lang === 'en' ? (ph.tagEn || ph.id.toUpperCase()) : ph.tagVi);
      if (povKind !== 'pilot') {
        drawTag([flightPose.ac.x, flightPose.ac.y + 12.8, flightPose.ac.z], `✈ ${state.fleetAircraftId} (${ap.id} Spot 7) · ${phTag}`, 'rgba(14,116,144,0.92)', '#FFF', 2);
      }
      // Pin each role label onto the nearest real 3D crew member (greedy, ≤ 18m) so labels never float in empty space
      const meshes = [this.crewMarshaller, this.crewWingL, this.crewWingR, this.crewHeadset, this.crewLoadmaster, this.crewFueler]
        .filter(m => m && m.visible).map(m => ({ x: m.position.x, z: m.position.z, used: false }));
      (flightPose.crew || []).forEach(cr => {
        const lbl = lang === 'ja' ? cr.labelJa : (lang === 'en' ? (cr.labelEn || cr.labelVi) : cr.labelVi);
        let best = null, bestD = 18;
        meshes.forEach(m => { const d = Math.hypot(m.x - cr.x, m.z - cr.z); if (!m.used && d < bestD) { bestD = d; best = m; } });
        if (!best) return; // no crew member there → no orphan label
        best.used = true;
        drawTag([best.x, 3.2, best.z], `🦺 ${lbl}`, cr.pin ? 'rgba(220,38,38,0.94)' : 'rgba(15,23,42,0.86)', cr.pin ? '#FEF08A' : '#E2E8F0', cr.pin ? 2 : 1);
      });
    }
    // Ground-level views (pilot, cab, crew POVs, behind-marshaller) skip far-away landmark tags so nothing covers the aircraft
    if (!['pilot', 'gse_cab', 'marshaller', 'marshal_rear', 'headset', 'loadmaster'].includes(povKind)) {
      const bMid = rx => { const b = NGO_BUILDINGS.find(it => rx.test(it.id)); return b ? [(b.x1 + b.x2) * 0.5, (b.z1 + b.z2) * 0.5] : null; };
      drawTag([NGO_FRAME.RWY_X, 4.5, NGO_FRAME.RWY_Z], `${ap.id} RWY ${ap.rwy} (3,500m × 60m)`, 'rgba(185,28,28,0.90)', '#FFF', 2);
      const twrM = bMid(/^ATC Tower/); if (twrM) drawTag([twrM[0], 92, twrM[1]], `${ap.twr} (86.75m)`, 'rgba(15,23,42,0.88)', '#FFF', 1);
      const pierM = bMid(/^T1 Centre Pier/); if (pierM) drawTag([pierM[0], 21, pierM[1]], 'CENTER PIER · SKY DECK (#9–#17)', 'rgba(27,79,156,0.90)', '#FFF', 1);
      const t2M = bMid(/^T2 \(/); if (t2M) drawTag([t2M[0], 18, t2M[1]], 'T2 LCC (#71–#80)', 'rgba(2,132,199,0.88)', '#FFF', 1);
      const fodM = bMid(/^Flight of Dreams/); if (fodM) drawTag([fodM[0], 24, fodM[1]], 'FLIGHT OF DREAMS', 'rgba(15,23,42,0.88)', '#FDE68A', 1);
      const cgoM = bMid(/^Int'l Cargo Terminal 1/); if (cgoM) drawTag([cgoM[0], 20, cgoM[1]], 'CARGO (#101–#119)', 'rgba(71,85,105,0.88)', '#FFF', 1);
      const firM = bMid(/^Airport Fire Station/); if (firM) drawTag([firM[0], 15, firM[1]], 'ARFF FIRE STATION', 'rgba(185,28,28,0.88)', '#FFF', 1);
      // Official J08 2022 Taxilane & Taxiway signs (T09 A5)
      [
        ['D-TAXILANE', 160, -111], ['E-TAXILANE', -820, -111],
        ['D5', -46, -260], ['D6', 42, -260], ['D7', 352, -260],
        ['E6', -405, -260], ['E5', -492, -260], ['E4', -791, -260], ['E3', -1091, -260], ['E2', -1365, -260],
        ['TWY A', -200, -560], ['TWY B', -200, -484], ['エプロン誘導路', -200, -408], ['TWY C', 950, -395],
        ['P (T2)', -1300, 30], ['J-TAXILANE', -1180, 200], ['N-TAXILANE', 1790, -267]
      ].forEach(([lbl, tx, tz]) => drawTag([tx, 2.2, tz], lbl, 'rgba(15,23,42,0.84)', '#FACC15', 1));
      drawTag([-320, 7.5, NGO_FRAME.RWY_Z - 105], state.ilsRedOn ? 'ILS RED: NO ENTRY' : 'ILS ZONE (40km/h)', state.ilsRedOn ? 'rgba(220,38,38,0.92)' : 'rgba(37,99,235,0.86)', '#FFF', 1);
    }

    if (state.subtab === 'drive') {
      const sp = state.drive && state.drive.spotter;
      if (sp) {
        const txt = sp.stop
          ? (lang === 'ja' ? '🛑 地上監視員：停止' : (lang === 'en' ? '🛑 Ground marshal: STOP' : '🛑 Giám sát viên: DỪNG'))
          : (lang === 'ja' ? '✅ 地上監視員：進行よし' : (lang === 'en' ? '✅ Ground marshal: GO' : '✅ Giám sát viên: ĐI'));
        drawTag([sp.x, 3.4, sp.z], txt, sp.stop ? 'rgba(220,38,38,0.96)' : 'rgba(5,150,105,0.96)', '#FFFFFF', 3);
      }
      if (state.yubikoshi && state.yubikoshi.timer > 0) {
        const yTxt = lang === 'ja' ? state.yubikoshi.labelJa : (lang === 'en' ? state.yubikoshi.labelEn : state.yubikoshi.labelVi);
        drawTag([state.veh.x, 3.35, state.veh.z], `👉 ${yTxt}`, 'rgba(16,185,129,0.96)', '#FFFFFF', 2);
      }
      if (state.nearbyDolly && !state.coupledDolly) {
        const dtInfo = DOLLY_TYPES[state.nearbyDolly.type] || DOLLY_TYPES.ake;
        const dName = lang === 'ja' ? dtInfo.nameJa : (lang === 'en' ? dtInfo.nameEn : dtInfo.nameVi);
        drawTag([state.nearbyDolly.x, 2.75, state.nearbyDolly.z], `[C] 🔗 ${dName} ×${state.nearbyDolly.count}`, 'rgba(37,99,235,0.94)', '#FEF08A', 2);
      }
    }

    if ((state.impactFlash || 0) > 0.02) {
      const grd = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.15, W * 0.5, H * 0.5, W * 0.65);
      grd.addColorStop(0, 'rgba(220,38,38,0)');
      grd.addColorStop(1, `rgba(220,38,38,${(state.impactFlash * 0.68).toFixed(2)})`);
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, W, H);
    }

    if (povKind === 'gse_cab' && state.subtab === 'drive') {
      const steerDeg = Math.round(((state.veh && state.veh.steerAngle) || 0) * 180 / Math.PI);
      const swayPct = Math.round(Math.min(100, (state.swayIntensity || 0) * 100));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(W * 0.5 - 175, H - 38, 350, 24);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`◀ MIRROR L | CAB STEER ${steerDeg >= 0 ? '+' : ''}${steerDeg}° | SWAY ${swayPct}% | MIRROR R ▶`, W * 0.5, H - 22);
    }

    if (povKind === 'pilot') {
      ctx.strokeStyle = 'rgba(56, 232, 176, 0.84)';
      ctx.lineWidth = 1.6;
      const cy = H * 0.45;
      ctx.beginPath();
      ctx.moveTo(W * 0.36, cy); ctx.lineTo(W * 0.46, cy);
      ctx.moveTo(W * 0.54, cy); ctx.lineTo(W * 0.64, cy);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(W * 0.5, cy, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#38E8B0'; ctx.font = '700 11.5px monospace'; ctx.textAlign = 'center';
      ctx.fillText(`THREE.JS 1:1 HUD · ${state.fleetAircraftId} · ${ap.id} RWY ${ap.rwy} (3,500m)`, W * 0.5, H * 0.86);
    }

    ctx.restore();
  }

  dispose() {
    this.disposed = true;
    this.canvas.removeEventListener('click', this._onPointerDown);
    this.canvas.removeEventListener('mousemove', this._onPointerMove);
    this.renderer.dispose();
  }
}
