// Global State, LocalStorage Persistence, Pure Trilingual JA/VI/EN i18n Helper, Theme & Progress Badges
import { computeOverallProgress } from './progress.js';

export const STORAGE_KEY = 'aviation_ops_sim_jp_pro_v3';

export const DEFAULT_STATE = {
  lang: 'ja', // 'ja' | 'vi' | 'en'
  theme: 'dark',
  unit: 'kg',
  livery: 'ANA', // 'ANA' | 'JAL' | 'PEACH' | 'JETSTAR'
  activeModule: 'dashboard',
  wbSolved: [],
  taBestScore: null,
  taCompleted: 0,
  paxSolved: [],
  cargoSolved: [],
  uldSolved: [],
  safetyChecked: {},
  safetyReports: [],
  quizStats: { answered: 0, correct: 0, bestExam: null, bestNgoExam: null, bestTg2Exam: null, bestCargoExam: null },
  srsWrong: {}, // bản cũ: được chuyển sang `learn` khi mở app
  learn: {}, // mỗi câu: { n: số lần làm, c: số lần đúng, l: lần cuối đúng?, b: ngăn ôn, d: ngày đến hạn }
  quizBookmarks: {},
  quizShowJa: true, // giao diện VI/EN: hiện kèm câu tiếng Nhật (đề thật bằng tiếng Nhật)
  examInJa: true, // làm đề thi bằng tiếng Nhật như thi thật
  examRun: null,
  examLast: null,
  examHistory: [],
  examBest: {},
  examSeen: {},
  examDate: '',
  daily: { d: 0, n: 0, c: 0 },
  streak: { last: 0, len: 0 },
  airport3dSolved: [],
  driveBest: {}, // điểm cao nhất từng bài lái xe: { SC1: 95, … }
  opsBestMarshal: 0,
  opsBestLightGun: 0,
  opsBestPhonetic: 0,
  opsBestPaxCounter: 0,
  opsPushbackDone: false,
  dgrSegBest: 0,
  notocAuditDone: false,
  wbLmcBest: 0,
  safetyDrillBest: 0,
  exam3dBest: null,
  userLevel: 'basic', // 'basic' (Người mới: giao diện gọn) | 'pro' (đầy đủ công cụ)
  activeStage: 'tg1', // current roadmap stage: 'tg1' | 'gse' | 'cargo' | 'tg2'
  navItem: null,
  stageOpen: {},
  marshalDrillPassed: false,
  shiftClock: { dayId: 'DAY1', clockMin: 360, speed: 5, paused: false },
  shiftHistory: [],
  activeShift: null,
  a3dResume: null
};

function clone(obj) {
  return typeof structuredClone === 'function' ? structuredClone(obj) : JSON.parse(JSON.stringify(obj));
}

// Số thứ tự của ngày theo giờ máy (đổi lúc 0 giờ địa phương), dùng cho lịch ôn và mục tiêu trong ngày
export function dayIndex(ts = Date.now()) {
  return Math.floor((ts - new Date(ts).getTimezoneOffset() * 60000) / 86400000);
}

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

// Nhận dữ liệu cũ, file sao lưu hoặc dữ liệu hỏng: trường nào sai kiểu thì trả về giá trị mặc định,
// để một file nhập lỗi không làm app trắng màn hình.
export function normalizeState(parsed) {
  const base = clone(DEFAULT_STATE);
  if (!isObj(parsed)) return base;
  const out = { ...base, ...parsed };
  Object.entries(base).forEach(([k, def]) => {
    const v = out[k];
    if (Array.isArray(def)) { if (!Array.isArray(v)) out[k] = def; }
    else if (isObj(def)) { out[k] = isObj(v) ? { ...def, ...v } : def; }
    else if (typeof def === 'number') { if (!Number.isFinite(v)) out[k] = def; }
    else if (typeof def === 'boolean') { out[k] = typeof v === 'boolean' ? v : def; }
    else if (typeof def === 'string') { if (typeof v !== 'string') out[k] = def; }
    else if (def === null) { if (v === undefined) out[k] = null; }
  });
  if (!['ja', 'vi', 'en'].includes(out.lang)) out.lang = 'ja';
  if (!['dark', 'light'].includes(out.theme)) out.theme = 'dark';
  if (!['basic', 'pro'].includes(out.userLevel)) out.userLevel = 'basic';
  if (out.examRun && !(isObj(out.examRun) && Array.isArray(out.examRun.ids) && isObj(out.examRun.ans))) out.examRun = null;
  // Danh sách câu sai của bản cũ → lịch ôn mới, đến hạn ngay hôm nay
  Object.entries(out.srsWrong).forEach(([id, cnt]) => {
    if (!out.learn[id]) out.learn[id] = { n: Number(cnt) || 1, c: 0, l: 0, b: 1, d: dayIndex() };
  });
  out.srsWrong = {};
  // Bản cũ lưu bài lùi rơ moóc là "SC5_BAY" và có các nhiệm vụ ẩn M1–M3
  if (out.airport3dSolved.includes('SC5_BAY')) out.airport3dSolved.push('SC5');
  out.airport3dSolved = [...new Set(out.airport3dSolved)].filter(id => /^SC[1-6]$/.test(id));
  return out;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
      || localStorage.getItem('aviation_ops_sim_jp_pro_v2')
      || localStorage.getItem('aviation_ops_sim_jp_v1');
    return raw ? normalizeState(JSON.parse(raw)) : clone(DEFAULT_STATE);
  } catch {
    return clone(DEFAULT_STATE);
  }
}

