// Cảnh 3D bài xếp ULD (T18): kho hàng, bàn con lăn, mâm/thùng đúng hình thật, kiện hàng, xe nâng, bạt, dây chằng, lưới.
// Trục: X = chiều dài đáy, Z = chiều rộng đáy, Y = lên; 1 đơn vị = 1 m; y = 0 là mặt mâm, nền kho ở y = FLOOR_Y.
// Chỉ vẽ khi có thay đổi (invalidate), nên đứng yên thì không tốn pin.
import * as THREE from 'three';
import { MeshBatch } from './meshBatch.js';
import { buildGse } from './gseLibrary3D.js';
import { createArticulatedCrew3D, animateCrewSignal, createSeatedDriver3D } from './crewBuilder3D.js';
import { ULD_DIMS, uldProfile, uldShellGeometry } from './uldShapes.js';
import { buildCargoUnit, ghostify, disposeUnit } from './uldCargoModels.js';
import { drape, strapPath } from './uldDrape.js';
import { ULD_SIM_SPECS, STRAP_TYPES, CARGO_TEMPLATES } from '../data/uldBuildData.js';
import { uldSimState as S, previewItem, itemLayers, itemDims, activeTemplateId, blockReason, snapCursor, analyzeUldBuild, HEAVY_KG } from '../core/uldBuild.js';

const FLOOR_Y = -0.52;          // mặt bàn con lăn cao 508 mm so với nền
const OK = 0x22c55e, WARN = 0xf59e0b, BAD = 0xef4444;
const cm = v => v * 0.01;
const ease = t => 1 - Math.pow(1 - t, 3);
const easeIO = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const specNow = () => ULD_SIM_SPECS[S.uldId] || ULD_SIM_SPECS.PMC_LD;

