// Máy chấm bài lái xe NGO. Không đụng tới DOM hay Three.js nên chạy thử được bằng Node
// (scripts/check_drive_scenarios.mjs cho xe tự lái từng bài: lái đúng phải đạt, lái ẩu phải trượt).
import { NGO_FRAME, NGO_ROADS, ngoSegBox } from '../data/ngoLayout.js';
import { NGO_MOTION, NGO_STAND7_X } from '../data/airports.js';
import { DRIVE_PASS_SCORE, driveScenario } from '../data/ngoDriveScenarios.js';

const inBox = (x, z, b) => x >= b.x1 && x <= b.x2 && z >= b.z1 && z <= b.z2;
const STAND7_Z = 10;
const PARKED = () => ({ x: NGO_STAND7_X, z: STAND7_Z, heading: Math.PI / 2, beaconOn: false, chocksOn: true, blastOn: false, mode: 'parked' });

// ---------------------------------------------------------------------------------------------
// Đi bên trái: khoảng cách (m) từ tim đường sang bên trái theo hướng xe chạy. Âm = đang ở làn ngược chiều.
// Trả về null khi không ở trên đường hai làn, đang rẽ, hoặc đang ở ngã ba (hai đường chồng nhau).
// ---------------------------------------------------------------------------------------------
const TWO_WAY = NGO_ROADS.filter(r => !/Pier-tip/.test(r.id)).map(r => {
  const [[ax, az], [bx]] = r.cl;
  return { id: r.id, horiz: ax !== bx, c: ax !== bx ? az : ax, box: ngoSegBox(r, 0), width: r.width };
});
export function leftOffset(x, z, heading) {
  const on = TWO_WAY.filter(r => inBox(x, z, r.box));
  if (on.length !== 1) return null;
  const r = on[0];
  const along = r.horiz ? Math.cos(heading) : Math.sin(heading);
  if (Math.abs(along) < 0.94) return null; // đang rẽ
  // Chạy về +x: trái = −z. Chạy về +z: trái = +x.
  return r.horiz ? (along > 0 ? r.c - z : z - r.c) : (along > 0 ? x - r.c : r.c - x);
}

// ---------------------------------------------------------------------------------------------
// Một lượt làm bài
// ---------------------------------------------------------------------------------------------
export function newDriveRun(id) {
  const def = driveScenario(id);
  if (!def) return null;
  return {
    id, phase: 'brief', t: 0, step: 0,
    hzT: -1, hzState: def.hazard ? 'ready' : 'none', // ready → active → clear
    stopT: 0, wrongT: 0, wrongCool: 0, laneStopT: 0, laneStopDone: false, clearGap: null,
    quizOk: null, faults: [], failMsg: null, score: null
  };
}

const acPoints = (pose, dims) => {
  const L = (dims && dims.L) || 38, S = (dims && dims.S) || 36;
  const fx = Math.cos(pose.heading), fz = Math.sin(pose.heading);
  const nose = NGO_FRAME.noseAheadOfCheckpoint, at = (f, s) => [pose.x + fx * f - fz * s, pose.z + fz * f + fx * s];
  const wing = nose - L * 0.5;
  return { nose: at(nose, 0), tail: at(nose - L, 0), wl: at(wing, S / 2), wr: at(wing, -S / 2) };
};

