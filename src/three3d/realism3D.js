// Shared "photo-real" helpers for both 3D scenes (Sân bay 3D NGO + Turnaround 5 sân bay).
// Everything here is procedural (Canvas / shader math) → 0 network, works in the offline single file.
//
//  • makeApronConcreteTexture()  – 40 m × 40 m tile of 5 m PCC slabs: per-slab tone, aggregate, joint
//                                  sealant, hairline cracks, oil drips. Use with setWorldRepeat().
//  • makeAsphaltTexture()        – taxiway / service-road asphalt with aggregate + rubber.
//  • applyGroundWeathering(mat)  – world-space macro variation (no visible tiling over 100s of metres):
//                                  weathered patches, rubber darkening, damp spots. Pure shader math.
//  • makeWaterNormalTexture()    – tiling wave normal map for Ise Bay (scrolled each frame).
//  • createContactShadow(w, l)   – soft ambient-occlusion blob that "grounds" aircraft / GSE / crew
//                                  (real cars and aircraft are never lit underneath).
//  • ensureContactShadows(root)  – adds blobs once to every GSE / aircraft / crew group under root.
//  • buildRidgeSilhouettes(...)  – hazy layered mountain ridges (Suzuka range across Ise Bay) instead
//                                  of flat cones; colours blend into the sky horizon (aerial perspective).
import * as THREE from 'three';

// ---------- deterministic noise helpers (same image every run) ----------
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// ---------- concrete apron ----------
// One texture tile = 40 m × 40 m = 8 × 8 slabs of 5 m (typical airport PCC slab size).
export const APRON_TILE_M = 40;

