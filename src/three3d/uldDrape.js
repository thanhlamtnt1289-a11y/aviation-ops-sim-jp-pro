// Phủ lưới / bạt lên hàng và kéo căng dây chằng cho bài xếp ULD (T18). Chỉ có toán, không import three.
// Hộp hàng: { x0, x1, y0, y1, z0, z1 } theo mét, y = 0 là mặt mâm.

// ---------------------------------------------------------------- Màng phủ (lưới, bạt)
// Màng là một "hộp úp" không đáy: mặt trên nx × nz ô, bốn mặt bên ny hàng, hàng dưới cùng gắn chặt vào viền mâm.
// Mỗi vòng lặp, từng nút trượt về trung bình các nút bên cạnh (như màng bị kéo căng) rồi bị đẩy ra khỏi hàng.
export function drape({ boxes, halfL, halfW, cell = 0.2, gap = 0.02, iters = 140, centreX = 0 }) {
  const obs = boxes.map(b => ({ x0: b.x0 - gap, x1: b.x1 + gap, y0: -1, y1: b.y1 + gap, z0: b.z0 - gap, z1: b.z1 + gap }));
  const top = Math.max(0.12, ...obs.map(o => o.y1)) + 0.02;
  const nx = Math.max(4, Math.round(halfL * 2 / cell)), nz = Math.max(4, Math.round(halfW * 2 / cell)), ny = Math.max(2, Math.round(top / cell));
  const P = 2 * (nx + nz), nTop = (nx + 1) * (nz + 1), n = nTop + P * ny;
  const pos = new Float32Array(n * 3);
  const topId = (i, k) => k * (nx + 1) + i;
  // Vòng viền, ngược chiều kim đồng hồ nhìn từ trên: cạnh -z → +x → +z → -x
  const ring = p => (p < nx ? [p, 0] : p < nx + nz ? [nx, p - nx] : p < 2 * nx + nz ? [2 * nx + nz - p, nz] : [0, P - p]);
  const sideId = (p, j) => (j === ny ? topId(...ring(((p % P) + P) % P)) : nTop + j * P + (((p % P) + P) % P)); // j = 0 sát mâm, j = ny là mép trên
  const put = (id, x, y, z) => { pos[id * 3] = x; pos[id * 3 + 1] = y; pos[id * 3 + 2] = z; };
  const gx = i => centreX - halfL + 2 * halfL * i / nx, gz = k => -halfW + 2 * halfW * k / nz;
  for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) put(topId(i, k), gx(i), top, gz(k));
  for (let p = 0; p < P; p++) { const [i, k] = ring(p); for (let j = 0; j < ny; j++) put(nTop + j * P + p, gx(i), top * j / ny, gz(k)); }

  const nb = [];
  for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) {
    const l = [];
    if (i > 0) l.push(topId(i - 1, k)); if (i < nx) l.push(topId(i + 1, k));
    if (k > 0) l.push(topId(i, k - 1)); if (k < nz) l.push(topId(i, k + 1));
    nb[topId(i, k)] = l;
  }
  for (let p = 0; p < P; p++) {
    nb[sideId(p, ny)].push(sideId(p, ny - 1));
    for (let j = 1; j < ny; j++) nb[sideId(p, j)] = [sideId(p - 1, j), sideId(p + 1, j), sideId(p, j - 1), sideId(p, j + 1)];
  }
  const fixed = id => id >= nTop && id < nTop + P;
  const c = [0, 0, 0];
  for (let it = 0; it < iters; it++) {
    const w = it < iters - 12 ? 1.45 : 1; // dồn nhanh lúc đầu, mấy vòng cuối làm mượt
    for (let q = 0; q < n; q++) {
      const id = it & 1 ? n - 1 - q : q;
      if (fixed(id)) continue;
      const l = nb[id];
      let x = 0, y = 0, z = 0;
      for (const o of l) { x += pos[o * 3]; y += pos[o * 3 + 1]; z += pos[o * 3 + 2]; }
      c[0] = pos[id * 3] + (x / l.length - pos[id * 3]) * w;
      c[1] = Math.max(0.004, pos[id * 3 + 1] + (y / l.length - pos[id * 3 + 1]) * w);
      c[2] = pos[id * 3 + 2] + (z / l.length - pos[id * 3 + 2]) * w;
      pushOut(c, obs);
      put(id, c[0], c[1], c[2]);
    }
  }
  // Các đoạn dây: ngang + dọc; mỗi đoạn chia nhỏ rồi đẩy ra khỏi góc thùng để ôm sát cạnh
  const strands = [];
  const strand = (a, b, n = [0, 1, 0], parts = 3) => { // n: hướng ra ngoài tại đó, để bản dây nằm áp vào mặt hàng
    const pts = [];
    for (let s = 0; s <= parts; s++) {
      const t = s / parts, q = [0, 1, 2].map(d => pos[a * 3 + d] * (1 - t) + pos[b * 3 + d] * t);
      if (s && s < parts) pushOut(q, obs);
      pts.push(q);
    }
    strands.push({ pts, n });
  };
  const tris = [];
  const quad = (a, b, d, e) => tris.push(a, b, d, a, d, e);
  for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) {
    if (i < nx) strand(topId(i, k), topId(i + 1, k));
    if (k < nz) strand(topId(i, k), topId(i, k + 1));
    if (i < nx && k < nz) quad(topId(i, k), topId(i, k + 1), topId(i + 1, k + 1), topId(i + 1, k));
  }
  for (let p = 0; p < P; p++) for (let j = 0; j < ny; j++) {
    const out = p < nx ? [0, 0.3, -1] : p < nx + nz ? [1, 0.3, 0] : p < 2 * nx + nz ? [0, 0.3, 1] : [-1, 0.3, 0];
    strand(sideId(p, j), sideId(p, j + 1), out);
    if (j) strand(sideId(p, j), sideId(p + 1, j), out);
    quad(sideId(p, j), sideId(p, j + 1), sideId(p + 1, j + 1), sideId(p + 1, j));
  }
  const feet = Array.from({ length: P }, (_, p) => { const id = sideId(p, 0); return [pos[id * 3], pos[id * 3 + 1], pos[id * 3 + 2]]; });
  return { positions: pos, index: tris, strands, feet, boxes: obs };
}