// Vị trí máy bay của bài tại thời điểm hiện tại + làn có đang bị cấm không
export function driveHazard(def, run, dims) {
  const hz = def && def.hazard;
  if (!hz || !run) return { ac: PARKED(), blocked: false, gap: null, alert: null };
  const t = run.hzT;
  if (hz.kind === 'pushback') {
    const s = Math.max(0, Math.min(NGO_MOTION.push.T, t * hz.speedup));
    const m = NGO_MOTION.push.sampleAt(s);
    const ac = { x: m.x, z: m.z, heading: m.h + Math.PI, beaconOn: true, chocksOn: false, blastOn: s > NGO_MOTION.push.T * 0.6, mode: 'pushback' };
    const p = acPoints(ac, dims);
    const maxZ = Math.max(p.nose[1], p.tail[1], p.wl[1], p.wr[1]);
    const cleared = t > 0 && maxZ < -73;
    return { ac, blocked: !cleared, gap: null, alert: cleared ? null : 'pushback' };
  }
  if (hz.kind === 'taxi') {
    const x = hz.from - Math.max(0, t) * hz.v;
    const ac = { x: Math.max(-60, x), z: hz.laneZ, heading: Math.PI, beaconOn: true, chocksOn: false, blastOn: t >= 0, mode: 'taxi_cross' };
    const tailX = acPoints(ac, dims).tail[0];
    const gap = Math.max(0, hz.laneX - tailX);
    const cleared = t >= 0 && gap >= hz.gapM;
    return { ac, blocked: !cleared, gap: Math.round(gap), passed: gap > 0, alert: cleared ? null : 'service' };
  }
  // Thử động cơ: máy bay đứng yên tại bến, còn chèn bánh, đèn đỏ bật
  const cleared = t >= hz.dur;
  return {
    ac: { ...PARKED(), beaconOn: !cleared, blastOn: !cleared, mode: cleared ? 'parked' : 'runup' },
    blocked: !cleared, gap: null, left: cleared ? 0 : Math.ceil(hz.dur - Math.max(0, t)), alert: cleared ? null : 'blast'
  };
}

const ev = (type, o = {}) => ({ type, ...o });
export const FAULTS = {
  wrongSide: { pts: 10, ja: '右側（対向車線）を走行', vi: 'Chạy ở bên phải (làn ngược chiều)', en: 'Driving on the right (oncoming lane)' },
  laneStop: { pts: 25, ja: 'サービスレーン内で停止', vi: 'Dừng xe giữa Service Lane', en: 'Stopped inside the service lane' },
  quiz: { pts: 10, ja: '運転前の質問で不正解', vi: 'Trả lời sai câu hỏi trước khi lái', en: 'Wrong answer before driving' }
};

// Mỗi khung hình gọi một lần. `env`: { score, zone, dims }.
// Trả về danh sách sự kiện: hold | clear | step | fault | fail | done
export function stepDriveRun(run, dt, veh, env = {}) {
  const out = [];
  const def = run && driveScenario(run.id);
  if (!def || run.phase !== 'drive') return out;
  const spd = Math.abs(veh.speed || 0);
  run.t += dt;

  const fail = () => {
    failDriveRun(run, def.failMsg, env.score);
    out.push(ev('fail', def.failMsg));
  };

  // 1. Máy bay bắt đầu di chuyển khi xe tới gần (hoặc sau maxWait giây)
  const hz = def.hazard;
  if (hz && run.hzState === 'ready' && hz.trigger) {
    const near = Math.hypot(veh.x - hz.trigger.x, veh.z - hz.trigger.z) <= hz.trigger.d;
    if (near || run.t >= hz.trigger.maxWait) {
      run.hzState = 'active';
      run.hzT = 0;
      out.push(ev('move'));
    }
  } else if (hz && run.hzState === 'active') {
    run.hzT += dt;
  }
  const h = driveHazard(def, run, env.dims);
  run.clearGap = h.gap;
  if (hz && run.hzState === 'active' && !h.blocked) {
    run.hzState = 'clear';
    out.push(ev('clear'));
  }

  // 2. Vào vùng cấm khi chưa được phép → trượt
  if (def.closed && run.hzState !== 'clear' && inBox(veh.x, veh.z, def.closed)) { fail(); return out; }
  if (def.failZone && env.zone === def.failZone) { fail(); return out; }

  // 3. Các bước của bài
  run.stopT = spd < 0.25 ? run.stopT + dt : 0;
  const stopped = run.stopT >= 0.5;
  for (let guard = 0; guard < 4; guard++) {
    const st = def.steps[run.step];
    if (!st || st.k === 'ext') break;
    let ok = false;
    const passed = st.pass && veh[st.pass.axis] > st.pass.at; // đã vượt vạch mà chưa dừng
    if (st.k === 'hold') {
      ok = stopped && inBox(veh.x, veh.z, def.hold.zone);
      // Có giám sát viên: làn đã thông trước khi xe tới thì không bắt dừng nữa. Có biển dừng thì luôn phải dừng.
      if (!ok && !st.must && run.hzState === 'clear') ok = true;
      if (!ok && st.must && passed) { ok = true; out.push(ev('fault', { code: 'missedStop', pts: st.pts, ...st.miss })); }
      if (ok && hz && hz.kind === 'runup' && run.hzState === 'ready') { run.hzState = 'active'; run.hzT = 0; }
      if (ok) out.push(ev('hold'));
    } else if (st.k === 'clear') {
      ok = run.hzState === 'clear';
    } else if (st.k === 'stop') {
      if (stopped && inBox(veh.x, veh.z, st.zone)) ok = true;
      else if (passed) { ok = true; out.push(ev('fault', { code: 'missedStop', pts: st.pts, ...st.miss })); }
    } else if (st.k === 'via' || st.k === 'goal') {
      ok = Math.hypot(veh.x - st.x, veh.z - st.z) <= st.r;
    }
    if (!ok) break;
    run.step += 1;
    run.stopT = st.k === 'stop' ? 0.5 : run.stopT;
    if (st.k === 'goal') { out.push(ev('done')); return out; }
    out.push(ev('step', { i: run.step }));
  }

  // 4. Không dừng giữa làn băng ngang đường lăn
  if (def.noStop && inBox(veh.x, veh.z, def.noStop)) {
    run.laneStopT = spd < 0.3 ? run.laneStopT + dt : 0;
    if (run.laneStopT > 1.5 && !run.laneStopDone) { run.laneStopDone = true; out.push(ev('fault', { code: 'laneStop', ...FAULTS.laneStop })); }
  }

  // 5. Đi bên trái
  run.wrongCool = Math.max(0, run.wrongCool - dt);
  const off = (veh.speed || 0) > 1.2 ? leftOffset(veh.x, veh.z, veh.heading) : null;
  run.wrongT = off != null && off < -0.4 ? run.wrongT + dt : 0;
  if (run.wrongT > 1.6 && run.wrongCool <= 0) {
    run.wrongT = 0; run.wrongCool = 7;
    out.push(ev('fault', { code: 'wrongSide', ...FAULTS.wrongSide }));
  }
  return out;
}