export function makeApronConcreteTexture(opts = {}) {
  const S = opts.size || 1024;
  const slabs = 8;
  const px = S / slabs;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const r = rng(opts.seed || 1234567);
  const base = opts.base || [186, 189, 189]; // weathered light-grey PCC (slightly warm)

  // 1. per-slab tone (real slabs are poured at different times → visibly different greys)
  for (let j = 0; j < slabs; j++) {
    for (let i = 0; i < slabs; i++) {
      const v = (r() - 0.5) * 16;
      const warm = (r() - 0.5) * 5;
      ctx.fillStyle = `rgb(${Math.round(base[0] + v + warm)},${Math.round(base[1] + v)},${Math.round(base[2] + v - warm)})`;
      ctx.fillRect(i * px, j * px, px, px);
      // soft trowel / cure mottling inside the slab
      for (let k = 0; k < 6; k++) {
        const gx = i * px + r() * px, gy = j * px + r() * px, gr = px * (0.25 + r() * 0.45);
        const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
        const a = 0.035 + r() * 0.05;
        const dark = r() < 0.55;
        g.addColorStop(0, dark ? `rgba(70,70,66,${a})` : `rgba(235,235,228,${a})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.save();
        ctx.beginPath(); ctx.rect(i * px, j * px, px, px); ctx.clip();
        ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
        ctx.restore();
      }
    }
  }
  // 2. fine aggregate speckle
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let p = 0; p < d.length; p += 4) {
    const n = (r() - 0.5) * 18 + (r() < 0.012 ? -28 : 0) + (r() < 0.01 ? 20 : 0);
    d[p] = Math.max(0, Math.min(255, d[p] + n));
    d[p + 1] = Math.max(0, Math.min(255, d[p + 1] + n));
    d[p + 2] = Math.max(0, Math.min(255, d[p + 2] + n * 0.95));
  }
  ctx.putImageData(img, 0, 0);
  // 3. hairline cracks (a few slabs only)
  ctx.lineCap = 'round';
  for (let k = 0; k < 9; k++) {
    let x = r() * S, y = r() * S;
    ctx.strokeStyle = `rgba(60,60,58,${0.22 + r() * 0.2})`;
    ctx.lineWidth = 0.8 + r() * 0.6;
    ctx.beginPath(); ctx.moveTo(x, y);
    const ang = r() * Math.PI * 2;
    for (let s = 0; s < 7; s++) {
      x += Math.cos(ang + (r() - 0.5) * 1.2) * px * 0.12;
      y += Math.sin(ang + (r() - 0.5) * 1.2) * px * 0.12;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // 4. oil / hydraulic drips (small dark stains)
  for (let k = 0; k < 14; k++) {
    const gx = r() * S, gy = r() * S, gr = 3 + r() * 10;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    g.addColorStop(0, `rgba(38,36,34,${0.25 + r() * 0.25})`);
    g.addColorStop(1, 'rgba(38,36,34,0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }
  // 5. joint sealant (dark, ~2 cm) with a lighter chipped arris on each side
  for (let i = 0; i <= slabs; i++) {
    const p = Math.round(i * px);
    ctx.fillStyle = 'rgba(214,214,208,0.55)';
    ctx.fillRect(p - 2, 0, 4, S); ctx.fillRect(0, p - 2, S, 4);
    ctx.fillStyle = 'rgba(56,57,58,0.62)';
    ctx.fillRect(p - 1, 0, 2, S); ctx.fillRect(0, p - 1, S, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// Asphalt (taxiways, GSE roads). Darker, finer, a little rubber.
export function makeAsphaltTexture(opts = {}) {
  const S = opts.size || 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const r = rng(opts.seed || 98765);
  const b = opts.base || [74, 76, 80];
  ctx.fillStyle = `rgb(${b[0]},${b[1]},${b[2]})`;
  ctx.fillRect(0, 0, S, S);
  for (let k = 0; k < 22; k++) {
    const gx = r() * S, gy = r() * S, gr = S * (0.08 + r() * 0.2);
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    const a = 0.05 + r() * 0.06;
    g.addColorStop(0, r() < 0.6 ? `rgba(30,30,32,${a})` : `rgba(140,140,140,${a})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let p = 0; p < d.length; p += 4) {
    const n = (r() - 0.5) * 26 + (r() < 0.03 ? 26 : 0);
    d[p] = Math.max(0, Math.min(255, d[p] + n));
    d[p + 1] = Math.max(0, Math.min(255, d[p + 1] + n));
    d[p + 2] = Math.max(0, Math.min(255, d[p + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// Make the texture repeat by real metres on a plane of size w × d (one tile = tileM metres).
export function setWorldRepeat(tex, w, d, tileM = APRON_TILE_M) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.repeat.set(w / tileM, d / tileM);
  return t;
}

// ---------- world-space weathering (breaks tiling, adds rubber/damp patches) ----------
const NOISE_GLSL = `
float rlHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rlNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rlHash(i), rlHash(i + vec2(1.0, 0.0)), u.x), mix(rlHash(i + vec2(0.0, 1.0)), rlHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float rlFbm(vec2 p) { float a = 0.5; float s = 0.0; for (int k = 0; k < 4; k++) { s += a * rlNoise(p); p *= 2.03; a *= 0.5; } return s; }
`;

export function applyGroundWeathering(mat, opts = {}) {
  const strength = opts.strength ?? 1.0;
  const scale = opts.scale ?? 0.012; // 1 / metres  (≈ 80 m blotches)
  const tag = opts.tag || 'ground';
  const prev = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => `rl_weather_${tag}_${strength}_${scale}`;
  mat.userData.weatherWet = { value: 0 };
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uRlWet = mat.userData.weatherWet;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRlWorld;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRlWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRlWorld;\nuniform float uRlWet;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 wp = vRlWorld.xz;
          float big = rlFbm(wp * ${scale.toFixed(5)});
          float mid = rlFbm(wp * ${(scale * 4.0).toFixed(5)} + 17.3);
          float tone = 1.0 + ((big - 0.5) * 0.16 + (mid - 0.5) * 0.08) * ${strength.toFixed(3)};
          // darker weathered blotches (rubber, fuel, dirt)
          float blot = smoothstep(0.58, 0.78, rlFbm(wp * ${(scale * 2.2).toFixed(5)} + 41.0));
          tone *= 1.0 - blot * 0.12 * ${strength.toFixed(3)};
          diffuseColor.rgb *= tone;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, uRlWet * (0.55 + 0.45 * big));
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        {
          float n2 = rlFbm(vRlWorld.xz * ${(scale * 3.0).toFixed(5)} + 7.0);
          roughnessFactor = clamp(roughnessFactor + (n2 - 0.5) * 0.12, 0.04, 1.0);
          roughnessFactor = mix(roughnessFactor, 0.12 + n2 * 0.18, uRlWet);
        }`);
  };
  mat.needsUpdate = true;
  return mat;
}

// ---------- water ----------
export function makeWaterNormalTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  // sum of tileable sine waves → height, then finite-difference normal
  const waves = [];
  const r = rng(424242);
  for (let k = 0; k < 9; k++) {
    const fx = Math.round((r() * 2 - 1) * (2 + k * 1.6));
    const fy = Math.round((r() * 2 - 1) * (2 + k * 1.6)) || 1;
    waves.push({ fx, fy, a: 1 / (1 + k * 0.85), ph: r() * Math.PI * 2 });
  }
  const h = (x, y) => {
    let s = 0;
    for (const w of waves) s += w.a * Math.sin(((x * w.fx + y * w.fy) / size) * Math.PI * 2 + w.ph);
    return s;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = h(x + 1, y) - h(x - 1, y);
      const dy = h(x, y + 1) - h(x, y - 1);
      let nx = -dx * 0.55, ny = -dy * 0.55, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const p = (y * size + x) * 4;
      d[p] = Math.round((nx * 0.5 + 0.5) * 255);
      d[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createSeaMaterial(colorHex, opts = {}) {
  const normalMap = makeWaterNormalTexture(256);
  normalMap.repeat.set(opts.repeat || 420, opts.repeat || 420);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: opts.roughness ?? 0.32,
    metalness: 0.0,
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    envMapIntensity: opts.envMapIntensity ?? 1.15
  });
  mat.userData.scrollWater = dt => {
    normalMap.offset.x = (normalMap.offset.x + dt * 0.012) % 1;
    normalMap.offset.y = (normalMap.offset.y + dt * 0.007) % 1;
  };
  return mat;
}

// ---------- contact shadows (cheap ambient occlusion) ----------
let _blobTexRound = null;
let _blobTexRect = null;

function makeBlobTexture(rect) {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1;
      let dist;
      if (rect) {
        // rounded-rectangle distance (footprint of a vehicle), soft edge
        const qx = Math.abs(u) - 0.62, qy = Math.abs(v) - 0.62;
        dist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) / 0.38 + Math.min(Math.max(qx, qy), 0) * 0.4;
      } else {
        dist = Math.hypot(u, v);
      }
      const a = Math.max(0, Math.min(1, 1 - dist));
      const p = (y * S + x) * 4;
      d[p] = d[p + 1] = d[p + 2] = 0;
      d[p + 3] = Math.round(255 * a * a * (3 - 2 * a));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

const _blobMats = new Map();
function blobMaterial(rect, opacity) {
  const key = `${rect ? 'r' : 'o'}_${opacity.toFixed(2)}`;
  if (_blobMats.has(key)) return _blobMats.get(key);
  if (rect && !_blobTexRect) _blobTexRect = makeBlobTexture(true);
  if (!rect && !_blobTexRound) _blobTexRound = makeBlobTexture(false);
  const m = new THREE.MeshBasicMaterial({
    map: rect ? _blobTexRect : _blobTexRound,
    color: 0x000000,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6
  });
  _blobMats.set(key, m);
  return m;
}

const _blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** Soft AO blob, w (x) × l (z) metres, lying on local y = 0. */
export function createContactShadow(w, l, opts = {}) {
  const rect = opts.rect !== false;
  const mat = opts.uniqueMaterial ? blobMaterial(rect, opts.opacity ?? 0.5).clone() : blobMaterial(rect, opts.opacity ?? 0.5);
  const m = new THREE.Mesh(_blobGeo, mat);
  m.scale.set(w, 1, l);
  m.position.y = opts.y ?? 0.03;
  m.renderOrder = 1;
  m.castShadow = false;
  m.receiveShadow = false;
  m.raycast = () => {};
  m.userData.contactShadow = true;
  m.name = 'contactShadow';
  return m;
}

const _tmpBox = new THREE.Box3();
const _inv = new THREE.Matrix4();
const _rel = new THREE.Matrix4();

// Footprint (local x/z extent and min y) of a group, ignoring helpers / hidden parts / other blobs.
function localFootprint(root) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const box = new THREE.Box3();
  root.traverse(o => {
    if (!o.isMesh || !o.geometry || o.userData.contactShadow || o.material?.transparent) return;
    let cur = o; let hidden = false;
    while (cur && cur !== root) { if (cur.visible === false) { hidden = true; break; } cur = cur.parent; }
    if (hidden) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    _rel.multiplyMatrices(_inv, o.matrixWorld);
    _tmpBox.copy(o.geometry.boundingBox).applyMatrix4(_rel);
    box.union(_tmpBox);
  });
  return box.isEmpty() ? null : box;
}

const _done = new WeakSet();
const GSE_KINDS = new Set(['stairs', 'catering', 'cabinClean', 'highloader', 'lowloader', 'mdl', 'belt', 'fuel', 'gpu', 'lav', 'water',
  'tug', 'dolly_train', 'uld_dolly', 'tractor', 'ramp_bus', 'patrol_suv', 'deice', 'forklift', 'cargo_truck', 'semi', 'pushback', 'acu', 'asu']);

/** Adds one soft AO blob to a GSE vehicle group (call once; safe to call again). */
export function addVehicleContactShadow(g, opacity = 0.55) {
  if (!g || _done.has(g)) return null;
  _done.add(g);
  const b = localFootprint(g);
  if (!b) return null;
  const w = (b.max.x - b.min.x) * 1.12 + 0.35;
  const l = (b.max.z - b.min.z) * 1.08 + 0.35;
  if (w > 40 || l > 40 || w < 0.3) return null;
  const s = createContactShadow(w, l, { rect: true, opacity, y: b.min.y + 0.025 });
  s.position.x = (b.min.x + b.max.x) * 0.5;
  s.position.z = (b.min.z + b.max.z) * 0.5;
  g.add(s);
  return s;
}

/** Aircraft: dark soft ellipse under the fuselage + gear; hides itself when airborne. */
export function addAircraftContactShadow(ac) {
  if (!ac || _done.has(ac)) return null;
  const spec = ac.userData && ac.userData.spec;
  if (!spec) return null;
  _done.add(ac);
  const L = spec.lengthM, R = spec.fuseRadius || 2;
  const grp = new THREE.Group();
  grp.name = 'aircraftContactShadow';
  grp.userData.contactShadow = true;
  const body = createContactShadow(R * 3.4, L * 0.92, { rect: false, opacity: 0.42, uniqueMaterial: true, y: 0.035 });
  grp.add(body);
  // main gear + nose gear darker spots
  const gearMat = [];
  const mg = createContactShadow(R * 3.0, Math.max(3, L * 0.09), { rect: true, opacity: 0.5, uniqueMaterial: true, y: 0.04 });
  mg.position.z = -L * 0.04;
  grp.add(mg);
  const ng = createContactShadow(1.6, 2.0, { rect: false, opacity: 0.5, uniqueMaterial: true, y: 0.04 });
  ng.position.z = (spec.attachPoints && spec.attachPoints.noseGear) ? spec.attachPoints.noseGear.z : L * 0.36;
  grp.add(ng);
  // wings: very faint sky-occlusion under the span
  if (spec.wingspanM) {
    const wg = createContactShadow(spec.wingspanM * 0.95, L * 0.22, { rect: false, opacity: 0.16, uniqueMaterial: true, y: 0.03 });
    wg.position.z = -L * 0.06;
    grp.add(wg);
  }
  [body, mg, ng, ...grp.children.slice(3)].forEach(m => gearMat.push({ mat: m.material, base: m.material.opacity }));
  const wp = new THREE.Vector3();
  // fade out with height above ground (aircraft origin = wheels on ground)
  body.onBeforeRender = () => {
    ac.getWorldPosition(wp);
    const k = Math.max(0, 1 - Math.max(0, wp.y - 0.3) / 6);
    gearMat.forEach(g => { g.mat.opacity = g.base * k; });
    grp.visible = k > 0.01;
  };
  ac.add(grp);
  return grp;
}

/** Crew member: small round blob at the feet. */
export function addCrewContactShadow(c) {
  if (!c || _done.has(c)) return null;
  _done.add(c);
  const s = createContactShadow(0.95, 0.95, { rect: false, opacity: 0.45, y: 0.03 });
  c.add(s);
  return s;
}

/** Walks a scene graph once and grounds every GSE vehicle, aircraft and crew figure in it. */
export function ensureContactShadows(root) {
  if (!root) return 0;
  let added = 0;
  const stack = [root];
  while (stack.length) {
    const o = stack.pop();
    const ud = o.userData || {};
    if (!_done.has(o)) {
      if (ud.spec && ud.spec.lengthM && (ud.attachPoints || ud.spec.attachPoints)) { if (addAircraftContactShadow(o)) added++; continue; }
      if ((ud.kind && GSE_KINDS.has(ud.kind)) || ud.dollyType || (ud.frontPivots && ud.allWheels)) { if (addVehicleContactShadow(o)) added++; continue; }
      if (ud.role && ud.torso) { if (addCrewContactShadow(o)) added++; continue; }
    } else if (ud.spec || (ud.kind && GSE_KINDS.has(ud.kind)) || ud.dollyType || (ud.frontPivots && ud.allWheels) || (ud.role && ud.torso)) {
      continue;
    }
    if (o.isInstancedMesh) continue;
    for (let i = 0; i < o.children.length; i++) stack.push(o.children[i]);
  }
  return added;
}

// ---------- distant mountain ridges ----------
// Builds 2–3 layered ridge "curtains" on an arc. Colours are pre-mixed toward the horizon colour (aerial
// perspective) and the material ignores scene fog so the ridge stays a soft silhouette, like a real
// hazy day across Ise Bay. Update colours with updateRidgeColors() when time of day / weather changes.
export function buildRidgeSilhouettes(opts = {}) {
  const group = new THREE.Group();
  group.name = 'ridgeSilhouettes';
  const center = opts.center || [0, 0];
  const layers = opts.layers || [
    { dist: 9200, height: 520, rough: 0.55, haze: 0.55, seed: 11 },
    { dist: 8200, height: 300, rough: 0.7, haze: 0.38, seed: 23 }
  ];
  const a0 = opts.angleFrom ?? -2.4, a1 = opts.angleTo ?? -0.75; // radians around +X axis toward -Z (west)
  const mats = [];
  layers.forEach((Ly, li) => {
    const r = rng(Ly.seed || (li + 1) * 97);
    const N = 220;
    const pos = [];
    const idx = [];
    // fractal ridge line
    const oct = [];
    for (let k = 0; k < 5; k++) oct.push({ f: 2 + k * 3.1 + r() * 2, a: Math.pow(0.55, k), ph: r() * 6.28 });
    const ridge = t => {
      let s = 0, n = 0;
      for (const o of oct) { s += o.a * (0.5 + 0.5 * Math.sin(t * o.f * 6.28 + o.ph)); n += o.a; }
      let h = s / n;
      h = Math.pow(h, 1 + Ly.rough);
      const edge = Math.min(1, Math.min(t, 1 - t) * 6); // taper at both ends
      return Ly.height * (0.18 + 0.82 * h) * edge;
    };
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const a = a0 + (a1 - a0) * t;
      const x = center[0] + Math.cos(a) * Ly.dist;
      const z = center[1] + Math.sin(a) * Ly.dist;
      pos.push(x, -40, z, x, ridge(t), z);
      if (i < N) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: false,
      depthWrite: true,
      uniforms: {
        uBase: { value: new THREE.Color(opts.baseColor ?? 0x47596b) },
        uHaze: { value: new THREE.Color(opts.hazeColor ?? 0xc4d6ea) },
        uHazeK: { value: Ly.haze },
        uTopH: { value: Ly.height }
      },
      vertexShader: 'varying float vH; void main(){ vH = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uBase; uniform vec3 uHaze; uniform float uHazeK; uniform float uTopH; varying float vH; void main(){ float h = clamp(vH / uTopH, 0.0, 1.0); float k = clamp(uHazeK + (1.0 - h) * 0.32, 0.0, 0.96); gl_FragColor = vec4(mix(uBase, uHaze, k), 1.0); }'
    });
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -1;
    mesh.frustumCulled = false;
    mesh.userData.ridgeLayer = li;
    group.add(mesh);
  });
  group.userData.mats = mats;
  return group;
}

export function updateRidgeColors(group, hazeHex, baseHex) {
  if (!group || !group.userData.mats) return;
  group.userData.mats.forEach(m => {
    m.uniforms.uHaze.value.setHex(hazeHex);
    if (baseHex != null) m.uniforms.uBase.value.setHex(baseHex);
  });
}

// ---------- graphics quality helper ----------
// Phones / tablets default to 'med' (stable 30-60 fps, shadows on); desktops 'high'.
export function suggestGfxQuality() {
  if (typeof navigator === 'undefined') return 'high';
  const ua = navigator.userAgent || '';
  const touch = (navigator.maxTouchPoints || 0) > 1;
  const small = typeof window !== 'undefined' && Math.min(window.screen?.width || 9999, window.screen?.height || 9999) < 820;
  const lowCores = (navigator.hardwareConcurrency || 8) <= 4;
  if (/Android|iPhone|iPod/i.test(ua) || (touch && small)) return lowCores ? 'low' : 'med';
  return 'high';
}