function canvasTexture(w, h, draw, { repeat = null } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

export class UldBuildupScene3D {
  constructor({ canvas, onPlace = () => {}, onCursor = () => {} }) {
    this.canvas = canvas;
    this.onPlace = onPlace;
    this.onCursor = onCursor;
    this.units = new Map();     // uid → Group
    this.anims = [];
    this.view = 'iso';
    this.orbit = { theta: 0.62, phi: 1.08, radius: 6, tx: 0, ty: 0.5, tz: 0 };
    this.pointers = new Map();

    const phone = Math.min(innerWidth, innerHeight) < 600;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd5dade);
    this.scene.fog = new THREE.Fog(0xd5dade, 11, 30);
    this.camera = new THREE.PerspectiveCamera(38, 1.4, 0.1, 60);
    this._light(phone ? 1024 : 2048);
    this._warehouse();

    for (const k of ['uldG', 'itemG', 'finishG', 'ghostG', 'markG']) { this[k] = new THREE.Group(); this.scene.add(this[k]); }
    this._bind();
    this._resize = new ResizeObserver(() => { this._fitSize(); this.invalidate(); });
    this._resize.observe(canvas);
    this._fitSize();
    this.syncAll();
    this.setCameraView('iso', true);
  }

  // ------------------------------------------------------------ Vẽ theo yêu cầu
  invalidate() { if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(t => this._frame(t)); }

  _frame(now) {
    this.raf = 0;
    if (this.disposed) return;
    const dt = this.anims.length ? Math.min(0.05, (now - (this.last || now)) / 1000) : 0;
    this.last = now;
    for (const a of [...this.anims]) {
      a.t = Math.min(a.dur, a.t + dt);
      a.step(a.t / a.dur, a.t);
      if (a.t >= a.dur) { this.anims.splice(this.anims.indexOf(a), 1); a.done?.(); }
    }
    this.render();
    if (this.anims.length) this.invalidate(); else this.last = 0;
  }

  render() {
    const o = this.orbit, s = Math.sin(o.phi);
    this.camera.position.set(o.tx + o.radius * s * Math.sin(o.theta), Math.max(FLOOR_Y + 0.25, o.ty + o.radius * Math.cos(o.phi)), o.tz + o.radius * s * Math.cos(o.theta));
    this.camera.lookAt(o.tx, o.ty, o.tz);
    this.renderer.render(this.scene, this.camera);
  }

  _animate(dur, step, done) {
    if (calm()) { step(1, dur); done?.(); this.invalidate(); return null; }
    const a = { t: 0, dur, step, done };
    this.anims.push(a);
    this.last = 0;
    step(0, 0);
    this.invalidate();
    return a;
  }

  _finishAnims() { for (const a of this.anims.splice(0)) { a.step(1, a.dur); a.done?.(); } }

  _fitSize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const asp = w / h, was = this.camera.aspect;
    this.camera.aspect = asp;
    this.camera.updateProjectionMatrix();
    if (Math.abs(asp - was) > 0.02 && this.view && !this.touched) this.setCameraView(this.view, true);
  }

  // ------------------------------------------------------------ Ánh sáng và kho
  _light(shadowSize) {
    // Ảnh môi trường: trần kho có dãy đèn, để mặt nhôm và thép phản chiếu đúng không gian trong nhà
    const env = new THREE.Scene(), mk = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.BackSide });
    env.add(new THREE.Mesh(new THREE.BoxGeometry(24, 9, 24), [mk(0xb7bec5), mk(0xb7bec5), mk(0x78818a), mk(0x8f9089), mk(0xc8ced4), mk(0xaab1b8)]));
    for (const x of [-7, -2.4, 2.4, 7]) for (const z of [-7, 0, 7]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 4.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(9) })); m.position.set(x, 4.2, z); env.add(m); }
    const door = new THREE.Mesh(new THREE.BoxGeometry(5, 4.4, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xeaf4ff).multiplyScalar(3.2) })); door.position.set(0, -2.2, -11.8); env.add(door);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pm.fromScene(env, 0.03);
    pm.dispose();
    env.traverse(o => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach(m => m.dispose()); } });
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.62;

    this.scene.add(new THREE.HemisphereLight(0xf7fbff, 0xa59f94, 0.85));
    const d = new THREE.DirectionalLight(0xfffaf1, 2.1);
    d.position.set(3.4, 8.5, 5.2);
    d.castShadow = true;
    d.shadow.mapSize.set(shadowSize, shadowSize);
    Object.assign(d.shadow.camera, { left: -5.4, right: 5.4, top: 5.4, bottom: -5.4, near: 1, far: 18 });
    d.shadow.bias = -0.0004; d.shadow.normalBias = 0.015; d.shadow.radius = 5;
    this.scene.add(d);
  }

  _warehouse() {
    const add = (m, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); this.scene.add(m); return m; };
    const floorMap = canvasTexture(1024, 1024, (x, w) => {
      x.fillStyle = '#b4b6b3'; x.fillRect(0, 0, w, w);
      let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 260; i++) { const R = 30 + r() * 130, g = x.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, `rgba(${r() > 0.5 ? '205,207,203' : '140,143,141'},${0.05 + r() * 0.07})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.save(); x.translate(r() * w, r() * w); x.fillStyle = g; x.fillRect(-R, -R, R * 2, R * 2); x.restore(); }
      for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '235,236,232' : '95,98,97'},${r() * 0.16})`; x.fillRect(r() * w, r() * w, 1 + r() * 1.6, 1 + r() * 1.6); }
      x.strokeStyle = 'rgba(88,91,90,.55)'; x.lineWidth = 2.4; x.strokeRect(0, 0, w, w);
    }, { repeat: [7, 6] });
    const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(35, 30), new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.62, metalness: 0 })), 0, FLOOR_Y, -4);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;

    // Tường sau: tôn sóng, chân tường sơn đậm; cửa kho mở ra sân đỗ
    const wallMap = canvasTexture(512, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#c6ccd1'); g.addColorStop(0.8, '#e0e4e7'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 16) { x.fillStyle = 'rgba(96,108,120,.17)'; x.fillRect(i, 0, 3, h); x.fillStyle = 'rgba(255,255,255,.32)'; x.fillRect(i + 3, 0, 2, h); }
      x.fillStyle = '#8fa0ae'; x.fillRect(0, h * 0.84, w, h * 0.16); x.fillStyle = '#f0b41a'; x.fillRect(0, h * 0.832, w, 3);
    }, { repeat: [1, 1] });
    const wm = new THREE.MeshStandardMaterial({ map: wallMap, roughness: 0.8 });
    for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.PlaneGeometry(14, 7), wm), s * 9.2, FLOOR_Y + 3.5, -9.6).receiveShadow = true;
    add(new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.7), new THREE.MeshStandardMaterial({ color: 0xd7dce0, roughness: 0.8 })), 0, FLOOR_Y + 5.65, -9.6);
    for (const s of [-1, 1]) { const w = add(new THREE.Mesh(new THREE.PlaneGeometry(21, 7), wm), s * 14, FLOOR_Y + 3.5, 0.9); w.rotation.y = -s * Math.PI / 2; w.receiveShadow = true; }
    const out = canvasTexture(256, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#a9cbe6'); g.addColorStop(0.52, '#e6f0f7'); g.addColorStop(0.53, '#c3c6c5'); g.addColorStop(1, '#d2d4d2'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = '#f3f5f6'; x.fillRect(0, h * 0.4, w * 0.36, h * 0.13); x.fillStyle = '#98a6b2'; for (let i = 0; i < 6; i++) x.fillRect(6 + i * 15, h * 0.43, 9, 8); x.fillStyle = '#eef1f3'; x.beginPath(); x.ellipse(w * 0.74, h * 0.49, w * 0.22, h * 0.035, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(w * 0.9, h * 0.48); x.lineTo(w * 0.97, h * 0.36); x.lineTo(w * 0.995, h * 0.36); x.lineTo(w * 0.96, h * 0.49); x.fill(); x.fillStyle = '#e9b21c'; x.fillRect(0, h * 0.7, w, 3);
    });
    add(new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.3), new THREE.MeshBasicMaterial({ map: out, fog: false })), 0, FLOOR_Y + 2.15, -9.62);

    const b = new MeshBatch(), Y = FLOOR_Y, steel = 0x3f6d99, beam = 0xe08a2e, grey = 0x8d99a5;
    for (const s of [-1, 1]) { b.box(0.16, 4.5, 0.2, s * 2.28, Y + 2.25, -9.5, 0xaab4bd); for (let i = 0; i < 5; i++) b.box(0.2, 0.12, 0.2, s * 2.05, Y + 0.12 + i * 0.24, -8.9, i % 2 ? 0x1d2126 : 0xf2b51d); b.box(0.2, 0.06, 0.2, s * 2.05, Y + 1.24, -8.9, 0xf2b51d); }
    b.box(4.8, 0.34, 0.34, 0, Y + 4.45, -9.45, 0xaab4bd);
    // Kệ hàng hai bên cửa
    for (const s of [-1, 1]) {
      const x0 = s * 3.1, x1 = s * 9.1;
      for (const x of [x0, (x0 + x1) / 2, x1]) for (const z of [-9, -7.5]) b.box(0.1, 4.6, 0.1, x, Y + 2.3, z, steel);
      for (const y of [2.1, 4.2]) for (const z of [-9, -7.5]) b.box(6, 0.13, 0.06, s * 6.1, Y + y, z, beam);
      for (const y of [2.1, 4.2]) for (let i = 0; i < 12; i++) b.box(0.2, 0.03, 1.5, s * (3.35 + i * 0.5), Y + y + 0.07, -8.25, grey);
    }
    // Kiện nền trên kệ: khối đơn giản, xa nên không cần chi tiết
    const tone = [0xbd9058, 0xd0a871, 0xb38752, 0xc9d2da, 0xc59a63];
    let n = 3;
    for (const [s, y, from, to] of [[-1, 2.17, 3.5, 5.8], [1, 2.17, 3.5, 5.8], [1, 2.17, 6.5, 8.7], [1, 0, 3.5, 5.8], [-1, 0, 6.5, 8.7]]) {
      b.box(1.15, 0.13, 1.1, s * (from + 0.55), Y + y + 0.07, -8.25, 0xb78a55); b.box(1.15, 0.13, 1.1, s * (to - 0.55), Y + y + 0.07, -8.25, 0xb78a55);
      for (const c of [from + 0.55, to - 0.55]) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < (y ? 3 : 2); k++) b.box(0.53, 0.38, 0.5, s * c + (i - 0.5) * 0.55, Y + y + 0.33 + k * 0.39, -8.25 + (j - 0.5) * 0.52, tone[(n++ * 7 + k) % 5]);
    }
    add(b.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.08 })));

    const ake = new MeshBatch(); // vài thùng AKE trên kệ
    for (const [x, y] of [[-3.95, 0], [-5.3 - 0.75, 0], [-7.4, 2.17]]) ake.add(uldShellGeometry('AKE'), { x, y: Y + y + 0.1, z: -8.25, color: 0xd3dae1 });
    add(ake.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.55 })));

    const beams = new MeshBatch(); // dầm trần không đổ bóng, để nền không có vệt tối
    for (const z of [-7, -2.4, 2.2]) beams.box(36, 0.3, 0.18, 0, Y + 6.5, z, 0xaeb7bf);
    add(beams.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), { cast: false }));
    const lamps = new MeshBatch();
    for (const x of [-7, -2.4, 2.4, 7]) for (const z of [-7, -2.4, 2.2]) lamps.box(0.32, 0.06, 1.5, x, Y + 6.2, z, 0xffffff);
    add(new THREE.Mesh(lamps.geometry(), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })));

    const crew = createArticulatedCrew3D('loadmaster');
    crew.scale.setScalar(0.79);
    animateCrewSignal(crew, 'idle', 0);
    crew.userData.armLeft.shoulder.rotation.set(-0.75, 0, 0.3); crew.userData.armLeft.elbow.rotation.set(-0.85, 0, -0.35);
    this.crew = add(crew, -3, FLOOR_Y, 1.4);

    const fl = buildGse('forklift');
    const man = createSeatedDriver3D(); man.position.set(0, 1.18, -0.74); fl.add(man);
    this.fork = add(fl, 0, FLOOR_Y, -7);
    fl.visible = false;
  }

  // ------------------------------------------------------------ ULD
  _clear(g) { for (const ch of [...g.children]) { g.remove(ch); ch.traverse(o => { if (o.isMesh || o.isLine) { o.geometry.dispose(); if (o.material.userData?.own) { o.material.map?.dispose(); o.material.dispose(); } } }); } }

  _syncUld(over) {
    const u = specNow(), sig = [u.id, S.showContour, over > 0].join();
    if (sig === this.uldSig) return;
    this.uldSig = sig;
    this._clear(this.uldG);
    const L = cm(u.baseL), W = cm(u.baseW), g = this.uldG, own = m => { m.userData.own = true; return m; };
    const put = (b, m, o) => g.add(b.mesh(own(m), o));

    // Bàn con lăn
    const st = new MeshBatch(), rl = new MeshBatch(), lx = L + 0.3, lz = W + 0.24, blue = 0x35566f;
    for (const s of [-1, 1]) { st.box(lx, 0.13, 0.09, 0, -0.11, s * (lz / 2 - 0.045), blue); st.box(0.09, 0.13, lz, s * (lx / 2 - 0.045), -0.11, 0, blue); st.box(lx, 0.035, 0.05, 0, 0.0, s * (lz / 2 - 0.02), 0xf0b31c); }
    const legs = Math.max(2, Math.round(lx / 1.6));
    for (let i = 0; i <= legs; i++) for (const s of [-1, 1]) { const x = -lx / 2 + 0.1 + i * (lx - 0.2) / legs; st.box(0.08, 0.36, 0.08, x, -0.34, s * (lz / 2 - 0.1), blue); st.box(0.18, 0.02, 0.18, x, -0.51, s * (lz / 2 - 0.1), 0x2a3640); }
    st.box(lx - 0.2, 0.06, 0.06, 0, -0.4, 0, blue);
    const n = Math.round(L / 0.19);
    for (let i = 0; i < n; i++) rl.cyl(0.032, lz - 0.2, -L / 2 + (i + 0.5) * L / n, -0.055, 0, 0xc3ccd4, 'z', 10);
    put(st, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }));
    put(rl, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.85 }), { cast: false });

    // Vạch vàng quanh chỗ làm việc và đường xe nâng
    const ln = new MeshBatch(), hx = lx / 2 + 0.55, hz = lz / 2 + 0.55, fy = FLOOR_Y + 0.004;
    for (const s of [-1, 1]) { ln.box(hx * 2 + 0.1, 0.006, 0.1, 0, fy, s * hz, 0xeeb21c); ln.box(0.1, 0.006, hz * 2, s * hx, fy, 0, 0xeeb21c); ln.box(0.1, 0.006, 8.8 - hz, s * 1.75, fy, -(hz + 8.8) / 2, 0xe9edf0); }
    put(ln, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), { cast: false });

    if (u.kind === 'pallet') this._pallet(u, L, W, own); else this._container(u, own);
    this._contour(u, over > 0);
    this.crew.position.set(-(hx + 0.6), FLOOR_Y, hz - 1.1);
    this.crew.rotation.y = 1.25;
    this.footSig = this.finishSig = '';
  }

  _pallet(u, L, W, own) {
    const sheet = canvasTexture(1024, Math.round(1024 * W / L), (x, w, h) => {
      x.fillStyle = '#c3c9ce'; x.fillRect(0, 0, w, h);
      let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 1500; i++) { x.strokeStyle = `rgba(${r() > 0.5 ? '255,255,255' : '96,106,116'},${r() * 0.16})`; x.lineWidth = 0.5 + r(); const px = r() * w, py = r() * h, a = r() * 0.5 - 0.25, d = 20 + r() * 110; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * d, py + Math.sin(a) * d); x.stroke(); }
      x.fillStyle = 'rgba(28,38,48,.82)'; x.font = `700 ${w * 0.026}px ui-monospace, monospace`; x.fillText(`${u.code} 10472`, w * 0.035, h * 0.965);
    });
    const E = 0.065, deck = new THREE.Mesh(new THREE.BoxGeometry(L - E * 2, 0.014, W - E * 2), own(new THREE.MeshStandardMaterial({ map: sheet, roughness: 0.42, metalness: 0.72 })));
    deck.position.y = -0.007; deck.receiveShadow = true; this.uldG.add(deck);
    // Viền mâm có rãnh seat track: hàng lỗ tròn để cài khớp lưới và dây
    const rail = len => own(new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0.8, map: canvasTexture(64, 32, (x, w, h) => { x.fillStyle = '#dfe4e8'; x.fillRect(0, 0, w, h); x.fillStyle = '#7f8a95'; x.fillRect(0, h * 0.4, w, h * 0.2); x.beginPath(); x.arc(w / 2, h / 2, h * 0.24, 0, 7); x.fill(); }, { repeat: [Math.round(len / 0.06), 1] }) }));
    for (const s of [-1, 1]) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(L, 0.03, E), rail(L)), b = new THREE.Mesh(new THREE.BoxGeometry(W - E * 2, 0.03, E), rail(W));
      a.position.set(0, -0.005, s * (W / 2 - E / 2)); b.position.set(s * (L / 2 - E / 2), -0.005, 0); b.rotation.y = Math.PI / 2;
      for (const m of [a, b]) { m.castShadow = m.receiveShadow = true; this.uldG.add(m); }
    }
  }

  // Thùng LD-3 / LD3-45W: tường chỉ thấy từ bên trong, nên mặt nào quay về phía người xem sẽ tự biến mất
  _container(u, own) {
    const d = ULD_DIMS[u.id], prof = uldProfile(u.id), hz = d.depth / 2, g = this.uldG, T = 0.05;
    const ribs = own(new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.5, color: 0xffffff, map: canvasTexture(256, 64, (x, w, h) => { x.fillStyle = '#d4dade'; x.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 32) { x.fillStyle = 'rgba(92,104,116,.28)'; x.fillRect(i, 0, 3, h); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(i + 3, 0, 3, h); } }, { repeat: [1, 1] }) }));
    const quad = (a, b, c, e) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...e], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); q.setIndex([0, 2, 1, 0, 3, 2]); q.computeVertexNormals(); const m = new THREE.Mesh(q, ribs); m.receiveShadow = true; g.add(m); };
    for (let i = 1; i < prof.length; i++) { const [p, q] = [prof[i], prof[(i + 1) % prof.length]]; quad([p[0], p[1], hz], [p[0], p[1], -hz], [q[0], q[1], -hz], [q[0], q[1], hz]); }
    const back = new THREE.Shape(); prof.forEach(([x, y], i) => (i ? back.lineTo(x, y) : back.moveTo(x, y)));
    const bg = new THREE.ShapeGeometry(back), uv = bg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.1, uv.getY(i));
    const bm = new THREE.Mesh(bg, ribs); bm.position.z = -hz; bm.receiveShadow = true; g.add(bm);
    const b = new MeshBatch(), A = 0xe6eaee;
    b.box(d.base, 0.02, d.depth, 0, -0.01, 0, 0xc6cdd3);
    prof.forEach((p, i) => { const q = prof[(i + 1) % prof.length]; for (const z of [-hz, hz]) b.bar([p[0], p[1], z], [q[0], q[1], z], T, T, A); b.bar([p[0], p[1], -hz], [p[0], p[1], hz], T, T, A); });
    // Trụ cửa ở mép phần nhô và nẹp chân đế
    if (d.right) b.bar([d.base / 2, 0, hz], [d.base / 2, d.height, hz], T * 0.8, T * 0.8, A);
    if (d.left) b.bar([-d.base / 2, 0, hz], [-d.base / 2, d.height, hz], T * 0.8, T * 0.8, A);
    b.box(d.base + 0.06, 0.07, 0.05, 0, 0.0, hz + 0.01, 0x9aa5b0); b.box(d.base + 0.06, 0.07, 0.05, 0, 0.0, -hz - 0.01, 0x9aa5b0);
    g.add(b.mesh(own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.7 }))));
  }

  // Khung biên dạng: thanh mảnh màu xanh, đỏ khi có kiện nhô ra
  _contour(u, bad) {
    if (u.kind !== 'pallet' || !S.showContour) return;
    const t = u.taper, A = t.axis === 'x' ? cm(u.usableL) / 2 : cm(u.usableW) / 2, B = t.axis === 'x' ? cm(u.usableW) / 2 : cm(u.usableL) / 2;
    const H = cm(u.maxH), low = cm(u.contourMaxY(t.axis === 'x' ? u.usableL / 2 : 0, t.axis === 'x' ? 0 : u.usableW / 2)), f = cm(t.from);
    const prof = [[-A, 0], [-A, low], [-f, H], [f, H], [A, low], [A, 0]], P = (a, y, b) => (t.axis === 'x' ? [a, y, b] : [b, y, a]);
    const b = new MeshBatch(), c = bad ? BAD : 0x1fae58, w = 0.014;
    for (const s of t.axis === 'x' ? [-B, B] : [-B, 0, B]) for (let i = 0; i < prof.length - 1; i++) b.bar(P(prof[i][0], prof[i][1], s), P(prof[i + 1][0], prof[i + 1][1], s), w, w, c);
    for (const [a, y] of prof.slice(1, -1)) b.bar(P(a, y, -B), P(a, y, B), w, w, c);
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }); m.userData.own = true;
    this.uldG.add(b.mesh(m, { cast: false, receive: false }));
    // Thước đo chiều cao ở góc sau bên trái
    const rule = canvasTexture(64, 1024, (x, cw, ch) => {
      x.fillStyle = '#f8fafb'; x.fillRect(0, 0, cw, ch); x.fillStyle = '#1b2733'; const px = ch / u.maxH;
      for (let v = 0; v <= u.maxH; v += 5) { const big = v % 50 === 0, mid = v % 10 === 0; x.fillRect(0, ch - v * px - 1, big ? cw * 0.62 : mid ? cw * 0.42 : cw * 0.24, big ? 5 : 3); if (big && v) { x.font = `700 ${cw * 0.4}px ui-monospace, monospace`; x.textAlign = 'right'; x.fillText(v, cw - 3, ch - v * px + cw * 0.46); } }
    });
    const rm = new THREE.MeshStandardMaterial({ map: rule, roughness: 0.6 }); rm.userData.own = true;
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.1, H, 0.012), rm); r.position.set(-cm(u.baseL) / 2 - 0.1, H / 2, -cm(u.baseW) / 2 + 0.05); r.castShadow = true; this.uldG.add(r);
  }

  // ------------------------------------------------------------ Hàng đã xếp
  _syncItems(rep) {
    const flags = S.gradeReport ? S.gradeReport.flags : new Map([...rep.flags].filter(([, f]) => f.overhang || f.unstable));
    const live = new Set(S.placedItems.map(i => i.uid));
    for (const [uid, g] of this.units) if (!live.has(uid)) { this.itemG.remove(g); disposeUnit(g); this.units.delete(uid); }
    S.placedItems.forEach((it, i) => {
      if (!this.units.has(it.uid)) {
        const g = buildCargoUnit(it, i);
        g.position.set(cm(it.xCm), cm(it.yBottomCm), cm(it.zCm));
        this.itemG.add(g); this.units.set(it.uid, g);
      }
    });
    const sig = JSON.stringify([...flags].map(([u, f]) => [u, Object.keys(f)]));
    if (sig !== this.flagSig) {
      this.flagSig = sig;
      this._clear(this.markG);
      for (const it of S.placedItems) {
        const f = flags.get(it.uid);
        if (!f) continue;
        const b = new MeshBatch(), c = f.overhang || f.floor || f.noBase || f.care || f.crushed ? BAD : WARN, w = cm(it.lCm) + 0.05, h = cm(it.hCm) + 0.04, d = cm(it.wCm) + 0.05, t = 0.022;
        for (const y of [0, h]) for (const s of [-1, 1]) { b.box(w, t, t, 0, y, s * d / 2, c); b.box(t, t, d, s * w / 2, y, 0, c); }
        for (const s of [-1, 1]) for (const q of [-1, 1]) b.box(t, h, t, s * w / 2, h / 2, q * d / 2, c);
        const m = new THREE.MeshBasicMaterial({ vertexColors: true }); m.userData.own = true;
        const e = b.mesh(m, { cast: false, receive: false }); e.position.set(cm(it.xCm), cm(it.yBottomCm), cm(it.zCm)); this.markG.add(e);
      }
    }
  }

  // Hộp va chạm để phủ bạt, lưới, dây. Mô tô không vuông nên dùng ba hộp nhỏ cho lưới ôm theo dáng xe.
  _boxes() {
    return S.placedItems.flatMap(it => itemLayers(it).flatMap(l => {
      const b = { x0: cm(l.x0), x1: cm(l.x1), y0: cm(l.y0), y1: cm(l.y1), z0: cm(l.z0), z1: cm(l.z1) };
      if (l.kind !== 'cargo' || CARGO_TEMPLATES[it.tpl].look !== 'bike' || it.laidDown) return [b];
      const cx = cm(it.xCm), cz = cm(it.zCm), k = (a0, a1, y, c0, c1) => (it.rot90 ? { x0: cx + c0, x1: cx + c1, z0: cz - a1, z1: cz - a0 } : { x0: cx + a0, x1: cx + a1, z0: cz + c0, z1: cz + c1 });
      return [[-1.02, 1.02, 0.63, -0.15, 0.15], [-0.78, 0.66, 0.96, -0.16, 0.16], [0.28, 0.62, 1.1, -0.34, 0.34]].map(a => ({ ...k(a[0], a[1], a[2], a[3], a[4]), y0: b.y0, y1: b.y0 + a[2] }));
    }));
  }

  // ------------------------------------------------------------ Bạt, dây chằng, lưới, cửa
  _syncFinish() {
    const u = specNow(), sig = JSON.stringify([u.id, S.waterproof, S.tiedown, S.netOrDoor, S.tiedown && [S.strapId, S.strapCounts], (S.waterproof || S.tiedown || S.netOrDoor) && S.placedItems.map(i => i.uid)]);
    if (sig === this.finishSig) return;
    this.finishSig = sig;
    this._clear(this.finishG);
    if (!S.waterproof && !S.tiedown && !S.netOrDoor) return;
    const own = m => { m.userData.own = true; return m; }, boxes = this._boxes(), L = cm(u.baseL), W = cm(u.baseW);
    if (u.kind === 'container') {
      const d = ULD_DIMS[u.id], hz = d.depth / 2;
      if (S.waterproof) this.finishG.add(this._liner(d, own));
      if (S.netOrDoor) this.finishG.add(this._door(u, d, hz, own));
      return;
    }
    if (S.waterproof) {
      const sh = drape({ boxes, halfL: L / 2 - 0.09, halfW: W / 2 - 0.09, cell: L > 4 ? 0.11 : 0.085, gap: 0.02, iters: 90 }), p = sh.positions;
      let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
      for (let i = 0; i < p.length; i++) p[i] += r() * 0.011; // nếp nhăn nhẹ của nilon
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(sh.index); g.computeVertexNormals();
      const m = new THREE.Mesh(g, own(new THREE.MeshPhysicalMaterial({ color: 0xd9ecf8, transparent: true, opacity: 0.34, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide, depthWrite: false })));
      m.renderOrder = 2; this.finishG.add(m);
    }
    if (S.tiedown) this._straps(boxes, L, W, own);
    if (S.netOrDoor) {
      const net = drape({ boxes, halfL: L / 2 - 0.035, halfW: W / 2 - 0.035, cell: 0.2, gap: 0.035, iters: 140 }), b = new MeshBatch();
      for (const { pts, n } of net.strands) for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], c = pts[i + 1], d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        b.bar(a, c, 0.02, 0.006, 0xf6f2e6, [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]]); // bản dây = hướng dây × hướng ra ngoài
      }
      for (const [x, , z] of net.feet) b.box(0.034, 0.03, 0.034, x, 0.02, z, 0xc7ced5);
      this.finishG.add(b.mesh(own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }))));
    }
  }

  _straps(boxes, L, W, own) {
    const heavy = S.placedItems.filter(i => i.wtKg >= HEAVY_KG);
    if (!heavy.length) return;
    const st = STRAP_TYPES[S.strapId], chain = st.id === 'CHAIN_20000', w = chain ? 0.022 : st.id === 'WEB_2000' ? 0.03 : 0.048, col = new THREE.Color(st.colorTag).getHex(), b = new MeshBatch();
    const lay = (path, roll) => {
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i], c = path[i + 1];
        if (!chain) { b.bar(a, c, w, 0.005, col, roll); continue; }
        const len = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), n = Math.max(1, Math.round(len / 0.05)), at = k => [0, 1, 2].map(d => a[d] + (c[d] - a[d]) * k / n);
        for (let k = 0; k < n; k++) b.bar(at(k), at(k + 1), k % 2 ? w : 0.01, k % 2 ? 0.01 : w, 0x9aa5b1, roll);
      }
      const a = path[path.length - 2], c = path[path.length - 1], q = k => [0, 1, 2].map(d => a[d] + (c[d] - a[d]) * k), len = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) || 1;
      b.bar(q(0.45), q(Math.min(0.9, 0.45 + 0.15 / len)), 0.062, 0.034, 0x39434e, roll); b.bar(q(0.45 + 0.02 / len), q(Math.min(0.9, 0.45 + 0.11 / len)), 0.07, 0.016, 0xd4dbe1, roll); // tăng đơ
      for (const p of [path[0], c]) if (p[1] < 0.05) b.box(0.05, 0.028, 0.05, p[0], 0.02, p[2], 0xaab4be);
    };
    const share = (n, i) => Math.floor(n / heavy.length) + (i < n % heavy.length ? 1 : 0), C = S.strapCounts, lim = { x: L / 2 - 0.035, z: W / 2 - 0.035 };
    heavy.forEach((it, i) => {
      const cx = cm(it.xCm), cz = cm(it.zCm), hx = cm(it.lCm) / 2, hz = cm(it.wCm) / 2, top = cm(it.yBottomCm + it.hCm) + 0.012;
      const over = share(C.up, i) + share(C.lat, i);
      for (let j = 0; j < over; j++) lay(strapPath({ boxes, axis: 'z', at: cx + ((j + 0.5) / over - 0.5) * hx * 1.6, from: -lim.z, to: lim.z, half: w / 2 }), [1, 0, 0]);
      for (const [dir, cnt] of [[1, share(C.fwd, i)], [-1, share(C.aft, i)]]) for (let j = 0; j < cnt; j++) {
        const z = cz + ((j + 0.5) / cnt - 0.5) * hz * 1.5, full = strapPath({ boxes, axis: 'x', at: z, from: -lim.x, to: lim.x, half: w / 2 });
        const half = full.filter(p => (p[0] - cx) * dir > 0);
        lay([[cx, Math.max(top, ...half.filter(p => Math.abs(p[0] - cx) < hx).map(p => p[1])), z], ...(dir > 0 ? half : half.reverse())], [0, 0, 1]);
      }
    });
    this.finishG.add(b.mesh(own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: chain ? 0.35 : 0.7, metalness: chain ? 0.7 : 0.05 }))));
  }

  _liner(d, own) {
    const b = new MeshBatch(), h = 0.5, x = d.base / 2 - 0.035, z = d.depth / 2 - 0.035;
    b.box(x * 2, 0.004, z * 2, 0, 0.006, 0, 0xffffff); b.box(x * 2, h, 0.004, 0, h / 2, -z, 0xffffff); b.box(0.004, h, z * 2, -x, h / 2, 0, 0xffffff); b.box(0.004, d.right ? d.knee * 0.5 : h, z * 2, x, d.right ? d.knee * 0.25 : h / 2, 0, 0xffffff);
    const m = b.mesh(own(new THREE.MeshPhysicalMaterial({ color: 0xd3e9f7, transparent: true, opacity: 0.4, roughness: 0.12, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false })), { cast: false }); m.renderOrder = 2;
    return m;
  }

  _door(u, d, hz, own) {
    const g = new THREE.Group(), w = d.base - 0.05, h = d.height - 0.06;
    const map = canvasTexture(768, Math.round(768 * h / w), (x, W, H) => {
      x.fillStyle = '#1c5e9e'; x.fillRect(0, 0, W, H);
      for (let i = 0; i < W; i += 6) { x.fillStyle = `rgba(255,255,255,${(i / 6) % 2 ? 0.02 : 0.05})`; x.fillRect(i, 0, 3, H); }
      x.fillStyle = '#e9edf0'; for (const k of [0.2, 0.5, 0.8]) x.fillRect(W * k - 11, 0, 22, H); for (const k of [0.3, 0.68]) x.fillRect(0, H * k - 9, W, 18);
      x.fillStyle = '#f7f9fa'; x.fillRect(W * 0.28, H * 0.39, W * 0.44, H * 0.2); x.fillStyle = '#16222e'; x.textAlign = 'center'; x.font = `800 ${W * 0.07}px ui-monospace, monospace`; x.fillText(`${u.code} 28417`, W / 2, H * 0.49); x.font = `600 ${W * 0.026}px system-ui, sans-serif`; x.fillText(`MAX ${u.maxGrossKg.toLocaleString('en-US')} KG   TARE ${u.tareKg} KG`, W / 2, H * 0.555);
    });
    const c = new THREE.Mesh(new THREE.PlaneGeometry(w, h), own(new THREE.MeshStandardMaterial({ map, roughness: 0.78, side: THREE.DoubleSide }))); c.position.set(0, h / 2 + 0.03, hz + 0.03); c.castShadow = true; g.add(c);
    const b = new MeshBatch();
    for (const k of [-0.3, 0, 0.3]) { const x = k * w; b.box(0.13, 0.05, 0.035, x, 0.045, hz + 0.055, 0xc9d1d8); b.box(0.05, 0.085, 0.03, x, 0.075, hz + 0.075, 0x18a058); }
    b.box(w + 0.04, 0.05, 0.03, 0, h + 0.03, hz + 0.04, 0xc9d1d8);
    g.add(b.mesh(own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.45 }))));
    return g;
  }

  // ------------------------------------------------------------ Kiện đang ngắm
  syncGhost() {
    const tpl = activeTemplateId(S), it = tpl && previewItem(S);
    this.ghostItem = it || null;
    if (!it) { if (this.ghost) { this.ghostG.remove(this.ghost); disposeUnit(this.ghost); this.ghost = null; } this.ghostSig = ''; if (this.foot) this.foot.visible = false; this.invalidate(); return; }
    const sig = [S.uldId, tpl, it.baseId, it.spreaderId, it.rot90, it.laidDown, S.placedItems.length].join();
    if (sig !== this.ghostSig) {
      this.ghostSig = sig;
      if (this.ghost) { this.ghostG.remove(this.ghost); disposeUnit(this.ghost); }
      this.ghost = ghostify(buildCargoUnit(it, S.placedItems.length), 0.82);
      this.ghostG.add(this.ghost);
    }
    const bad = it.contour.overhang || blockReason(S), c = bad ? BAD : it.support < 0.62 ? WARN : OK;
    const fs = [it.lCm, it.wCm, c].join();
    if (fs !== this.footSig) {
      this.footSig = fs;
      if (this.foot) { this.ghostG.remove(this.foot); this.foot.geometry.dispose(); }
      const b = new MeshBatch(), w = cm(it.lCm) + 0.06, d = cm(it.wCm) + 0.06, t = 0.035;
      for (const s of [-1, 1]) { b.box(w + t, 0.008, t, 0, 0.006, s * d / 2, c); b.box(t, 0.008, d + t, s * w / 2, 0.006, 0, c); }
      this.footMat ||= new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthTest: false });
      this.foot = b.mesh(this.footMat, { cast: false, receive: false }); this.foot.renderOrder = 5; this.ghostG.add(this.foot);
    }
    this.foot.visible = true;
    for (const o of [this.ghost, this.foot]) o.position.set(cm(it.xCm), cm(it.yBottomCm), cm(it.zCm));
    this.invalidate();
  }

  // Dấu trọng tâm và vùng cho phép, chỉ hiện ở góc nhìn từ trên
  _syncCg(rep) {
    const on = this.view === 'top' && S.placedItems.length > 0, u = specNow(), sig = on ? [u.id, rep.cgXCm, rep.cgZCm, rep.cgOk].join() : '';
    if (sig === this.cgSig) return;
    this.cgSig = sig;
    if (this.cg) { this.scene.remove(this.cg); this.cg.geometry.dispose(); this.cg = null; }
    if (!on) return;
    const b = new MeshBatch(), hx = cm(u.baseL * u.cgLimitPct.x / 100), hz = cm(u.baseW * u.cgLimitPct.z / 100), c = rep.cgOk ? 0x0f9d58 : BAD, x = cm(rep.cgXCm), z = cm(rep.cgZCm), t = 0.02;
    for (const s of [-1, 1]) { b.box(hx * 2 + t, 0.004, t, 0, 0, s * hz, 0x1d6fd1); b.box(t, 0.004, hz * 2 + t, s * hx, 0, 0, 0x1d6fd1); }
    b.cyl(0.085, 0.004, x, 0.002, z, 0xffffff, 'y', 28); b.cyl(0.062, 0.004, x, 0.005, z, c, 'y', 28);
    b.box(0.34, 0.004, 0.014, x, 0.001, z, c); b.box(0.014, 0.004, 0.34, x, 0.001, z, c);
    this.cgMat ||= new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, transparent: true });
    this.cg = b.mesh(this.cgMat, { cast: false, receive: false }); this.cg.renderOrder = 8; this.cg.position.y = cm(u.maxH); this.scene.add(this.cg);
  }

  syncAll() {
    if (this.disposed) return;
    const rep = analyzeUldBuild(S);
    this._syncUld(rep.overhangCount);
    this._syncItems(rep);
    this._syncFinish();
    this._syncCg(rep);
    this.syncGhost();
    this.invalidate();
  }

  // ------------------------------------------------------------ Đặt kiện: xe nâng hoặc tay
  animatePlacement(it) {
    this._finishAnims();
    const g = this.units.get(it.uid);
    if (!g) return;
    const y = cm(it.yBottomCm);
    if (CARGO_TEMPLATES[it.tpl].mode !== 'forklift') { this._animate(0.32, k => { g.position.y = y + 0.3 * (1 - ease(k)); }); return; }
    // Xe nâng vào từ cửa kho (phía sau), nâng cao hơn mặt mâm, hạ xuống rồi lùi ra thẳng
    const f = this.fork, lift = f.userData.lift, bottom = cm((it.spreader?.h || 0) + 2.5), hz = cm(it.zCm), reach = 1.2, far = -6.4;
    const at = (z, h) => { f.position.set(cm(it.xCm), FLOOR_Y, z - reach); lift.position.y = h + bottom - FLOOR_Y - f.userData.forkTopY; };
    f.visible = true;
    this.ghostG.visible = false;
    const inT = 1.15, downT = 0.5, outT = 1.1;
    this._animate(inT + downT + outT, (k, t) => {
      if (t < inT) { const z = hz + (far - hz) * (1 - easeIO(t / inT)); at(z, y + 0.2); g.position.set(cm(it.xCm), y + 0.2, z); }
      else if (t < inT + downT) { const h = y + 0.2 * (1 - easeIO((t - inT) / downT)); at(hz, h); g.position.set(cm(it.xCm), h, hz); }
      else { g.position.set(cm(it.xCm), y, hz); at(hz + (far - 1 - hz) * easeIO(Math.min(1, (t - inT - downT) / outT)), y); }
    }, () => { f.visible = false; this.ghostG.visible = true; g.position.set(cm(it.xCm), y, hz); });
  }

  // ------------------------------------------------------------ Góc nhìn
  setCameraView(name, now = false) {
    const u = specNow(), endOn = u.kind === 'pallet' && u.taper.axis === 'z';
    this.view = name; this.touched = false;
    const to = name === 'top' ? { theta: 0, phi: 0.02 } : name === 'front' ? { theta: endOn ? Math.PI / 2 : 0, phi: 1.46 } : { theta: 0.62, phi: 1.08 };
    Object.assign(to, this._frameFor(u, to, name));
    this._syncCg(analyzeUldBuild(S));
    this._viewAnim && this.anims.splice(this.anims.indexOf(this._viewAnim), this.anims.includes(this._viewAnim) ? 1 : 0);
    if (now) { Object.assign(this.orbit, to); this.invalidate(); return; }
    const from = { ...this.orbit };
    this._viewAnim = this._animate(0.45, k => { const e = easeIO(k); for (const p in to) this.orbit[p] = from[p] + (to[p] - from[p]) * e; });
  }

  // Khoảng cách camera vừa đủ để cả ULD (kèm khung cao) nằm gọn trong khung hình
  _frameFor(u, { theta, phi }, name) {
    const ext = u.over || { left: 0, right: 0 }, x0 = -cm(u.baseL) / 2 - cm(ext.left) - 0.12, x1 = cm(u.baseL) / 2 + cm(ext.right) + 0.12, z = cm(u.baseW) / 2 + 0.12;
    const H = name === 'iso' ? Math.min(cm(u.maxH), 1.9) : cm(u.maxH), y0 = name === 'top' ? 0 : -0.32;
    const c = { tx: (x0 + x1) / 2, ty: (y0 + H) / 2, tz: 0 };
    const back = new THREE.Vector3(Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta));
    const right = new THREE.Vector3(Math.cos(theta), 0, -Math.sin(theta)), up = new THREE.Vector3().crossVectors(back, right);
    const tv = Math.tan(this.camera.fov * Math.PI / 360), th = tv * this.camera.aspect;
    let r = 2;
    for (const x of [x0, x1]) for (const y of [y0, H]) for (const zz of [-z, z]) {
      const p = new THREE.Vector3(x - c.tx, y - c.ty, zz - c.tz), d = p.dot(back);
      r = Math.max(r, d + Math.abs(p.dot(right)) / th, d + Math.abs(p.dot(up)) / tv);
    }
    return { ...c, radius: r * 1.1 };
  }

  // ------------------------------------------------------------ Điều khiển: chuột và cảm ứng
  _ray(e) {
    const r = this.canvas.getBoundingClientRect(), v = new THREE.Vector3((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2, 0.5).unproject(this.camera);
    return { o: this.camera.position, d: v.sub(this.camera.position).normalize() };
  }
  _planeHit({ o, d }, y) { const t = (y - o.y) / d.y; return d.y < -1e-3 && t > 0 ? { t, x: o.x + d.x * t, z: o.z + d.z * t } : null; }
  _boxHit({ o, d }, b, pad = 0) {
    let t0 = 0, t1 = 1e9;
    for (const k of ['x', 'y', 'z']) { const a = (b[k + '0'] - pad - o[k]) / d[k], c = (b[k + '1'] + pad - o[k]) / d[k]; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); }
    return t0 <= t1 ? t0 : null;
  }
  _deckPoint(ray) {
    let best = this._planeHit(ray, 0);
    for (const it of S.placedItems) for (const l of itemLayers(it)) {
      const t = this._boxHit(ray, Object.fromEntries(Object.entries(l).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, cm(v)])));
      if (t !== null && (!best || t < best.t)) best = { t, x: ray.o.x + ray.d.x * t, z: ray.o.z + ray.d.z * t };
    }
    return best;
  }
  _onGhost(ray) {
    const g = this.ghostItem;
    if (!g) return false;
    const b = { x0: cm(g.xCm - g.lCm / 2), x1: cm(g.xCm + g.lCm / 2), y0: cm(g.yBottomCm), y1: cm(g.yBottomCm + g.hCm), z0: cm(g.zCm - g.wCm / 2), z1: cm(g.zCm + g.wCm / 2) };
    return this._boxHit(ray, b, 0.08) !== null;
  }

  moveCursor(xCm, zCm) {
    const tpl = activeTemplateId(S);
    if (!tpl) return;
    const p = snapCursor(specNow(), itemDims(S.uldId, tpl, S), xCm, zCm, S.placedItems);
    if (p.x === S.cursorXCm && p.z === S.cursorZCm) return;
    S.cursorXCm = p.x; S.cursorZCm = p.z;
    this.syncGhost();
    this.onCursor();
  }

  _bind() {
    const el = this.canvas, P = this.pointers, mid = () => { const [a, b] = [...P.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };
    const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); (this._off ||= []).push(() => t.removeEventListener(ev, fn, opt)); };
    let g = null; // thao tác hiện tại
    on(el, 'pointerdown', e => {
      P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { el.setPointerCapture(e.pointerId); } catch { /* trình duyệt cũ */ }
      if (P.size === 2) { g = { mode: 'pinch', last: mid(), moved: true }; return; }
      const ray = this._ray(e);
      g = { mode: e.button === 2 || e.shiftKey ? 'pan' : 'orbit', x: e.clientX, y: e.clientY, moved: false, touch: e.pointerType !== 'mouse', button: e.button };
      if (g.touch && this._onGhost(ray)) {
        const y = cm(this.ghostItem.yBottomCm), h = this._planeHit(ray, y);
        if (h) Object.assign(g, { mode: 'drag', plane: y, dx: cm(S.cursorXCm) - h.x, dz: cm(S.cursorZCm) - h.z });
      }
    });
    on(el, 'pointermove', e => {
      const p = P.get(e.pointerId);
      if (!p) { // rê chuột: kiện đi theo con trỏ
        if (e.pointerType === 'mouse' && !this.anims.length) { const h = this._deckPoint(this._ray(e)); if (h) this.moveCursor(h.x * 100, h.z * 100); }
        return;
      }
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (!g) return;
      if (g.mode === 'pinch' && P.size >= 2) {
        const m = mid(), o = this.orbit;
        o.radius = THREE.MathUtils.clamp(o.radius * g.last.d / Math.max(20, m.d), 1.6, 13);
        this._pan(m.x - g.last.x, m.y - g.last.y);
        g.last = m; this.touched = true; this.invalidate();
        return;
      }
      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) return;
      g.moved = true;
      if (g.mode === 'drag') { const h = this._planeHit(this._ray(e), g.plane); if (h) this.moveCursor((h.x + g.dx) * 100, (h.z + g.dz) * 100); return; }
      if (g.mode === 'pan') this._pan(dx, dy);
      else if (g.mode === 'orbit') { this.orbit.theta -= dx * 0.0075; this.orbit.phi = THREE.MathUtils.clamp(this.orbit.phi - dy * 0.0065, 0.02, 1.52); if (this.view === 'top') { this.view = 'free'; this._syncCg(analyzeUldBuild(S)); } }
      this.touched = true; this.invalidate();
    });
    const up = e => {
      P.delete(e.pointerId);
      const was = g;
      if (P.size === 0) g = null; else if (g?.mode === 'pinch') g = { mode: 'idle', moved: true };
      if (e.type !== 'pointerup' || !was || was.moved || was.button > 0) return;
      const h = this._deckPoint(this._ray(e));
      if (!h) return;
      if (was.mode !== 'drag') this.moveCursor(h.x * 100, h.z * 100);
      if (!was.touch) this.onPlace();
    };
    on(el, 'pointerup', up); on(el, 'pointercancel', up);
    on(el, 'contextmenu', e => e.preventDefault());
    on(el, 'wheel', e => { e.preventDefault(); this.orbit.radius = THREE.MathUtils.clamp(this.orbit.radius * Math.exp(e.deltaY * 0.0012), 1.6, 13); this.touched = true; this.invalidate(); }, { passive: false });
    on(el, 'webglcontextlost', e => e.preventDefault());
    on(el, 'webglcontextrestored', () => { this.renderer.shadowMap.needsUpdate = true; this.invalidate(); });
  }

  _pan(dx, dy) {
    const o = this.orbit, k = o.radius * Math.tan(this.camera.fov * Math.PI / 360) * 2 / this.canvas.clientHeight, u = specNow(), c = Math.cos(o.theta), s = Math.sin(o.theta), f = Math.cos(o.phi);
    o.tx = THREE.MathUtils.clamp(o.tx - (dx * c + dy * s * f) * k, -cm(u.baseL) * 0.6, cm(u.baseL) * 0.6);
    o.tz = THREE.MathUtils.clamp(o.tz - (-dx * s + dy * c * f) * k, -cm(u.baseW) * 0.7, cm(u.baseW) * 0.7);
    o.ty = THREE.MathUtils.clamp(o.ty + dy * Math.sin(o.phi) * k, 0, cm(u.maxH));
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this._resize.disconnect();
    this._off?.forEach(f => f());
    this.envRT.dispose();
    this.scene.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