// Lỗi nghiêm trọng (vào vùng cấm, va chạm người): dừng bài ngay, không thể đạt
export function failDriveRun(run, msg, score) {
  run.phase = 'fail';
  run.failMsg = msg || null;
  run.score = Math.max(0, Math.min(40, Math.round(score ?? 40)));
}

// Kết thúc bài: điểm cuối và đạt hay không (cần ≥ 80)
export function finishDriveRun(run, score) {
  run.score = Math.max(0, Math.round(score));
  run.phase = run.score >= DRIVE_PASS_SCORE ? 'pass' : 'fail';
  return run.phase === 'pass';
}

// ---------------------------------------------------------------------------------------------
// Lùi rơ moóc (SC5): nên đánh lái về bên nào. Dương = phải, âm = trái.
//   lat   : rơ moóc lệch tim ô (m, theo +z)      ang : góc của rơ moóc so với ô (rad)
//   hitch : góc gập giữa rơ moóc và đầu kéo (rad)
// Muốn đuôi rơ moóc sang một bên thì lúc lùi phải đánh lái về bên ngược lại; khi đuôi đã hướng đúng thì trả lái để bám theo.
// ---------------------------------------------------------------------------------------------
const clampTo = (v, m) => Math.max(-m, Math.min(m, v));
export function backingCoach({ lat, ang, hitch }) {
  const wantAng = clampTo(-lat * 0.30, 0.42);
  const wantHitch = clampTo((wantAng - ang) * 1.6, 0.5);
  return clampTo((wantHitch - hitch) * 1.8, 0.52);
}

// Điểm cần tới ở bước hiện tại (cho mũi tên chỉ đường, vòng sáng 3D và bản đồ nhỏ)
export function driveTarget(run) {
  const def = run && driveScenario(run.id);
  if (!def || (run.phase !== 'drive' && run.phase !== 'brief')) return null;
  const st = def.steps[run.step];
  if (!st || st.k === 'ext') return null;
  if (st.k === 'hold' || st.k === 'clear') return def.hold ? { x: def.hold.line.x, z: def.hold.line.z, kind: 'hold', r: 2.2 } : null;
  return { x: st.x, z: st.z, kind: st.k === 'stop' ? 'hold' : 'go', r: st.k === 'stop' ? 2.2 : Math.min(4, st.r) };
}
