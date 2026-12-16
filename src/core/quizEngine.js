// Bộ máy ôn thi (không đụng tới giao diện, nên chạy thử được bằng Node: scripts/check_quiz_engine.mjs)
//  - Ôn ngắt quãng: câu sai quay lại ngay trong ngày, rồi 1 → 3 → 7 → 14 ngày; đúng đủ các lần thì rời danh sách.
//  - Đề thi: tính giờ theo mốc kết thúc, lưu trong máy, nên rời màn hình hay tải lại trang không mất bài.
//  - Đề 1号/2号 theo đúng số câu, thời gian và mốc đỗ của 試験実施要領 (MLIT, áp dụng từ 2026-08-01).
import { appState, saveState, dayIndex } from './state.js';
import { shuffled } from './drillUtil.js';

// ---------- Ôn ngắt quãng ----------
// Ngăn 1 = đến hạn ngay; trả lời đúng khi đến hạn thì lên ngăn kế và chờ số ngày tương ứng.
export const REVIEW_DAYS = [0, 0, 1, 3, 7, 14];
export const LAST_BOX = REVIEW_DAYS.length - 1;

export function learnRec(qid) {
  return (appState.learn && appState.learn[qid]) || null;
}

function ensureRec(qid) {
  if (!appState.learn) appState.learn = {};
  if (!appState.learn[qid]) appState.learn[qid] = { n: 0, c: 0, l: 0, b: 0, d: 0 };
  return appState.learn[qid];
}

export function queueForReview(qid, today = dayIndex()) {
  const r = ensureRec(qid);
  r.b = 1;
  r.d = today;
}

// Ghi lại một câu trả lời. Trả về trạng thái ôn mới để màn hình báo "gặp lại sau N ngày".
export function recordAnswer(qid, ok, today = dayIndex()) {
  const r = ensureRec(qid);
  r.n += 1;
  r.l = ok ? 1 : 0;
  if (ok) r.c += 1;
  const qs = appState.quizStats;
  qs.answered += 1;
  if (ok) qs.correct += 1;
  bumpDaily(ok, today);
  if (!ok) {
    r.b = 1;
    r.d = today;
  } else if (r.b > 0 && r.d <= today) {
    if (r.b >= LAST_BOX) { r.b = 0; r.d = 0; }
    else { r.b += 1; r.d = today + REVIEW_DAYS[r.b]; }
  }
  return { inQueue: r.b > 0, days: r.b > 0 ? Math.max(0, r.d - today) : 0, retired: ok && r.b === 0 };
}

export function dueIds(today = dayIndex()) {
  return Object.entries(appState.learn || {})
    .filter(([, r]) => r.b > 0 && r.d <= today)
    .sort((a, b) => (a[1].d - b[1].d) || (a[1].b - b[1].b))
    .map(([id]) => id);
}
export function queueIds() {
  return Object.entries(appState.learn || {}).filter(([, r]) => r.b > 0)
    .sort((a, b) => a[1].d - b[1].d).map(([id]) => id);
}
export function nextDueIn(today = dayIndex()) {
  const future = Object.values(appState.learn || {}).filter(r => r.b > 0 && r.d > today).map(r => r.d - today);
  return future.length ? Math.min(...future) : null;
}

// Tiến độ của một nhóm câu: đã làm bao nhiêu, lần gần nhất đúng bao nhiêu.
export function listProgress(questions) {
  let done = 0, ok = 0;
  questions.forEach(q => { const r = learnRec(q.id); if (r && r.n > 0) { done += 1; if (r.l) ok += 1; } });
  return { total: questions.length, done, ok };
}
// Mở lại một chủ đề thì vào ngay câu chưa làm đầu tiên; làm hết rồi thì vào câu lần trước còn sai.
export function firstOpenIndex(questions) {
  const unseen = questions.findIndex(q => !(learnRec(q.id) || {}).n);
  if (unseen >= 0) return unseen;
  const wrong = questions.findIndex(q => !(learnRec(q.id) || {}).l);
  return wrong >= 0 ? wrong : 0;
}

