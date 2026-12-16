// Lịch quay đầu tàu bay: các đội làm song song, mỗi việc bắt đầu ngay khi việc bắt buộc trước nó xong.
// (Trước đây app cộng dồn thời gian 12 bước = 69 phút, nên làm đúng hết vẫn bị tính trễ.)
import { TA_STEPS } from '../data/airports.js';

const STEP = Object.fromEntries(TA_STEPS.map(s => [s.id, s]));
// Xe hút vệ sinh và xe nước sạch không làm cùng lúc (giữ vệ sinh nước uống)
export const TA_EXCLUSIVE = [['lav', 'water']];

export function planStep(id, sched = {}) {
  const st = STEP[id];
  let s = Math.max(0, ...st.req.map(r => (sched[r] ? sched[r].e : 0)));
  TA_EXCLUSIVE.filter(p => p.includes(id)).forEach(p => p.filter(x => x !== id && sched[x]).forEach(o => {
    if (s < sched[o].e && s + st.duration > sched[o].s) s = sched[o].e;
  }));
  return { s, e: s + st.duration };
}
export const spanOf = (sched = {}) => Math.max(0, ...Object.values(sched).map(x => x.e));

// Đường găng: chuỗi việc nối tiếp nhau quyết định tổng thời gian
export function criticalIds(sched = {}) {
  const span = spanOf(sched), out = new Set();
  const walk = id => {
    if (out.has(id)) return;
    out.add(id);
    const deps = [...STEP[id].req, ...TA_EXCLUSIVE.filter(p => p.includes(id)).flat().filter(x => x !== id)];
    deps.filter(r => sched[r] && sched[r].e === sched[id].s).forEach(walk);
  };
  Object.keys(sched).filter(id => sched[id].e === span).forEach(walk);
  return out;
}

// Điểm cuối: bắt đầu từ điểm an toàn, mỗi phút trễ trừ 2 điểm
export const turnaroundScore = (safety, totalMin, targetMin) => Math.max(0, Math.round(safety - Math.max(0, totalMin - targetMin) * 2));
