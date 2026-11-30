// =====================================================================
// T06 PART C — SHIFT DUTY & MISSIONS ENGINE (8 ROLES · KY · EVENTS · SCORING)
// =====================================================================
// Operational references:
//   - KY (危険予知) pre-shift briefing & lightning stop-work (雷警報: suspend ramp work within 10km/when alert issued):
//     JEAE GHtext_1 p.16–19, sws_ii_GH p.125–129, Centrair NGO Safety Manual.
//   - Positive Passenger Bag Matching (PPBM / No-show offload): ICAO Annex 17 / MLIT Aviation Security.
//   - Undeclared DGR (UN3480 Lithium-ion): IATA DGR Sec 1.4 / 9.1.
import { appState, saveState, t } from '../core/state.js';
import { isPro } from '../core/roadmap.js';
import {
  SCHEDULE_DAYS, SHIFT_DEFS, SHIFT_ROLES,
  getScheduleDay, getRotationsForShift, parseTimeMin, formatTimeMin
} from '../data/flightSchedule.js';
import { ensureShiftClock, startScheduleClockLoop, stopScheduleClockLoop } from './scheduleModule.js';

let _nav = null;
const shiftUI = {
  selDayId: 'DAY1',
  selShiftId: 'early',
  selRoleId: 'marshaller',
  kyAnswers: {},
  handoverSel: {},
  checkTaskId: null,
  checkWrong: false
};

// S2: Real completion callback matching BOTH mod & sub; score === null records severe safety fault mid-drill
export function reportShiftTaskResult(mod, subOrScore, scoreOrErrs, errsOrSevere, maybeSevere) {
  const sh = appState.activeShift;
  if (!sh || sh.phase !== 'active') return false;

  let sub = null, score = 85, safetyErrors = 0, severeReason = null;
  if (typeof subOrScore === 'number' || subOrScore === null && typeof scoreOrErrs === 'number' && maybeSevere === undefined && errsOrSevere !== undefined && typeof errsOrSevere !== 'number') {
    // Legacy 4-arg call (mod, score, safetyErrors, severeReason)
    score = subOrScore;
    safetyErrors = scoreOrErrs || 0;
    severeReason = errsOrSevere || null;
  } else {
    sub = subOrScore || null;
    score = scoreOrErrs;
    safetyErrors = errsOrSevere || 0;
    severeReason = maybeSevere || null;
  }

  // Always record severe safety violations immediately during an active shift
  if (severeReason) {
    sh.safetyErrors = (sh.safetyErrors || 0) + Math.max(1, safetyErrors || 1);
    sh.severeErrors = sh.severeErrors || [];
    const key = severeReason.ja || severeReason.en || String(severeReason);
    if (!sh.severeErrors.some(e => (e.ja || e.en) === key)) {
      sh.severeErrors.push(severeReason);
    }
    saveState();
    if (score === null || score === undefined) return true;
  }

  if (!sh.currentTaskId) return false;
  const task = (sh.tasks || []).find(tk => tk.id === sh.currentTaskId);
  if (!task || task.status === 'done_ontime' || task.status === 'done_late') return false;
  if (mod && task.target && task.target.mod !== mod) return false;
  if (sub && task.target && task.target.sub && task.target.sub !== sub) return false;

  const clk = ensureShiftClock();
  const isLate = clk.clockMin > task.dueMin + 2;
  task.status = isLate ? 'done_late' : 'done_ontime';
  task.score = Math.max(0, Math.min(100, Math.round(score)));
  task.completedAt = Math.round(clk.clockMin);
  if (!severeReason && safetyErrors) sh.safetyErrors = (sh.safetyErrors || 0) + safetyErrors;
  sh.currentTaskId = null;
  saveState();
  return true;
}

if (typeof window !== 'undefined') {
  window.__reportShiftTaskResult = reportShiftTaskResult;
}

export function initShiftModule(nav) {
  _nav = nav;
}

export function openShiftPreset(roleId, shiftId = 'early') {
  if (roleId && SHIFT_ROLES.some(r => r.id === roleId)) shiftUI.selRoleId = roleId;
  if (shiftId && SHIFT_DEFS[shiftId]) shiftUI.selShiftId = shiftId;
  renderShiftModule();
}

const KY_QUESTIONS = [
  {
    id: 'ky_era',
    qJa: '【KY①】到着機がスポット進入中（赤ビーコン点灯中）。GSE車両はどこで待機すべき？',
    qVi: '【KY①】Máy bay đang lăn vào spot (đèn beacon đỏ đang sáng). Xe GSE phải đứng chờ ở đâu?',
    qEn: '【KY①】Inbound aircraft entering stand (red beacon ON). Where must GSE wait?',
    opts: [
      { ok: true,  ja: '赤線ERA外の白破線ESAで停止し、輪止め完了と消灯を確認後に進入する', vi: 'Dừng ngoài vạch đỏ ERA trong ô trắng ESA, chờ chèn bánh và tắt beacon rồi mới vào', en: 'Hold outside red ERA in white ESA bay until chocks are set and beacon is OFF' },
      { ok: false, ja: '作業短縮のため翼端付近のERA内まで先に前進し、停止線前で待機する', vi: 'Tiến sẵn vào trong vùng ERA gần đầu cánh để tiết kiệm thời gian bốc xếp hành lý', en: 'Pre-position inside the ERA near wingtip area to save turnaround loading time' }
    ]
  },
  {
    id: 'ky_wx',
    qJa: '【KY②】業務中に「雷警報（ランプ作業中止）」が発令された場合の正しい行動は？',
    qVi: '【KY②】Khi có "Cảnh báo sét (dừng làm việc ngoài sân đỗ)" trong ca, hành động đúng là gì?',
    qEn: '【KY②】When a Lightning Ramp-Closure Alert is issued during shift, what is the correct action?',
    opts: [
      { ok: false, ja: '定時出発を優先し、給油・ヘッドセット接続と手荷物搭載だけは続行する', vi: 'Ưu tiên đúng giờ bay, vẫn tiếp tục nạp nhiên liệu, đeo headset và xếp hành lý', en: 'Prioritize on-time departure and continue fueling, headset ops and baggage loading' },
      { ok: true,  ja: '直ちに屋外作業・給油・ヘッドセット接続を中止し、安全な屋内へ避難する', vi: 'Lập tức dừng mọi việc ngoài trời (gồm nạp nhiên liệu, headset) và sơ tán vào nhà', en: 'Immediately suspend all outdoor ramp work, fueling and headset ops and shelter indoors' }
    ]
  }
];