// ---------- Mục tiêu trong ngày ----------
export const DAILY_GOAL = 20;
function bumpDaily(ok, today) {
  const d = appState.daily && appState.daily.d === today ? appState.daily : { d: today, n: 0, c: 0 };
  d.n += 1;
  if (ok) d.c += 1;
  appState.daily = d;
  const s = appState.streak || { last: 0, len: 0 };
  if (s.last !== today) appState.streak = { last: today, len: s.last === today - 1 ? s.len + 1 : 1 };
}
export function todayStats(today = dayIndex()) {
  const d = appState.daily && appState.daily.d === today ? appState.daily : { n: 0, c: 0 };
  const s = appState.streak || { last: 0, len: 0 };
  return { n: d.n, c: d.c, goal: DAILY_GOAL, streak: s.last >= today - 1 ? s.len : 0 };
}

// ---------- Đề thi ----------
// pool = tên nhóm câu (quizModule gắn danh sách thật); mix = số câu mỗi chủ đề, bỏ trống = chia theo tỉ lệ.
export const EXAM_PRESETS = {
  ssw1_w: { n: 30, min: 45, pass: 20, pool: 'ssw1_written', mix: { turnaround: 9, cargo: 8, safety: 9, pax: 4 }, official: true, stage: 'tg1' },
  ssw1_p: { n: 15, min: 30, pass: 10, pool: 'ssw1_practical', official: true, stage: 'tg1' },
  ssw2_w: { n: 45, min: 60, pass: 30, pool: 'ssw2_written', official: true, stage: 'tg2' },
  ssw2_p: { n: 20, min: 40, pass: 13, pool: 'ssw2_practical', official: true, stage: 'tg2' },
  ngo: { n: 30, min: 25, pass: 24, pool: 'ngo', stage: 'gse' },
  ngo_all: { n: 52, min: 40, pass: 42, pool: 'ngo', stage: 'gse' },
  cargo: { n: 20, min: 25, pass: 14, pool: 'cargo', stage: 'cargo' },
  sprint: { n: 15, min: 15, pass: 10, pool: 'ssw1_written', mix: { turnaround: 5, cargo: 4, safety: 4, pax: 2 }, stage: 'tg1' }
};

// Chia n câu cho các chủ đề theo tỉ lệ số câu có sẵn (phần dư lớn nhất được làm tròn lên).
function proportionalMix(pool, n) {
  const size = {};
  pool.forEach(q => { size[q.topic] = (size[q.topic] || 0) + 1; });
  const rows = Object.entries(size).map(([tp, s]) => ({ tp, s, exact: (s / pool.length) * n }));
  rows.forEach(r => { r.k = Math.floor(r.exact); });
  let left = n - rows.reduce((a, r) => a + r.k, 0);
  [...rows].sort((a, b) => (b.exact - b.k) - (a.exact - a.k)).forEach(r => { if (left > 0) { r.k += 1; left -= 1; } });
  return Object.fromEntries(rows.map(r => [r.tp, r.k]));
}

// Rút đề: đủ tỉ lệ chủ đề, ưu tiên câu không nằm trong đề lần trước.
export function drawExam(pool, n, mix = null, avoidIds = [], rnd = Math.random) {
  const want = Math.min(n, pool.length);
  const avoid = new Set(avoidIds);
  const fresh = qs => { const s = shuffled(qs, rnd); return [...s.filter(q => !avoid.has(q.id)), ...s.filter(q => avoid.has(q.id))]; };
  const plan = mix || proportionalMix(pool, want);
  const picked = [];
  Object.entries(plan).forEach(([tp, k]) => { picked.push(...fresh(pool.filter(q => q.topic === tp)).slice(0, k)); });
  const have = new Set(picked.map(q => q.id));
  fresh(pool.filter(q => !have.has(q.id))).forEach(q => { if (picked.length < want) picked.push(q); });
  return shuffled(picked.slice(0, want), rnd);
}

export function startExam(presetId, pool, now = Date.now(), rnd = Math.random) {
  const p = EXAM_PRESETS[presetId];
  const last = (appState.examSeen || {})[presetId] || [];
  const qs = drawExam(pool, p.n, p.mix || null, last, rnd);
  appState.examSeen = { ...(appState.examSeen || {}), [presetId]: qs.map(q => q.id) };
  appState.examRun = { p: presetId, ids: qs.map(q => q.id), ans: {}, flag: {}, i: 0, start: now, end: now + p.min * 60000, left: null };
  saveState();
  return appState.examRun;
}