export let appState = loadState();

export function resetState() {
  // Xoá tiến độ học nhưng giữ ngôn ngữ, giao diện và cấp độ đang dùng
  const { lang, theme, userLevel, livery } = appState;
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  appState = { ...clone(DEFAULT_STATE), lang, theme, userLevel, livery };
  saveState();
}

export function replaceState(parsed) {
  if (!isObj(parsed) || !('quizStats' in parsed || 'lang' in parsed)) throw new Error('not a backup file');
  appState = normalizeState(parsed);
  saveState();
}

export function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch {}
  updateProgressBadges();
}

// Pure single-language selector — zero accidental mixing across JA / VI / EN
export function t(ja, vi, en) {
  if (appState.lang === 'ja') return ja;
  if (appState.lang === 'en') return en !== undefined && en !== null && en !== '' ? en : (vi || ja);
  return vi !== undefined && vi !== null && vi !== '' ? vi : ja;
}

// Kept as alias for clean single-language rendering (no forced JA + VI mixing)
export function bi(ja, vi, en) {
  return t(ja, vi, en);
}

export const STATIC_I18N = {
  brandSub: ['特定技能・NGO構内運転・搭載', 'Kỹ năng đặc định · Lái xe NGO · Xếp hàng', 'SSW · NGO driving · Loading'],
  grpHub: ['運用ハブ', 'TRUNG TÂM ĐIỀU HÀNH', 'COMMAND HUB'],
  grpSim: ['運航 ＆ 3Dシミュレーション', 'MÔ PHỎNG BAY & 3D', 'FLIGHT & 3D SIMULATION'],
  grpOps: ['ランプ・旅客・貨物実務', 'NGHIỆP VỤ SÂN ĐỖ & HÀNG HÓA', 'RAMP, PAX & CARGO OPS'],
  grpExam: ['試験対策 ＆ 現場訓練', 'ÔN THI & THỰC HÀNH', 'EXAM & FIELD DRILLS'],
  navDashboard: ['フライト運用ハブ', 'Trung tâm Điều hành', 'Flight Ops Hub'],
  navWb: ['重量重心・搭載計画 (10機)', 'Weight & Balance (10 tàu bay)', 'Weight & Balance (10 Fleet)'],
  navAirport3d: ['3D空港・NGO運転実習', 'Sân bay 3D & Lái xe NGO', '3D Airport & NGO Driving'],
  navTurnaround: ['ターンアラウンド (5空港)', 'Turnaround (5 sân bay Nhật)', 'Turnaround (5 JP Airports)'],
  navPax: ['旅客サービス・PRM', 'Dịch vụ Hành khách & PRM', 'Passenger Service & PRM'],
  navCargo: ['貨物・3D ULDビルドアップ・DGR', 'Đóng hàng ULD 3D, Hàng hóa & DGR', '3D ULD Buildup, Cargo & DGR'],
  navSafety: ['安全管理・FOD・SMS', 'An toàn Sân đỗ, FOD & SMS', 'Safety, FOD & SMS'],
  navQuiz: ['特定技能＆NGO運転試験', 'Ôn thi Hàng không & Bằng lái NGO', 'SSW & NGO Driving Exams'],
  navOps: ['合図・無線・ライトガン・辞典', 'Tín hiệu, Light Gun, Radio & Từ điển', 'Signals, Light Gun, Radio & Dict'],
  readinessLbl: ['総合習熟度', 'Mức độ sẵn sàng', 'Overall readiness'],
  btnReset: ['学習記録を消す', 'Xóa tiến độ học', 'Reset progress'],
  btnExport: ['保存', 'Sao lưu', 'Back up'],
  btnImport: ['読込', 'Khôi phục', 'Restore'],
  cmdkTrigger: ['🔍 クイック検索・移動…', '🔍 Tìm nhanh / Nhảy mục…', '🔍 Quick Jump / Search…'],
  cmdkPlaceholder: [
    '機種 (B77F)・空港 (NGO/CTS)・シナリオ (S12)・用語 (ERA/ILS/FOD) を検索…',
    'Tìm máy bay (B77F), sân bay (NGO/CTS), kịch bản (S12), thuật ngữ (ERA/ILS/FOD)…',
    'Search aircraft (B77F), airport (NGO/CTS), scenario (S12), or term (ERA/ILS/FOD)…'
  ],
  wbAircraftLbl: ['機種選択 (10機種):', 'Chọn dòng tàu bay (10 loại):', 'Aircraft (10 Fleet):'],
  wbSplit3dBtn: ['🖥 3D分割ライブ表示', '🖥 Xem 3D song song', '🖥 Split 3D Live Preview'],
  wbOpen3dBtn: ['🛫 3D離陸シミュレーション', '🛫 Mở mô phỏng cất cánh 3D', '🛫 Full 3D Takeoff Sim'],
  wbPrintBtn: ['🖨 ロードシート印刷', '🖨 In Load Sheet', '🖨 Print Load Sheet'],
  wbTestsBtn: ['🧪 計算の自己診断', '🧪 Tự kiểm tra công thức', '🧪 Formula self-test'],
  wbScenarioLbl: ['実務シナリオ (14題):', 'Kịch bản thực hành (14 bài):', 'Scenario (14 Cases):'],
  wbLoadScBtn: ['シナリオ読込', 'Tải kịch bản', 'Load Case'],
  wbVerifyScBtn: ['✓ 合格判定', '✓ Chấm đạt chuẩn', '✓ Verify Pass'],
  wbHintBtn: ['💡 ヒント', '💡 Gợi ý', '💡 Hint'],
  wbAutofixBtn: ['✨ 自動修正', '✨ Cân bằng mẫu', '✨ Auto-Fix'],
  wbSplit3dLabel: ['THREE.JS PBR リアルタイム連動（重心・機首角・滑走路）', 'THREE.JS PBR ĐỒNG BỘ TRỰC TIẾP (TRỌNG TÂM · GÓC NGẨNG · ĐƯỜNG BĂNG)', 'LIVE THREE.JS PBR · CG / PITCH / RUNWAY SYNC'],
  wbWeatherTitle: ['🌦 気象・滑走路パフォーマンス条件', '🌦 Điều kiện Thời tiết & Hiệu năng Đường băng', '🌦 Weather & Runway Performance'],
  wbEnvApLbl: ['離陸空港・滑走路', 'Sân bay & Đường băng', 'Airport Runway'],
  wbEnvSurfLbl: ['滑走路路面状態', 'Tình trạng mặt đường băng', 'Runway Surface'],
  wbEnvOatLbl: ['外気温 OAT (°C)', 'Nhiệt độ ngoài trời OAT (°C)', 'Outside Air Temp (°C)'],
  wbEnvWindLbl: ['向かい風(+) / 追い風(-) (kt)', 'Gió ngược (+) / Gió xuôi (-) (kt)', 'Head(+) / Tail(-) Wind (kt)'],
  wbDowTitle: ['⚖ 基本重量・燃料設定', '⚖ Trọng lượng rỗng (DOW) & Nhiên liệu', '⚖ Operating Weight & Fuel'],
  wbDowLbl: ['運航自重 DOW', 'Trọng lượng rỗng DOW', 'Dry Operating Weight'],
  wbDowArmLbl: ['DOW アーム (m)', 'Cánh tay đòn DOW (m)', 'DOW Arm (m)'],
  wbBlockFuelLbl: ['搭載燃料 (Block Fuel)', 'Nhiên liệu Block Fuel', 'Block Fuel'],
  wbTaxiFuelLbl: ['地上走行燃料 (Taxi Fuel)', 'Nhiên liệu chạy lăn (Taxi)', 'Taxi Fuel'],
  wbTripFuelLbl: ['消費燃料 (Trip Fuel)', 'Nhiên liệu bay (Trip)', 'Trip Fuel'],
  wbPaxWtLbl: ['旅客標準重量', 'Trọng lượng TB hành khách', 'Avg Pax Weight'],
  wbPaxZonesLbl: ['客室ゾーン別 旅客数 (Zone A/B/C)', 'Số hành khách theo khoang (Zone A/B/C)', 'Passengers by Cabin Zone (A/B/C)'],
  wbHoldsLbl: ['貨物室・手荷物・バラ貨物', 'Hầm hàng rời & Hành lý (Lower Deck / Bulk)', 'Cargo Holds (Bulk / Lower Deck)'],
  wbUldsLbl: ['ULD コンテナ・パレット搭載', 'Container & Pallet ULD', 'ULD Containers & Pallets'],
  wbMiscalcTitle: ['🚨 誤計算・LMC未申告シミュレーション', '🚨 Mô phỏng Tính sai Tải & Quên khai báo LMC', '🚨 Miscalculation & Unreported LMC Lab'],
  wbErrAftLbl: ['後方貨物室 未申告重量:', 'Hàng hầm sau quên khai báo:', 'Unreported AFT Cargo:'],
  wbErrFwdLbl: ['前方貨物室 未申告重量:', 'Hàng hầm trước quên khai báo:', 'Unreported FWD Cargo:'],
  wbEfbTitle: ['📊 EFB リアルタイム計器 ＆ CGエンベロープ', '📊 Đồng hồ EFB trực tiếp & Biểu đồ Trọng tâm CG', '📊 Live EFB Gauges & CG Envelope'],
  wbLoadsheetTitle: ['📄 模擬ロードシート ＆ 搭載指示書 (LIR)', '📄 Bảng Cân bằng tải mẫu (Load Sheet & LIR)', '📄 Simulated Load Sheet & LIR'],
  wbTestsTitle: ['🧪 W&B 物理計算・異常判定ユニットテスト', '🧪 Kiểm thử Đơn vị Vật lý W&B', '🧪 W&B Physics & Consequence Unit Tests'],
  footerDisclaimer: [
    '⚠ 教育・訓練専用シミュレーター（実際の運航・搭載計画には使用できません）· Aviation Ops Sim JP Pro',
    '⚠ Chỉ phục vụ huấn luyện & ôn thi (Không dùng cho điều độ bay thực tế) · Aviation Ops Sim JP Pro',
    '⚠ Training Simulation Only (Not for Real Flight Dispatch or Aircraft Loading) · Aviation Ops Sim JP Pro'
  ],
  footerCopyright: [
    '© 2026 Aviation Ops Sim JP Pro　本アプリの教材・問題・解説は作者が調査・作成したものです。無断転載・複製、およびAIの学習への利用を禁じます。',
    '© 2026 Aviation Ops Sim JP Pro · Nội dung, câu hỏi và giải thích do tác giả tự nghiên cứu và biên soạn. Không sao chép, đăng lại hay dùng để huấn luyện AI khi chưa được phép.',
    '© 2026 Aviation Ops Sim JP Pro · Original training content researched and written by the author. No copying, republishing or use for AI training without permission.'
  ]
};