const SHIFT_EVENTS_POOL = [
  {
    id: 'ev_delay20',
    kind: 'delay',
    titleJa: '⏰ 遅延発生：到着便が20分遅延（ETA変更）',
    titleVi: '⏰ Chuyến bay đến trễ 20 phút (Đổi ETA)',
    titleEn: '⏰ Inbound Delay: Arrival delayed by 20 minutes',
    descJa: '対象便のETAが+20分変更されました。関連タスクの期限を後ろ倒しし、後続便への影響を確認します。',
    descVi: 'ETA chuyến bay bị lùi +20 phút. Cần cập nhật hạn nhiệm vụ và kiểm tra ảnh hưởng dây chuyền.',
    descEn: 'Target flight ETA shifted +20 min. Adjust task deadlines and check downstream impact.',
    opts: [
      { ok: true,  ja: '最新ETAに合わせてFOD点検・待機時刻を再調整し、関係部署へ共有する', vi: 'Điều chỉnh lại giờ kiểm tra FOD/đón tàu theo ETA mới và báo các bộ phận liên quan', en: 'Re-time FOD/standby to new ETA and coordinate with ramp & load control' },
      { ok: false, ja: '旧STAのままERA内にGSEを並べて待ち続ける', vi: 'Cứ đưa GSE vào trong ERA đứng đợi theo giờ STA cũ', en: 'Move GSE inside ERA at original STA and wait', severe: { ja: '赤ビーコン点灯・到着前にERA内へGSEを進入させた', vi: 'Đưa xe GSE vào trong vùng ERA trước khi máy bay dừng & tắt beacon', en: 'Entered ERA with GSE prior to arrival / beacon OFF' } }
    ]
  },
  {
    id: 'ev_lightning',
    kind: 'lightning',
    titleJa: '⚡ 雷警報発令（ランプ屋外作業停止）',
    titleVi: '⚡ CẢNH BÁO SÉT (Tạm dừng mọi thao tác ngoài sân đỗ)',
    titleEn: '⚡ LIGHTNING ALERT (Ramp Outdoor Operations Suspended)',
    descJa: '空港周辺10km以内に落雷を検知。安全規程により屋外作業の可否を判断してください。',
    descVi: 'Phát hiện sét trong bán kính 10km quanh sân bay. Hãy quyết định phương án xử lý theo quy định an toàn.',
    descEn: 'Lightning detected within 10km of airfield. Decide the proper safety action.',
    opts: [
      { ok: true,  ja: '直ちに全屋外作業を中断・屋内避難し、警報解除までタスクを保留する', vi: 'Dừng ngay mọi công việc ngoài trời, sơ tán vào trong nhà và tạm treo nhiệm vụ tới khi hết cảnh báo', en: 'Suspend all outdoor ramp work immediately, shelter indoors & hold tasks until all-clear' },
      { ok: false, ja: '定時出発を優先し、ヘッドセット接続と荷役を続行する', vi: 'Ưu tiên đúng giờ bay, tiếp tục đeo headset và bốc xếp ngoài trời', en: 'Prioritize on-time departure and keep working on the ramp', severe: { ja: '雷警報（屋外作業停止）を無視してランプ作業を続行した', vi: 'Bỏ qua cảnh báo sét (雷警報), tiếp tục làm việc ngoài sân đỗ', en: 'Ignored Lightning Ramp-Closure Alert and continued outdoor work' } }
    ]
  },
  {
    id: 'ev_dgr',
    kind: 'dgr',
    titleJa: '☢ 未申告危険物（リチウム電池 UN3480）を発見',
    titleVi: '☢ Phát hiện hàng nguy hiểm chưa khai báo (Pin Lithium UN3480)',
    titleEn: '☢ Undeclared Dangerous Goods Found (Lithium Batteries UN3480)',
    descJa: '貨物仕分け中に未申告のリチウムイオン電池（UN3480）箱を発見しました。',
    descVi: 'Trong lúc phân loại hàng phát hiện kiện pin Lithium-ion (UN3480) không có khai báo DGR.',
    descEn: 'Unmarked boxes of Lithium-ion batteries (UN3480) discovered during cargo build-up.',
    opts: [
      { ok: true,  ja: '搭載を即時停止し、隔離保管のうえDGR責任者・ロードコントロールへ報告（NOTOC確認）', vi: 'Dừng xếp lên tàu ngay, cách ly kiện hàng và báo ngay bộ phận DGR / Load Control (kiểm tra NOTOC)', en: 'Stop loading immediately, segregate shipment & report to DGR officer / Load Control' },
      { ok: false, ja: '少量なのでそのままバルク貨物室へ搭載する', vi: 'Số lượng ít nên cứ xếp tạm vào hầm hàng rời (bulk) cho kịp giờ', en: 'Load into bulk hold anyway since quantity appears small', severe: { ja: '未申告危険物（UN3480）を確認せずそのまま搭載した', vi: 'Cho xếp hàng nguy hiểm chưa khai báo (UN3480) lên máy bay', en: 'Loaded undeclared DGR (UN3480) onto aircraft without clearance' } }
    ]
  },
  {
    id: 'ev_noshow',
    kind: 'noshow',
    titleJa: '🧳 ノーショー旅客発生（受託手荷物あり）',
    titleVi: '🧳 Khách vắng mặt tại cửa ra máy bay (Đã ký gửi hành lý)',
    titleEn: '🧳 No-Show Passenger with Checked Baggage',
    descJa: '搭乗締切時刻になっても受託手荷物のある旅客1名が未搭乗です。保安規程に従い対応してください。',
    descVi: 'Đã đến giờ đóng cửa nhưng 1 hành khách có hành lý ký gửi chưa lên tàu. Xử lý theo quy định an ninh.',
    descEn: 'At boarding close, 1 passenger with checked baggage has not boarded. Act per security rules.',
    opts: [
      { ok: true,  ja: '保安規程（PPBM）に基づき当該手荷物を必ず取り降ろし、LMCをロードコントロールへ報告', vi: 'Bắt buộc tìm và dỡ (offload) hành lý theo quy định an ninh PPBM, đồng thời báo LMC cho Load Control', en: 'Offload the bag per PPBM security rule and report LMC weight change to Load Control' },
      { ok: false, ja: '定時出発を優先し、手荷物を積んだままドアを閉める', vi: 'Ưu tiên đúng giờ, cứ đóng cửa bay luôn cùng hành lý đó', en: 'Close doors and depart with unaccompanied baggage to stay on time', severe: { ja: 'ノーショー旅客の受託手荷物を降ろさず出発させた（航空保安違反）', vi: 'Không offload hành lý khách vắng mặt (vi phạm an ninh hàng không PPBM)', en: 'Departed with unaccompanied no-show baggage (PPBM security violation)' } }
    ]
  }
];