export function examLeftMs(run = appState.examRun, now = Date.now()) {
  if (!run) return 0;
  return run.left != null ? run.left : Math.max(0, run.end - now);
}
export function pauseExam(now = Date.now()) {
  const run = appState.examRun;
  if (!run || run.left != null) return;
  run.left = Math.max(0, run.end - now);
  saveState();
}
export function resumeExam(now = Date.now()) {
  const run = appState.examRun;
  if (!run || run.left == null) return;
  run.end = now + run.left;
  run.left = null;
  saveState();
}
export function dropExam() { appState.examRun = null; saveState(); }

// Mốc đỗ đúng theo số câu thật của đề (đề ngắn hơn chuẩn vì thiếu câu thì tính theo tỉ lệ).
export function passMark(presetId, count) {
  const p = EXAM_PRESETS[presetId];
  return count >= p.n ? p.pass : Math.ceil((p.pass / p.n) * count);
}

// Chấm bài: ghi lịch sử, điểm cao nhất, đưa câu sai vào danh sách ôn.
export function finishExam(byId, now = Date.now()) {
  const run = appState.examRun;
  if (!run) return null;
  const today = dayIndex(now);
  const qs = run.ids.map(id => byId[id]).filter(Boolean);
  let c = 0, answered = 0;
  const topics = {};
  qs.forEach(q => {
    const pick = run.ans[q.id];
    const ok = pick === q.ans;
    if (pick !== undefined) { answered += 1; recordAnswer(q.id, ok, today); }
    if (ok) c += 1;
    const tp = topics[q.topic] || (topics[q.topic] = { total: 0, ok: 0 });
    tp.total += 1;
    if (ok) tp.ok += 1;
  });
  // Câu bỏ trống chỉ đưa vào danh sách ôn khi bài đã làm được quá nửa (tránh nộp nhầm làm đầy danh sách).
  if (answered * 2 >= qs.length) qs.forEach(q => { if (run.ans[q.id] === undefined) queueForReview(q.id, today); });
  const pass = passMark(run.p, qs.length);
  const pct = qs.length ? Math.round((c / qs.length) * 100) : 0;
  const res = { t: now, p: run.p, c, n: qs.length, pass, pct, ok: qs.length > 0 && c >= pass, answered, sec: Math.round((EXAM_PRESETS[run.p].min * 60000 - examLeftMs(run, now)) / 1000), topics };
  appState.examHistory = [{ t: res.t, p: res.p, c, n: res.n, ok: res.ok }, ...(appState.examHistory || [])].slice(0, 40);
  appState.examBest = appState.examBest || {};
  const prev = appState.examBest[run.p];
  if (!prev || pct > prev.pct) appState.examBest[run.p] = { pct, c, n: res.n, ok: res.ok || !!(prev && prev.ok) };
  else if (res.ok) prev.ok = true;
  appState.examLast = { ...run, left: 0, res };
  appState.examRun = null;
  // Các chỉ số cũ vẫn được giữ cho bảng tiến độ và bản sao lưu
  const st = EXAM_PRESETS[run.p].stage, qst = appState.quizStats;
  const key = st === 'tg1' ? 'bestExam' : st === 'tg2' ? 'bestTg2Exam' : st === 'gse' ? 'bestNgoExam' : 'bestCargoExam';
  if (qst[key] == null || pct > qst[key]) qst[key] = pct;
  saveState();
  return res;
}

// Đã đỗ cả hai phần (学科 + 実技) của đề chính thức chưa
export function officialPassed(stage) {
  const b = appState.examBest || {};
  if (stage === 'tg1') return !!(b.ssw1_w && b.ssw1_w.ok && b.ssw1_p && b.ssw1_p.ok);
  if (stage === 'tg2') return !!(b.ssw2_w && b.ssw2_w.ok && b.ssw2_p && b.ssw2_p.ok);
  return false;
}
