// Gộp nhiều khối nhỏ (hộp, trụ, thanh) thành một BufferGeometry có màu theo đỉnh → cả cụm chỉ tốn 1 lần vẽ.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
const _v = new THREE.Vector3(), _c = new THREE.Color(), _a = new THREE.Vector3();
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new Map();
const unitCyl = seg => { if (!CYL.has(seg)) CYL.set(seg, new THREE.CylinderGeometry(0.5, 0.5, 1, seg)); return CYL.get(seg); };

export class MeshBatch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; }

  // Thêm một geometry bất kỳ với vị trí, góc xoay, tỉ lệ và màu
  add(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, quat = null, color = 0xffffff } = {}) {
    if (quat) _q.copy(quat); else _q.setFromEuler(_e.set(rx, ry, rz));
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    const base = this.pos.length / 3, P = geo.attributes.position, N = geo.attributes.normal;
    _c.set(color);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m);
      this.pos.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, i).divide(_s).applyQuaternion(_q).normalize();
      this.nor.push(_v.x, _v.y, _v.z);
      this.col.push(_c.r, _c.g, _c.b);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    return this;
  }

  box(w, h, d, x, y, z, color, rot = {}) { return this.add(UNIT_BOX, { x, y, z, sx: w, sy: h, sz: d, color, ...rot }); }

  // Trụ nằm theo trục 'x' | 'y' | 'z'
  cyl(r, len, x, y, z, color, axis = 'y', seg = 14) {
    const rot = axis === 'x' ? { rz: Math.PI / 2 } : axis === 'z' ? { rx: Math.PI / 2 } : {};
    return this.add(unitCyl(seg), { x, y, z, sx: r * 2, sy: len, sz: r * 2, color, ...rot });
  }

  // Thanh nối hai điểm, tiết diện w (ngang) × t (dày); `roll` là hướng mặt rộng
  bar(p, q, w, t, color, roll = null) {
    _a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const len = _a.length();
    if (len < 1e-5) return this;
    const z = _a.clone().divideScalar(len);
    const side = roll ? new THREE.Vector3(...roll) : (Math.abs(z.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(z));
    const x = side.addScaledVector(z, -side.dot(z)).normalize(), y = new THREE.Vector3().crossVectors(z, x);
    const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    return this.add(UNIT_BOX, { x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, z: (p[2] + q[2]) / 2, sx: w, sy: t, sz: len, quat, color });
  }

  // Ống tròn nối hai điểm
  rod(p, q, r, color, seg = 10) {
    _a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const len = _a.length();
    if (len < 1e-5) return this;
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), _a.divideScalar(len));
    return this.add(unitCyl(seg), { x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, z: (p[2] + q[2]) / 2, sx: r * 2, sy: len, sz: r * 2, quat, color });
  }

  get empty() { return this.idx.length === 0; }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }

  mesh(material, { cast = true, receive = true } = {}) {
    const m = new THREE.Mesh(this.geometry(), material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  }
}