function buildTasksForShift(dayId, shiftId, roleId, proMode) {
  const sh = SHIFT_DEFS[shiftId] || SHIFT_DEFS.early;
  const role = SHIFT_ROLES.find(r => r.id === roleId) || SHIFT_ROLES[0];
  const rots = getRotationsForShift(dayId, shiftId);
  const windowEnd = proMode ? sh.endMin : (sh.startMin + sh.basicDurMin);
  const inWindow = rots.filter(r => parseTimeMin(r.sta) <= windowEnd);
  const picked = (inWindow.length >= 2 ? inWindow : rots).slice(0, proMode ? 6 : 2);

  const tasks = [];
  picked.forEach((r, idx) => {
    const eta = parseTimeMin(r.eta || r.sta);
    const etd = parseTimeMin(r.etd || r.std);
    const primaryTarget = role.targets[0];
    const secondaryTarget = role.targets[1] || role.targets[0];

    // Task 1: Pre-arrival / Arrival task
    const t1Due = Math.max(sh.startMin + 10, eta - 5);
    const t1Map = {
      marshaller:   ['FOD確認・ERA外待機＆スポット誘導', 'Kiểm tra FOD & Dẫn máy bay vào spot', 'FOD check & Lead-in marshalling'],
      gse_driver:   ['ドーリー牽引でESA待機枠へ移動（速度厳守）', 'Kéo đoàn dolly ra ô ESA đúng tốc độ & đường', 'Tow dolly train to ESA within speed limits'],
      ramp_loader:  ['オンブロック後の降機・貨物室開放＆荷降ろし', 'Mở hầm hàng, đặt belt loader & dỡ hành lý', 'Open cargo hold, dock belt & unload bags'],
      uld_buildup:  ['出発便ULD（PMC/AKE）コンター積付・ネット確認', 'Đóng ULD (PMC/AKE) đúng contour & lưới', 'Build ULD (PMC/AKE) within contour & net'],
      load_control: ['初期LIR作成＆重量重心（CG）事前チェック', 'Lập LIR ban đầu & kiểm tra CG trên W&B', 'Prepare initial LIR & verify CG envelope'],
      pushback:     ['ヘッドセット点検・バイパスピン準備', 'Kiểm tra headset & chuẩn bị chốt bypass pin', 'Inspect headset & prepare bypass pin'],
      pax_service:  ['搭乗手続・手荷物受託＆ゲート準備', 'Check-in, nhận hành lý & chuẩn bị cửa ra tàu', 'Check-in, bag drop & gate readiness'],
      safety_fod:   ['到着前スポットFOD点検・安全確認', 'Đi kiểm tra FOD toàn spot trước giờ tàu vào', 'Pre-arrival stand FOD walk & safety check']
    };
    const [ja1, vi1, en1] = t1Map[role.id] || t1Map.marshaller;
    tasks.push({
      id: `T-${r.id}-1`,
      rotId: r.id,
      flightNo: r.arrNo,
      acType: r.acType,
      spot: r.spot,
      dueMin: t1Due,
      titleJa: ja1, titleVi: vi1, titleEn: en1,
      target: { ...primaryTarget, linkWb: r.linkWb, acType: r.acType, flightNo: r.arrNo, load: r.load },
      status: 'pending',
      score: null
    });

    // Task 2: Departure / Closing task
    const t2Due = Math.max(t1Due + 15, etd - 12);
    const t2Map = {
      marshaller:   ['マーシャリング手信号・非常停止復習', 'Thực hành tín hiệu tay Marshaller & dừng khẩn', 'Marshaller hand signals & emergency stop drill'],
      gse_driver:   ['出発前の全GSE ERA外退避＆指差呼称', 'Rút toàn bộ GSE khỏi ERA trước pushback', 'Withdraw GSE outside ERA before pushback'],
      ramp_loader:  ['搭載完了・床ロック確認＆貨物ドア閉鎖', 'Hoàn tất xếp hàng, kiểm tra khóa sàn & đóng cửa', 'Finish loading, verify floor locks & close hold'],
      uld_buildup:  ['危険物隔離・ULDタグ最終照合', 'Kiểm tra cách ly DGR & thẻ ULD cuối cùng', 'Verify DGR segregation & ULD tags'],
      load_control: ['LMC反映・最終CG確認＆LDM送信', 'Cập nhật LMC, chốt CG cuối & gửi LDM', 'Apply LMC, verify final CG & transmit LDM'],
      pushback:     ['プッシュバック交信・離脱＆出発OK合図', 'Liên lạc đẩy lùi (Pushback), tháo pin & vẫy tay OK', 'Pushback interphone, disconnect & all-clear'],
      pax_service:  ['搭乗締切・最終人数照合（ヘッドカウント）', 'Đóng cửa lên tàu & đối chiếu tổng số khách', 'Boarding close & final headcount check'],
      safety_fod:   ['出発前ERA内FOD最終確認・安全完了', 'Kiểm tra FOD lần cuối trong ERA trước khi đẩy lùi', 'Final pre-pushback FOD sweep inside ERA']
    };
    const [ja2, vi2, en2] = t2Map[role.id] || t2Map.marshaller;
    tasks.push({
      id: `T-${r.id}-2`,
      rotId: r.id,
      flightNo: r.depNo,
      acType: r.acType,
      spot: r.spot,
      dueMin: t2Due,
      titleJa: ja2, titleVi: vi2, titleEn: en2,
      target: { ...secondaryTarget, linkWb: r.linkWb, acType: r.acType, flightNo: r.depNo, load: r.load },
      status: 'pending',
      score: null
    });

    // Special tasks generated from rot.special (DGR / PRM)
    if (r.special && r.special.some(s => s.startsWith('DGR')) && (proMode || idx === 0)) {
      tasks.push({
        id: `T-${r.id}-DGR`,
        rotId: r.id,
        flightNo: r.depNo,
        acType: r.acType,
        spot: r.spot,
        dueMin: Math.max(t1Due + 10, etd - 30),
        titleJa: `【特別】DGR隔離＆NOTOC確認 (${r.special.find(s => s.startsWith('DGR'))})`,
        titleVi: `【Đặc biệt】Kiểm tra DGR & NOTOC (${r.special.find(s => s.startsWith('DGR'))})`,
        titleEn: `【Special】Verify DGR Segregation & NOTOC (${r.special.find(s => s.startsWith('DGR'))})`,
        target: { mod: 'cargo', sub: 'dgr' },
        status: 'pending',
        score: null
      });
    }
    if (r.special && r.special.some(s => s.startsWith('PRM')) && (proMode || idx === 0)) {
      tasks.push({
        id: `T-${r.id}-PRM`,
        rotId: r.id,
        flightNo: r.arrNo,
        acType: r.acType,
        spot: r.spot,
        dueMin: eta + 3,
        titleJa: `【特別】PRM旅客介助・リフト車手配 (${r.special.find(s => s.startsWith('PRM'))})`,
        titleVi: `【Đặc biệt】Hỗ trợ khách PRM & bố trí xe nâng (${r.special.find(s => s.startsWith('PRM'))})`,
        titleEn: `【Special】PRM Assistance & Ambulift Coordination (${r.special.find(s => s.startsWith('PRM'))})`,
        target: { mod: 'pax' },
        status: 'pending',
        score: null
      });
    }
  });

  tasks.sort((a, b) => a.dueMin - b.dueMin);
  return proMode ? tasks.slice(0, 12) : tasks.slice(0, 4);
}