export function applyStaticI18n() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = appState.lang;
  const idx = appState.lang === 'ja' ? 0 : (appState.lang === 'vi' ? 1 : 2);
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const entry = STATIC_I18N[el.dataset.i18n];
    if (entry) el.textContent = entry[idx];
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const entry = STATIC_I18N[el.dataset.i18nTitle];
    if (entry) { el.title = entry[idx]; el.setAttribute('aria-label', entry[idx]); }
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const entry = STATIC_I18N[el.dataset.i18nPlaceholder];
    if (entry) el.placeholder = entry[idx];
  });
}

export function applyTheme() {
  const isDark = appState.theme === 'dark';
  if (document.body) document.body.classList.toggle('theme-dark', isDark);
  const btn = document.getElementById('btn-theme-toggle');
  if (btn) {
    btn.textContent = isDark
      ? t('☀ ライト', '☀ Sáng', '☀ Light')
      : t('🌙 ダーク', '🌙 Tối EFB', '🌙 EFB Dark');
  }
}

export function updateProgressBadges() {
  if (typeof document === 'undefined') return;
  const overall = computeOverallProgress();
  const badge = document.getElementById('badge-dashboard');
  if (badge) badge.textContent = `${overall}%`;
  const bar = document.getElementById('overall-bar');
  if (bar) bar.style.width = `${overall}%`;
}