// Điểm nằm trong hộp thì đẩy ra mặt gần nhất (không bao giờ đẩy xuống đáy)
export function pushOut(p, obs) {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const b of obs) {
      if (p[0] <= b.x0 || p[0] >= b.x1 || p[2] <= b.z0 || p[2] >= b.z1 || p[1] >= b.y1) continue;
      const d = [p[0] - b.x0, b.x1 - p[0], p[2] - b.z0, b.z1 - p[2], b.y1 - p[1]];
      let m = 0;
      for (let i = 1; i < 5; i++) if (d[i] < d[m]) m = i;
      if (m === 0) p[0] = b.x0; else if (m === 1) p[0] = b.x1; else if (m === 2) p[2] = b.z0; else if (m === 3) p[2] = b.z1; else p[1] = b.y1;
      moved = true;
    }
    if (!moved) return;
  }
}

// ---------------------------------------------------------------- Dây chằng
// Dây căng trong một mặt phẳng đứng = bao lồi phía trên của mọi hộp mà dây đi qua, hai đầu móc vào viền mâm.
// axis 'z': dây chạy theo chiều rộng tại x = at; axis 'x': chạy theo chiều dài tại z = at.
export function strapPath({ boxes, axis, at, from, to, half = 0.03, gap = 0.012 }) {
  const A = axis === 'z' ? 'z' : 'x', B = axis === 'z' ? 'x' : 'z';
  const pts = [[from, 0], [to, 0]];
  for (const b of boxes) {
    if (b[B + '0'] >= at + half || b[B + '1'] <= at - half) continue;
    for (const v of [b[A + '0'] - gap, b[A + '1'] + gap]) if (v > from && v < to) pts.push([v, b.y1 + gap]);
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const hull = [];
  for (const p of pts) {
    while (hull.length > 1) {
      const [a, b] = [hull[hull.length - 2], hull[hull.length - 1]];
      if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0) hull.pop(); else break;
    }
    hull.push(p);
  }
  return hull.map(([v, y]) => (axis === 'z' ? [at, y, v] : [v, y, at]));
}

// Dây giữ một đầu kiện (chặn trước/sau): từ mép trên của mặt đầu chạy chéo xuống viền mâm
export function bridlePath({ box, dir, at, rail, gap = 0.012 }) {
  const face = dir > 0 ? box.x1 + gap : box.x0 - gap;
  return [[(box.x0 + box.x1) / 2, box.y1 + gap, at], [face, box.y1 + gap, at], [rail, 0, at]];
}