function startNewShift() {
  const pro = isPro();
  const shDef = SHIFT_DEFS[shiftUI.selShiftId] || SHIFT_DEFS.early;
  const clk = ensureShiftClock();
  clk.dayId = shiftUI.selDayId;
  clk.clockMin = shDef.startMin;
  clk.paused = true;

  const tasks = buildTasksForShift(shiftUI.selDayId, shiftUI.selShiftId, shiftUI.selRoleId, pro);
  const events = pro
    ? [
        { ...SHIFT_EVENTS_POOL[0], triggerMin: shDef.startMin + 25, resolved: false, choiceOk: null },
        { ...SHIFT_EVENTS_POOL[1], triggerMin: shDef.startMin + 65, resolved: false, choiceOk: null },
        { ...SHIFT_EVENTS_POOL[2], triggerMin: shDef.startMin + 115, resolved: false, choiceOk: null }
      ]
    : [];

  appState.activeShift = {
    id: `SH-${Date.now()}`,
    dayId: shiftUI.selDayId,
    shiftId: shiftUI.selShiftId,
    roleId: shiftUI.selRoleId,
    proMode: pro,
    phase: 'briefing', // 'briefing' | 'active' | 'summary'
    tasks,
    events,
    flightOverrides: {},
    currentTaskId: null,
    safetyErrors: 0,
    severeErrors: [],
    startedAt: new Date().toISOString()
  };
  shiftUI.kyAnswers = {};
  shiftUI.handoverSel = {};
  saveState();
  renderShiftModule();
}

function computeShiftScore(sh) {
  const total = Math.max(1, sh.tasks.length);
  const onTime = sh.tasks.filter(x => x.status === 'done_ontime').length;
  const late = sh.tasks.filter(x => x.status === 'done_late').length;
  const doneList = sh.tasks.filter(x => x.status === 'done_ontime' || x.status === 'done_late');
  const missed = sh.tasks.filter(x => x.status === 'missed' || x.status === 'pending' || x.status === 'active').length;

  const punctualityPct = Math.round(((onTime + late * 0.5) / total) * 100);
  const practiceAvg = doneList.length
    ? Math.round(doneList.reduce((acc, x) => acc + (x.score ?? 80), 0) / doneList.length)
    : 0;
  const safetyPct = Math.max(0, 100 - (sh.safetyErrors || 0) * 20 - (sh.severeErrors || []).length * 100);
  const overall = Math.round(punctualityPct * 0.50 + practiceAvg * 0.30 + safetyPct * 0.20);
  const hasSevere = (sh.severeErrors || []).length > 0;
  const passed = !hasSevere && overall >= 70;
  return { total, onTime, late, missed, punctualityPct, practiceAvg, safetyPct, overall, hasSevere, passed };
}

function updateMissedTasks(sh, clockMin) {
  let changed = false;
  sh.tasks.forEach(tk => {
    if ((tk.status === 'pending' || tk.status === 'active') && clockMin > tk.dueMin + 25) {
      tk.status = 'missed';
      changed = true;
    }
  });
  if (changed) saveState();
}

export function renderShiftModule() {
  const mount = document.getElementById('shift-mount');
  if (!mount) return;
  const sh = appState.activeShift;

  if (!sh) {
    renderShiftSetup(mount);
    return;
  }
  if (sh.phase === 'briefing') {
    renderShiftBriefing(mount, sh);
    return;
  }
  if (sh.phase === 'summary') {
    renderShiftSummary(mount, sh);
    return;
  }
  renderShiftActive(mount, sh);
}

function renderShiftSetup(mount) {
  const pro = isPro();
  const history = (appState.shiftHistory || []).slice(0, 3);
  mount.innerHTML = `
    <div class="card">
      <div class="card-title">👷 ${t('シフト実習セットアップ（1勤務シフト体験）', 'Thiết lập Ca trực thực tế (Shift Duty)', 'Shift Duty Setup')}</div>
      <p style="color:var(--text-secondary);margin-bottom:12px;">
        ${pro
          ? t('Proモード：フルシフト（8〜12任務・突発イベントあり）。', 'Chế độ Pro: Đủ ca (8–12 nhiệm vụ + sự kiện bất ngờ).', 'Pro mode: Full shift (8–12 tasks + unexpected events).')
          : t('初心者モード：90分ショートシフト（3〜4任務・1担当）。Pro切替でフルシフト解禁。', 'Chế độ Người mới: Ca ngắn 90 phút ảo (3–4 nhiệm vụ, 1 vị trí). Bật Pro để mở đủ ca & sự kiện.', 'Beginner mode: 90-min short shift (3–4 tasks, 1 role). Switch to Pro for full shift & events.')}
      </p>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:700;">
          ${t('運航日', 'Ngày bay', 'Schedule Day')}
          <select class="select" id="sh-day-sel">
            ${SCHEDULE_DAYS.map(d => `<option value="${d.id}" ${d.id === shiftUI.selDayId ? 'selected' : ''}>${t(d.ja, d.vi, d.en)}</option>`).join('')}
          </select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:700;">
          ${t('勤務シフト', 'Ca làm việc', 'Shift')}
          <select class="select" id="sh-shift-sel">
            ${Object.values(SHIFT_DEFS).map(s => `<option value="${s.id}" ${s.id === shiftUI.selShiftId ? 'selected' : ''}>${t(s.ja, s.vi, s.en)}</option>`).join('')}
          </select>
        </label>
      </div>

      <div style="font-size:13px;font-weight:700;margin-bottom:6px;">${t('担当ポジションを選択（8職種）', 'Chọn vị trí làm việc (8 vị trí)', 'Select Duty Role (8 Roles)')}</div>
      <div class="shift-role-grid">
        ${SHIFT_ROLES.map(r => `
          <button class="shift-role-card ${r.id === shiftUI.selRoleId ? 'active' : ''}" data-srole="${r.id}">
            <div class="ja shift-role-title">${r.icon} ${t(r.ja, r.vi, r.en)}</div>
            <div class="ja shift-role-desc">${t(r.descJa, r.descVi, r.descEn)}</div>
          </button>
        `).join('')}
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary" id="sh-start-btn">▶ ${t('出勤・朝礼（KY）へ進む', 'Điểm danh & Họp đầu ca (KY)', 'Clock In & Start KY Briefing')}</button>
        <button class="btn" id="sh-open-fids">🗓 ${t('フライト時刻表を確認', 'Xem Bảng giờ bay (FIDS)', 'View Flight Schedule')}</button>
      </div>
    </div>

    ${history.length ? `
      <div class="card" style="margin-top:12px;">
        <div class="card-title">📊 ${t('直近のシフト履歴', 'Lịch sử ca trực gần nhất', 'Recent Shift History')}</div>
        ${history.map(h => `
          <div class="shift-task-row ${h.passed ? 'done_ontime' : 'missed'}" style="margin-bottom:6px;">
            <div>
              <strong>${h.roleName}</strong> · ${h.dayId} (${h.shiftId}) · <span class="mono">${h.overall}%</span>
            </div>
            <span class="badge ${h.passed ? 'badge-ok' : 'badge-danger'}">${h.passed ? t('合格', 'Đạt', 'PASS') : t('不合格', 'Không đạt', 'FAIL')}</span>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;

  mount.querySelector('#sh-day-sel').onchange = e => { shiftUI.selDayId = e.target.value; };
  mount.querySelector('#sh-shift-sel').onchange = e => { shiftUI.selShiftId = e.target.value; };
  mount.querySelectorAll('[data-srole]').forEach(b => {
    b.onclick = () => { shiftUI.selRoleId = b.dataset.srole; renderShiftModule(); };
  });
  mount.querySelector('#sh-start-btn').onclick = startNewShift;
  mount.querySelector('#sh-open-fids').onclick = () => { if (_nav && _nav.go) _nav.go('schedule'); };
}

function renderShiftBriefing(mount, sh) {
  const day = getScheduleDay(sh.dayId);
  const role = SHIFT_ROLES.find(r => r.id === sh.roleId) || SHIFT_ROLES[0];
  const rots = getRotationsForShift(sh.dayId, sh.shiftId);
  const specials = rots.filter(r => r.special && r.special.length);
  const allAnswered = KY_QUESTIONS.every(q => shiftUI.kyAnswers[q.id] === true);

  mount.innerHTML = `
    <div class="card">
      <div class="card-title">📋 ${t('朝礼 ＆ 危険予知 (KY) ブリーフィング', 'Điểm danh & Họp đầu ca (KY — Dự báo nguy hiểm)', 'Pre-Shift Briefing & KY Check')}</div>
      <div class="sched-kpi-grid">
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('担当', 'Vị trí', 'Role')}</div><div class="sched-kpi-val">${role.icon} ${t(role.ja, role.vi, role.en)}</div></div>
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('気象', 'Thời tiết', 'Weather')}</div><div class="sched-kpi-val" style="font-size:12.5px;">${t(day.weather.ja, day.weather.vi, day.weather.en)}</div></div>
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('担当便数 / 任務数', 'Chuyến / Nhiệm vụ', 'Flights / Tasks')}</div><div class="mono sched-kpi-val">${rots.length} / ${sh.tasks.length}</div></div>
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('特別取扱便', 'Chuyến đặc biệt', 'Special Flights')}</div><div class="mono sched-kpi-val">${specials.length}</div></div>
      </div>

      ${KY_QUESTIONS.map(q => {
        const ans = shiftUI.kyAnswers[q.id];
        return `
          <div style="margin:12px 0;padding:10px;border-radius:var(--radius-sm);border:1px solid var(--border-strong);background:var(--bg-subtle);">
            <div class="ja" style="font-weight:700;margin-bottom:8px;">${t(q.qJa, q.qVi, q.qEn)}</div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${q.opts.map((op, oi) => `
                <button class="quiz-opt ${ans === true && op.ok ? 'correct' : (ans === false && !op.ok ? 'wrong' : '')}" data-ky="${q.id}" data-ok="${op.ok ? '1' : '0'}" style="margin-bottom:0;">
                  ${oi === 0 ? 'A. ' : 'B. '}${t(op.ja, op.vi, op.en)}
                </button>
              `).join('')}
            </div>
          </div>
        `;
      }).join('')}

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        <button class="btn btn-primary" id="sh-begin-duty" ${allAnswered ? '' : 'disabled'}>▶ ${t('指差呼称ヨシ！業務開始', 'An toàn tốt (Yoshi)! Bắt đầu ca', 'All Clear! Start Shift Duty')}</button>
        <button class="btn" id="sh-cancel-setup">${t('戻る', 'Quay lại', 'Back')}</button>
      </div>
    </div>
  `;

  mount.querySelectorAll('[data-ky]').forEach(b => {
    b.onclick = () => {
      shiftUI.kyAnswers[b.dataset.ky] = b.dataset.ok === '1';
      renderShiftModule();
    };
  });
  mount.querySelector('#sh-begin-duty').onclick = () => {
    sh.phase = 'active';
    const clk = ensureShiftClock();
    clk.paused = false;
    saveState();
    renderShiftModule();
  };
  mount.querySelector('#sh-cancel-setup').onclick = () => {
    appState.activeShift = null;
    saveState();
    renderShiftModule();
  };
}

function renderShiftActive(mount, sh) {
  const clk = ensureShiftClock();
  updateMissedTasks(sh, clk.clockMin);
  const role = SHIFT_ROLES.find(r => r.id === sh.roleId) || SHIFT_ROLES[0];
  const pendingEvent = (sh.events || []).find(ev => !ev.resolved && clk.clockMin >= ev.triggerMin);

  const stBadge = s => {
    const map = {
      pending:     ['badge-neutral', t('待機', 'Chờ', 'Pending')],
      active:      ['badge-info',    t('実施中', 'Đang làm', 'In Progress')],
      done_ontime: ['badge-ok',      t('定時完了', 'Xong đúng giờ', 'On Time')],
      done_late:   ['badge-warn',    t('遅延完了', 'Xong trễ', 'Late')],
      missed:      ['badge-danger',  t('未実施', 'Bỏ lỡ', 'Missed')]
    };
    const [cls, txt] = map[s] || map.pending;
    return `<span class="badge ${cls}">${txt}</span>`;
  };

  mount.innerHTML = `
    <div class="card sched-top-card">
      <div class="sched-top-row">
        <div class="sched-clock-box">
          <span class="badge badge-info">${role.icon} ${t(role.ja, role.vi, role.en)}</span>
          <span class="sched-clock-time" id="sched-clock-readout">${formatTimeMin(clk.clockMin)}</span>
          ${(sh.severeErrors || []).length ? `<span class="badge badge-danger">⚠ ${t('重大安全違反あり', 'Có lỗi an toàn nặng', 'Severe Safety Fault')}</span>` : ''}
        </div>
        <div class="sched-clock-ctrls">
          <button class="btn btn-sm ${clk.paused ? 'btn-primary' : ''}" id="sh-toggle-pause">${clk.paused ? '▶' : '⏸'}</button>
          ${[1, 5, 20, 60].map(sp => `<button class="btn btn-sm ${clk.speed === sp ? 'btn-primary' : ''}" data-shspd="${sp}">×${sp}</button>`).join('')}
          <button class="btn btn-sm" id="sh-view-fids">🗓 FIDS</button>
          <button class="btn btn-sm btn-primary" id="sh-finish-btn">🏁 ${t('シフト終了・日報', 'Kết thúc ca & Báo cáo', 'End Shift & Report')}</button>
        </div>
      </div>
      <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">
        ⏸ ${t('※実習画面を開いている間、シフト時計は自動的に一時停止します。', '※Đồng hồ ca tự động tạm dừng khi bạn mở bài thực hành.', '※Shift clock pauses automatically while you are inside a practice drill.')}
      </div>
    </div>

    ${pendingEvent ? `
      <div class="shift-event-banner ${pendingEvent.kind === 'lightning' || pendingEvent.kind === 'dgr' ? 'critical' : ''}">
        <div style="font-weight:800;font-size:15px;margin-bottom:4px;">${t(pendingEvent.titleJa, pendingEvent.titleVi, pendingEvent.titleEn)}</div>
        <p class="ja" style="font-size:13.5px;margin-bottom:10px;">${t(pendingEvent.descJa, pendingEvent.descVi, pendingEvent.descEn)}</p>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${pendingEvent.opts.map((op, oi) => `
            <button class="quiz-opt" data-evid="${pendingEvent.id}" data-evidx="${oi}" style="margin-bottom:0;">
              ${oi === 0 ? 'A. ' : 'B. '}${t(op.ja, op.vi, op.en)}
            </button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="card">
      <div class="card-title">📝 ${t('本日の担当タスクリスト', 'Danh sách nhiệm vụ theo giờ trong ca', 'Shift Mission Queue')} (${sh.tasks.filter(x => x.status === 'done_ontime' || x.status === 'done_late').length}/${sh.tasks.length})</div>
      <div class="shift-task-list">
        ${sh.tasks.map(tk => `
          <div class="shift-task-row ${tk.status}" data-task-id="${tk.id}">
            <div class="shift-task-info">
              <div class="mono" style="font-size:12.5px;color:var(--text-secondary);">
                ${t('期限', 'Hạn', 'Due')} <strong>${formatTimeMin(tk.dueMin)}</strong> · ${tk.flightNo} · Spot ${tk.spot} · ${tk.acType}
              </div>
              <div class="ja shift-task-title" style="font-weight:700;margin-top:2px;">${t(tk.titleJa, tk.titleVi, tk.titleEn)}</div>
            </div>
            <div class="shift-task-actions">
              ${stBadge(tk.status)}
              ${tk.score !== null ? `<span class="badge badge-neutral mono">${tk.score}pt</span>` : ''}
              ${(tk.status === 'pending' || tk.status === 'active') ? `
                <button class="btn btn-sm btn-primary" data-run-task="${tk.id}">▶ ${t('実習を開く', 'Mở bài tập', 'Open Drill')}</button>
                ${(tk.target && ((tk.target.mod === 'ops' && tk.target.sub === 'ngoguide') || (tk.target.mod === 'airport3d' && tk.target.sub === 'flight' && !tk.target.action)))
                  ? `<button class="btn btn-sm" data-check-task="${tk.id}">✓ ${t('確認クイズ', 'Kiểm tra nhanh', 'Verify Quiz')}</button>`
                  : ''}
              ` : ''}
            </div>
            ${shiftUI.checkTaskId === tk.id ? `
              <div style="width:100%;margin-top:8px;padding:8px 10px;border-radius:var(--radius-sm);background:var(--bg-subtle);border:1px solid var(--border-strong);">
                <div class="ja" style="font-weight:700;font-size:13px;margin-bottom:6px;">${t('【完了確認】出発プッシュバック開始前、GSE車両と地上作業員が確認すべき最重要事項は？', '【Xác nhận hoàn thành】Trước khi đẩy lùi (Pushback), yêu cầu bắt buộc với GSE và mặt đất là gì?', '【Completion Check】Before pushback starts, what must be verified for GSE and ramp?')}</div>
                <div style="display:flex;flex-direction:column;gap:6px;">
                  <button class="quiz-opt" data-chk-ans="${tk.id}" data-ok="1" style="margin-bottom:0;">A. ${t('全GSEのERA外退避・FODなし・輪止め撤去・バイパスピン装着を確認', 'Rút toàn bộ GSE ngoài ERA, sạch FOD, tháo chèn bánh và cắm bypass pin', 'Confirm all GSE outside ERA, FOD clear, chocks removed & bypass pin inserted')}</button>
                  <button class="quiz-opt" data-chk-ans="${tk.id}" data-ok="0" style="margin-bottom:0;">B. ${t('ベルトローダーのみ機体横に待機させ、エンジン始動後に移動させる', 'Để sẵn belt loader cạnh thân tàu bay rồi di chuyển sau khi nổ động cơ', 'Leave belt loader beside fuselage and move it after engine start')}</button>
                </div>
                ${shiftUI.checkWrong ? `<div style="color:var(--danger);font-size:12.5px;margin-top:4px;">✗ ${t('不正解です。安全規程を再確認してください。', 'Chưa đúng. Hãy kiểm tra lại quy định an toàn.', 'Incorrect. Please review the safety procedure.')}</div>` : ''}
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    </div>
  `;

  mount.querySelector('#sh-toggle-pause').onclick = () => { clk.paused = !clk.paused; saveState(); renderShiftModule(); };
  mount.querySelectorAll('[data-shspd]').forEach(b => {
    b.onclick = () => { clk.speed = Number(b.dataset.shspd); saveState(); renderShiftModule(); };
  });
  mount.querySelector('#sh-view-fids').onclick = () => { if (_nav && _nav.go) _nav.go('schedule'); };
  mount.querySelector('#sh-finish-btn').onclick = () => {
    stopScheduleClockLoop();
    sh.phase = 'summary';
    saveState();
    renderShiftModule();
  };

  mount.querySelectorAll('[data-evid]').forEach(b => {
    b.onclick = () => {
      const ev = sh.events.find(e => e.id === b.dataset.evid);
      const op = ev && ev.opts[Number(b.dataset.evidx)];
      if (!ev || !op) return;
      ev.resolved = true;
      ev.choiceOk = op.ok;
      if (ev.kind === 'delay') {
        const targetTask = sh.tasks.find(tk => tk.status === 'pending' || tk.status === 'active');
        const delayedRotId = targetTask ? targetTask.rotId : null;
        if (delayedRotId) {
          sh.tasks.forEach(tk => { if (tk.rotId === delayedRotId && (tk.status === 'pending' || tk.status === 'active')) tk.dueMin += 20; });
          const day = getScheduleDay(sh.dayId);
          const rot = day.rotations.find(r => r.id === delayedRotId);
          if (rot) {
            sh.flightOverrides = sh.flightOverrides || {};
            sh.flightOverrides[delayedRotId] = {
              eta: formatTimeMin(parseTimeMin(rot.eta) + 20),
              etd: formatTimeMin(parseTimeMin(rot.etd) + 20)
            };
          }
        }
      }
      if (!op.ok) {
        sh.safetyErrors = (sh.safetyErrors || 0) + 1;
        if (op.severe) {
          sh.severeErrors = sh.severeErrors || [];
          sh.severeErrors.push(op.severe);
        }
      }
      saveState();
      renderShiftModule();
    };
  });

  mount.querySelectorAll('[data-run-task]').forEach(b => {
    b.onclick = () => {
      const tk = sh.tasks.find(x => x.id === b.dataset.runTask);
      if (!tk) return;
      tk.status = 'active';
      sh.currentTaskId = tk.id;
      saveState();
      if (_nav && _nav.openTaskTarget) _nav.openTaskTarget(tk.target);
    };
  });

  mount.querySelectorAll('[data-check-task]').forEach(b => {
    b.onclick = () => {
      shiftUI.checkTaskId = shiftUI.checkTaskId === b.dataset.checkTask ? null : b.dataset.checkTask;
      shiftUI.checkWrong = false;
      renderShiftModule();
    };
  });
  mount.querySelectorAll('[data-chk-ans]').forEach(b => {
    b.onclick = () => {
      const tk = sh.tasks.find(x => x.id === b.dataset.chkAns);
      if (!tk) return;
      if (b.dataset.ok === '1') {
        sh.currentTaskId = tk.id;
        shiftUI.checkTaskId = null;
        shiftUI.checkWrong = false;
        reportShiftTaskResult(tk.target.mod, tk.target.sub || null, 90, 0, null);
      } else {
        shiftUI.checkWrong = true;
        sh.safetyErrors = (sh.safetyErrors || 0) + 1;
        saveState();
      }
      renderShiftModule();
    };
  });

  const shownEventId = pendingEvent ? pendingEvent.id : null;
  startScheduleClockLoop(() => {
    if (appState.activeModule !== 'shift' || !appState.activeShift || appState.activeShift.phase !== 'active') return;
    const curSh = appState.activeShift;
    const curClk = ensureShiftClock();
    const clkEl = document.getElementById('sched-clock-readout');
    if (clkEl) clkEl.textContent = formatTimeMin(curClk.clockMin);
    const prevMissed = curSh.tasks.filter(x => x.status === 'missed').length;
    updateMissedTasks(curSh, curClk.clockMin);
    const nowMissed = curSh.tasks.filter(x => x.status === 'missed').length;
    const nowEv = (curSh.events || []).find(ev => !ev.resolved && curClk.clockMin >= ev.triggerMin);
    const nowEvId = nowEv ? nowEv.id : null;
    if (nowMissed !== prevMissed || nowEvId !== shownEventId) {
      const sy = typeof window !== 'undefined' ? window.scrollY : 0;
      renderShiftModule();
      if (typeof window !== 'undefined' && sy > 0) window.scrollTo(0, sy);
    }
  });
}

function renderShiftSummary(mount, sh) {
  const sc = computeShiftScore(sh);
  const role = SHIFT_ROLES.find(r => r.id === sh.roleId) || SHIFT_ROLES[0];
  const handoverItems = [
    { id: 'ho_delay', ja: '遅延便の最新ETDとスポット使用状況を次シフトへ申し送り', vi: 'Bàn giao giờ ETD mới của chuyến trễ & tình trạng chiếm dụng Spot', en: 'Hand over updated ETD of delayed flights & stand occupancy' },
    { id: 'ho_dgr',   ja: 'DGR（UN3480等）隔離状況・NOTOC控えの引継ぎ', vi: 'Bàn giao tình trạng cách ly hàng DGR (UN3480) & hồ sơ NOTOC', en: 'Hand over DGR segregation status & NOTOC copies' },
    { id: 'ho_gse',   ja: 'GSE車両の充電・燃料残量およびESA整列状態', vi: 'Bàn giao tình trạng nhiên liệu/sạc xe GSE và xếp gọn trong ô ESA', en: 'Hand over GSE fuel/charge status & ESA staging' }
  ];

  mount.innerHTML = `
    <div class="card">
      <div class="card-title">📊 ${t('業務日報（シフト終了レポート）', 'Báo cáo cuối ca (業務日報)', 'End-of-Shift Operations Report')}</div>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
        <span class="badge ${sc.passed ? 'badge-ok' : 'badge-danger'}" style="font-size:14px;padding:6px 12px;">
          ${sc.passed ? '✅ ' + t('シフト合格 (PASS)', 'CA TRỰC ĐẠT (PASS)', 'SHIFT PASSED') : '❌ ' + t('シフト不合格 (FAIL)', 'CA TRỰC KHÔNG ĐẠT (FAIL)', 'SHIFT FAILED')}
        </span>
        <span class="mono" style="font-size:20px;font-weight:800;">${sc.overall}%</span>
        <span style="color:var(--text-secondary);">${role.icon} ${t(role.ja, role.vi, role.en)} · ${sh.dayId} (${sh.shiftId})</span>
      </div>

      ${sc.hasSevere ? `
        <div class="shift-event-banner critical">
          <strong>🚨 ${t('重大安全違反のため不合格（点数に関わらず失格）', 'KHÔNG ĐẠT DO LỖI AN TOÀN NẶNG (Dù điểm tổng cao)', 'AUTOMATIC FAIL — SEVERE SAFETY VIOLATION')}</strong>
          <ul style="margin:6px 0 0 18px;">
            ${sh.severeErrors.map(e => `<li>${t(e.ja, e.vi, e.en)}</li>`).join('')}
          </ul>
        </div>
      ` : ''}

      <div class="shift-score-grid">
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('定時性 (50%)', 'Đúng giờ (50%)', 'Punctuality (50%)')}</div><div class="mono sched-kpi-val">${sc.punctualityPct}% (${sc.onTime}/${sc.total})</div></div>
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('実技スコア (30%)', 'Điểm thực hành (30%)', 'Practice (30%)')}</div><div class="mono sched-kpi-val">${sc.practiceAvg}%</div></div>
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('安全スコア (20%)', 'An toàn (20%)', 'Safety (20%)')}</div><div class="mono sched-kpi-val">${sc.safetyPct}%</div></div>
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('遅延 / 未実施', 'Trễ / Bỏ lỡ', 'Late / Missed')}</div><div class="mono sched-kpi-val">${sc.late} / ${sc.missed}</div></div>
      </div>

      <div class="card-title" style="margin-top:14px;">🤝 ${t('次シフトへの引き継ぎ事項（2〜3項目選択）', 'Bàn giao ca sau (引き継ぎ — Chọn 2–3 mục)', 'Shift Handover (Select 2–3 items)')}</div>
      <div style="display:flex;flex-direction:column;gap:6px;margin:8px 0 14px;">
        ${handoverItems.map(ho => `
          <label style="display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);cursor:pointer;">
            <input type="checkbox" data-ho="${ho.id}" ${shiftUI.handoverSel[ho.id] ? 'checked' : ''} style="width:18px;height:18px;"/>
            <span class="ja">${t(ho.ja, ho.vi, ho.en)}</span>
          </label>
        `).join('')}
      </div>

      <button class="btn btn-primary" id="sh-save-exit">💾 ${t('日報を保存して終了', 'Lưu báo cáo & Hoàn tất ca', 'Save Report & Finish Shift')}</button>
    </div>
  `;

  mount.querySelectorAll('[data-ho]').forEach(cb => {
    cb.onchange = () => { shiftUI.handoverSel[cb.dataset.ho] = cb.checked; };
  });
  mount.querySelector('#sh-save-exit').onclick = () => {
    appState.shiftHistory = appState.shiftHistory || [];
    appState.shiftHistory.unshift({
      id: sh.id,
      dayId: sh.dayId,
      shiftId: sh.shiftId,
      roleId: sh.roleId,
      roleName: t(role.ja, role.vi, role.en),
      overall: sc.overall,
      passed: sc.passed,
      onTime: sc.onTime,
      total: sc.total,
      finishedAt: new Date().toISOString()
    });
    appState.shiftHistory = appState.shiftHistory.slice(0, 12);
    appState.activeShift = null;
    saveState();
    renderShiftModule();
  };
}
