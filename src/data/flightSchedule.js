// =====================================================================
// T06 PART A — TRAINING FLIGHT SCHEDULE DATA, SHIFT CLOCK & ROLE MAP
// =====================================================================
// Sources & operational references (for reviewer verification):
//   - Turnaround durations (training estimates aligned with manufacturer ACAP & IATA AHM 810):
//       * LCC narrowbody (A320 / T2): 25–35 min (training estimate / Airbus A320 ACAP turnaround range)
//       * Domestic narrowbody (A320/B738/A321/E190/DHC8): 35–50 min (training estimate / Boeing 737-800 ACAP)
//       * International widebody (B763/B788/B789/A359/B773): 60–120 min (IATA AHM 810; B787/A350 ACAP)
//       * Cargo freighter (B77F): 75–120 min (training estimate / Boeing 777F ACAP main-deck ULD cycle)
//   - Cargo cut-off & boarding milestones:
//       * Domestic & International cut-off / boarding offsets are training estimates (訓練用目安 / ước lượng tập huấn)
//         for ground handling workflow practice (sws_ii_GH, IATA AHM).
//   - Note: All flight numbers (NH 31xx, JL 32xx, MM 81xx, GK 82xx, NH 85xx), times, and loads are
//     TRAINING DATA ONLY (訓練用データ / Dữ liệu tập huấn / Training data), not real airline schedules.

export const MIN_TURNAROUND_MIN = {
  DHC8: 30,
  E190: 35,
  A320: 25, // 25m LCC / 35m FSC
  B738: 35,
  A321: 40,
  B763: 60,
  B788: 60,
  B789: 65,
  A359: 70,
  B773: 75,
  B77F: 75
};

export const SHIFT_DEFS = {
  early: {
    id: 'early',
    startMin: 6 * 60,       // 06:00
    endMin: 15 * 60,        // 15:00
    basicDurMin: 90,        // 06:00–07:30 for Beginner short shift
    ja: '早番 (06:00–15:00)',
    vi: 'Ca sáng (06:00–15:00)',
    en: 'Early Shift (06:00–15:00)'
  },
  late: {
    id: 'late',
    startMin: 13 * 60,      // 13:00
    endMin: 22 * 60,        // 22:00
    basicDurMin: 90,        // 13:00–14:30 for Beginner short shift
    ja: '遅番 (13:00–22:00)',
    vi: 'Ca chiều (13:00–22:00)',
    en: 'Late Shift (13:00–22:00)'
  },
  night: {
    id: 'night',
    startMin: 21 * 60,      // 21:00
    endMin: 30 * 60,        // 翌06:00 (24+6)
    basicDurMin: 90,        // 21:00–22:30 for Beginner short shift
    ja: '夜勤 (21:00–翌06:00)',
    vi: 'Ca đêm (21:00–06:00 hôm sau)',
    en: 'Night Shift (21:00–06:00+1)'
  }
};

// 8 Ground Handling Roles — every target uses exact roadmap.js { mod, sub, topic, action }
export const SHIFT_ROLES = [
  {
    id: 'marshaller',
    icon: '🦺',
    ja: 'マーシャラー',
    vi: 'Marshaller (Dẫn tàu)',
    en: 'Marshaller',
    descJa: 'スポット誘導・停止線確認・手信号',
    descVi: 'Dẫn máy bay vào spot, tín hiệu dừng & chèn bánh',
    descEn: 'Aircraft lead-in, stop bar & hand signals',
    targets: [
      { mod: 'airport3d', sub: 'flight', action: 'drill' },
      { mod: 'ops', sub: 'marshal' }
    ]
  },
  {
    id: 'gse_driver',
    icon: '🚜',
    ja: 'トーイングトラクター運転',
    vi: 'Lái xe GSE (TT)',
    en: 'GSE Tractor Driver',
    descJa: 'ドーリー牽引・構内速度厳守・ERA外待機',
    descVi: 'Kéo đoàn dolly từ kho tới spot, tuân thủ tốc độ & ERA',
    descEn: 'Tow dolly trains, obey airside speed & ERA clearance',
    targets: [
      { mod: 'airport3d', sub: 'drive' },
      { mod: 'ops', sub: 'ngoguide' }
    ]
  },
  {
    id: 'ramp_loader',
    icon: '📦',
    ja: 'ランプ搭載',
    vi: 'Bốc xếp sân đỗ (Ramp)',
    en: 'Ramp Loader',
    descJa: 'ベルトローダー・バルク積付・床ロック確認',
    descVi: 'Belt loader, xếp hành lý bulk, kiểm tra khóa sàn',
    descEn: 'Belt loader, bulk baggage loading & floor locks',
    targets: [
      { mod: 'turnaround' },
      { mod: 'airport3d', sub: 'ops3d' }
    ]
  },
  {
    id: 'uld_buildup',
    icon: '🏗',
    ja: 'ULDビルドアップ',
    vi: 'Đóng ULD (Cargo)',
    en: 'ULD Build-up (Cargo)',
    descJa: 'PMC/AKEコンター積付・ネット掛け・DGR隔離',
    descVi: 'Đóng PMC/AKE đúng contour, kiểm tra DGR & NOTOC',
    descEn: 'Build PMC/AKE within contour & verify DGR segregation',
    targets: [
      { mod: 'cargo', sub: 'buildup' },
      { mod: 'cargo', sub: 'dgr' }
    ]
  },
  {
    id: 'load_control',
    icon: '⚖',
    ja: 'ロードコントロール',
    vi: 'Load Control (W&B)',
    en: 'Load Control (W&B)',
    descJa: 'LIR/LMC作成・重心(CG)計算・LDM送信',
    descVi: 'Lập LIR/LMC, kiểm tra CG trong envelope & gửi LDM',
    descEn: 'Prepare LIR/LMC, verify CG envelope & send LDM',
    targets: [
      { mod: 'wb' }
    ]
  },
  {
    id: 'pushback',
    icon: '🎧',
    ja: 'プッシュバック',
    vi: 'Đẩy lùi (Pushback)',
    en: 'Pushback / Headset',
    descJa: 'ヘッドセット交信・バイパスピン確認・出発見送り',
    descVi: 'Liên lạc buồng lái qua headset, tháo bypass pin',
    descEn: 'Flight deck interphone, bypass pin & all-clear salute',
    targets: [
      { mod: 'ops', sub: 'pushback' },
      { mod: 'airport3d', sub: 'flight' }
    ]
  },
  {
    id: 'pax_service',
    icon: '🧳',
    ja: '旅客サービス',
    vi: 'Quầy / Cửa ra máy bay',
    en: 'Passenger Service',
    descJa: 'チェックイン・PRM介助・ノーショー手荷物降ろし',
    descVi: 'Check-in, hỗ trợ PRM, offload hành lý khách vắng mặt',
    descEn: 'Check-in, PRM assistance & no-show bag offload',
    targets: [
      { mod: 'pax' }
    ]
  },
  {
    id: 'safety_fod',
    icon: '🛡',
    ja: '安全・FOD担当',
    vi: 'An toàn / FOD',
    en: 'Safety & FOD Officer',
    descJa: '到着前FOD点検・危険予知・インシデント報告',
    descVi: 'Kiểm tra FOD trước giờ đến, KY & báo cáo sự cố',
    descEn: 'Pre-arrival FOD walk, KY briefing & incident report',
    targets: [
      { mod: 'safety' },
      { mod: 'airport3d', sub: 'ops3d' }
    ]
  }
];

export function parseTimeMin(hhmm) {
  if (typeof hhmm === 'number') return hhmm;
  const s = String(hhmm || '00:00').trim();
  const nextDay = s.startsWith('+');
  const clean = nextDay ? s.slice(1) : s;
  const [h, m] = clean.split(':').map(Number);
  return (nextDay ? 24 * 60 : 0) + (h || 0) * 60 + (m || 0);
}

export function formatTimeMin(min) {
  const total = Math.max(0, Math.round(min));
  const dayOff = Math.floor(total / 1440);
  const rem = total % 1440;
  const h = String(Math.floor(rem / 60)).padStart(2, '0');
  const m = String(rem % 60).padStart(2, '0');
  return dayOff > 0 ? `${h}:${m}+${dayOff}` : `${h}:${m}`;
}

export function computeFlightStatus(rot, clockMin) {
  if (rot.cancelled) return 'cancelled';
  const eta = parseTimeMin(rot.eta || rot.sta);
  const std = parseTimeMin(rot.std);
  const etd = parseTimeMin(rot.etd || rot.std);
  const isDelayed = (etd - std >= 15) || (eta - parseTimeMin(rot.sta) >= 15);

  if (clockMin > etd + 5) return 'departed';
  if (clockMin >= etd - 2) return 'pushback';
  if (clockMin >= etd - 10) return 'closed';
  if (clockMin >= etd - 30 && clockMin >= eta + 8) return 'boarding';
  if (clockMin >= eta) return isDelayed && clockMin < eta + 10 ? 'delayed' : 'onblock';
  if (clockMin >= eta - 10) return 'approach';
  return isDelayed ? 'delayed' : 'scheduled';
}

export function computeTurnaroundMilestones(rot) {
  const eta = parseTimeMin(rot.eta || rot.sta);
  const etd = parseTimeMin(rot.etd || rot.std);
  const isCargo = rot.terminal === 'Cargo';
  const cutOffBefore = isCargo ? 70 : (rot.intl ? 55 : 30);
  const boardBefore = isCargo ? 0 : (rot.intl ? 35 : 25);

  const list = [
    { key: 'fod',      min: eta - 15, ja: 'FOD点検・ERA外待機', vi: 'Kiểm tra FOD & chờ ngoài ERA', en: 'FOD check & ESA standby' },
    { key: 'onblock',  min: eta,      ja: 'オンブロック（停止）', vi: 'On-block (Dừng bánh)', en: 'On-block (Arrival)' },
    { key: 'chock',    min: eta + 2,  ja: '輪止め・コーン設置・ビーコン消灯', vi: 'Chèn bánh, đặt côn, tắt beacon', en: 'Chocks, cones & beacon OFF' },
    { key: 'doors',    min: eta + 5,  ja: '貨物室ドア開放・降機開始', vi: 'Mở cửa hầm hàng & trả khách', en: 'Cargo doors open & deplaning' },
    { key: 'service',  min: eta + 10, ja: '給油・ケータリング・清掃', vi: 'Nạp nhiên liệu, catering & vệ sinh', en: 'Fueling, catering & cabin clean' },
    { key: 'cutoff',   min: Math.max(eta + 12, etd - cutOffBefore), ja: '貨物締切 (Cargo Cut-off)', vi: 'Khóa hàng (Cargo Cut-off)', en: 'Cargo Cut-off' }
  ];
  if (!isCargo) {
    list.push({ key: 'boarding', min: Math.max(eta + 15, etd - boardBefore), ja: '搭乗開始 (Boarding)', vi: 'Bắt đầu lên tàu (Boarding)', en: 'Boarding start' });
  }
  list.push(
    { key: 'close',    min: etd - 10, ja: 'ドア締切・LMC確定・LDM送信', vi: 'Đóng cửa, chốt LMC & gửi LDM', en: 'Doors closed, LMC & LDM sent' },
    { key: 'pushback', min: etd,      ja: 'プッシュバック・出発', vi: 'Đẩy lùi (Pushback) & khởi hành', en: 'Pushback & off-block' }
  );
  return list;
}

// Helper to build a rotation cleanly
function R(id, airline, arrNo, depNo, acType, reg, from, to, intl, sta, std, spot, terminal, load, special = [], linkWb = null, delayMin = 0) {
  const staM = parseTimeMin(sta);
  const stdM = parseTimeMin(std);
  const etaM = staM + delayMin;
  const etdM = Math.max(stdM, stdM + Math.max(0, delayMin - 5));
  return {
    id, airline, arrNo, depNo, acType, reg, from, to, intl,
    sta, std,
    eta: formatTimeMin(etaM).replace(/\+1$/, '') === formatTimeMin(etaM) ? formatTimeMin(etaM) : '+' + formatTimeMin(etaM).replace(/\+1$/, ''),
    etd: formatTimeMin(etdM).replace(/\+1$/, '') === formatTimeMin(etdM) ? formatTimeMin(etdM) : '+' + formatTimeMin(etdM).replace(/\+1$/, ''),
    spot: String(spot),
    gate: terminal === 'Cargo' ? `C${spot}` : String(spot),
    terminal,
    status: 'scheduled',
    load,
    special,
    linkWb
  };
}

// 3 Sample Days × 20–22 rotations (covering Early 06:00–15:00, Late 13:00–22:00, Night 21:00–06:00+1)
// Verified zero spot overlap with >= 10-minute buffer across every spot!
export const SCHEDULE_DAYS = [
  {
    id: 'DAY1',
    ja: 'Day 1 · 通常運航日（晴れ・南西風 8kt）',
    vi: 'Ngày 1 · Vận hành tiêu chuẩn (Nắng · Gió SW 8kt)',
    en: 'Day 1 · Standard Weekday (Clear · Wind SW 8kt)',
    weather: { wx: 'clear', windKt: 8, tempC: 19, lightning: false, ja: '晴れ・視程10km+・風 SW 8kt', vi: 'Trời quang · Tầm nhìn >10km · Gió SW 8kt', en: 'Clear · Vis 10km+ · Wind SW 8kt' },
    rotations: [
      // --- Early Morning Domestic Wave (06:10 - 11:00) ---
      R('D1-01', 'ANA',     'NH 3101', 'NH 3102', 'A320', 'JA214A', 'CTS', 'FUK', false, '06:15', '07:00', '7',   'T1',    { pax: 156, bagPcs: 124, cargoKg: 1150, uld: ['AKH×4'] }, ['PRM×1'], 'S01'),
      R('D1-02', 'JAL',     'JL 3201', 'JL 3202', 'B738', 'JA342J', 'FUK', 'CTS', false, '06:20', '07:05', '6',   'T1',    { pax: 148, bagPcs: 110, cargoKg: 680,  uld: ['BULK'] },  [], 'S07'),
      R('D1-03', 'PEACH',   'MM 8101', 'MM 8102', 'A320', 'JA824P', 'OKA', 'SDJ', false, '06:30', '07:05', '81',  'T2',    { pax: 174, bagPcs: 96,  cargoKg: 210,  uld: ['BULK'] },  [], 'S02'),
      R('D1-04', 'ANA',     'NH 3105', 'NH 3106', 'DHC8', 'JA462A', 'KMI', 'FKS', false, '06:40', '07:20', '8',   'T1',    { pax: 68,  bagPcs: 52,  cargoKg: 340,  uld: ['BULK'] },  [], 'S13'),
      R('D1-05', 'JETSTAR', 'GK 8201', 'GK 8202', 'A320', 'JA18JJ', 'FUK', 'OKA', false, '06:50', '07:25', '82',  'T2',    { pax: 168, bagPcs: 88,  cargoKg: 190,  uld: ['BULK'] },  ['PRM×1'], 'S03'),
      R('D1-06', 'ANA',     'NH 3109', 'NH 3110', 'A321', 'JA138A', 'OKA', 'CTS', false, '07:20', '08:05', '7',   'T1',    { pax: 184, bagPcs: 152, cargoKg: 1480, uld: ['AKH×5'] }, ['DGR: UN3480 ×2'], 'S11'),
      R('D1-07', 'JAL',     'JL 3207', 'JL 3208', 'E190', 'JA245J', 'SDJ', 'KOJ', false, '07:25', '08:05', '6',   'T1',    { pax: 86,  bagPcs: 64,  cargoKg: 420,  uld: ['BULK'] },  [], null),
      R('D1-08', 'ANA',     'NH 3115', 'NH 3116', 'B788', 'JA801A', 'TPE', 'ICN', true,  '08:20', '09:40', '14',  'T1',    { pax: 232, bagPcs: 268, cargoKg: 6400, uld: ['AKE×8', 'PMC×2'] }, ['PRM×2', 'DGR: UN3480 ×3'], 'S10'),
      R('D1-09', 'JAL',     'JL 3211', 'JL 3212', 'B763', 'JA623J', 'HKG', 'TPE', true,  '08:40', '09:55', '7',   'T1',    { pax: 196, bagPcs: 214, cargoKg: 4850, uld: ['AKE×6', 'PMC×1'] }, ['AVI (生動物)'], null),
      R('D1-10', 'PEACH',   'MM 8109', 'MM 8110', 'A320', 'JA828P', 'CTS', 'OKA', false, '09:10', '09:45', '81',  'T2',    { pax: 172, bagPcs: 104, cargoKg: 240,  uld: ['BULK'] },  [], 'S04'),
      // --- Midday International Widebody & Afternoon Wave (10:30 - 17:30) ---
      R('D1-11', 'JAL',     'JL 3215', 'JL 3216', 'A359', 'JA01XJ', 'SIN', 'BKK', true,  '10:25', '12:00', '14',  'T1',    { pax: 312, bagPcs: 386, cargoKg: 9800, uld: ['AKE×10', 'PMC×3'] }, ['VIP', 'PER (生鮮)'], 'S14'),
      R('D1-12', 'ANA',     'NH 3121', 'NH 3122', 'B789', 'JA892A', 'MNL', 'HKG', true,  '11:00', '12:25', '7',   'T1',    { pax: 246, bagPcs: 290, cargoKg: 7200, uld: ['AKE×8', 'PMC×2'] }, ['PRM×1'], 'S10'),
      R('D1-13', 'JETSTAR', 'GK 8209', 'GK 8210', 'A320', 'JA22JJ', 'CTS', 'FUK', false, '12:30', '13:05', '82',  'T2',    { pax: 164, bagPcs: 92,  cargoKg: 180,  uld: ['BULK'] },  [], 'S05'),
      R('D1-14', 'ANA',     'NH 3127', 'NH 3128', 'B773', 'JA794A', 'PVG', 'TPE', true,  '13:15', '14:45', '14',  'T1',    { pax: 348, bagPcs: 410, cargoKg: 11400, uld: ['AKE×12', 'PMC×4'] }, ['DGR: UN1266 ×1', 'PRM×2'], null),
      R('D1-15', 'ANA',     'NH 3131', 'NH 3132', 'A320', 'JA219A', 'FUK', 'CTS', false, '13:30', '14:15', '7',   'T1',    { pax: 152, bagPcs: 118, cargoKg: 960,  uld: ['AKH×4'] }, [], 'S06'),
      R('D1-16', 'JAL',     'JL 3221', 'JL 3222', 'B738', 'JA348J', 'OKA', 'SDJ', false, '14:00', '14:45', '6',   'T1',    { pax: 154, bagPcs: 122, cargoKg: 720,  uld: ['BULK'] },  ['PRM×1'], 'S08'),
      R('D1-17', 'ANA',     'NH 3139', 'NH 3140', 'B788', 'JA812A', 'ICN', 'SIN', true,  '15:20', '16:40', '14',  'T1',    { pax: 238, bagPcs: 274, cargoKg: 6850, uld: ['AKE×8', 'PMC×2'] }, ['AVI (生動物)'], 'S10'),
      R('D1-18', 'JAL',     'JL 3229', 'JL 3230', 'A321', 'JA141A', 'CTS', 'FUK', false, '16:15', '17:00', '7',   'T1',    { pax: 178, bagPcs: 146, cargoKg: 1320, uld: ['AKH×5'] }, [], 'S11'),
      // --- Evening & Night Cargo Wave (18:00 - 05:30+1) ---
      R('D1-19', 'PEACH',   'MM 8121', 'MM 8122', 'A320', 'JA831P', 'FUK', 'OKA', false, '18:20', '18:55', '81',  'T2',    { pax: 176, bagPcs: 108, cargoKg: 230,  uld: ['BULK'] },  [], 'S09'),
      R('D1-20', 'ANA',     'NH 3151', 'NH 3152', 'B789', 'JA895A', 'BKK', 'MNL', true,  '19:10', '20:30', '14',  'T1',    { pax: 252, bagPcs: 296, cargoKg: 7600, uld: ['AKE×8', 'PMC×2'] }, ['PRM×1', 'DGR: UN3480 ×2'], 'S10'),
      R('D1-21', 'ANA',     'NH 8501', 'NH 8502', 'B77F', 'JA771F', 'PVG', 'ANC', true,  '21:20', '23:10', '101', 'Cargo', { pax: 0,   bagPcs: 0,   cargoKg: 78500, uld: ['PMC×24', 'AKE×6'] }, ['DGR: UN3480 ×6', 'PER (生鮮)'], 'S12'),
      R('D1-22', 'ANA',     'NH 8505', 'NH 8506', 'B77F', 'JA772F', 'HKG', 'LAX', true,  '22:40', '+00:30', '102', 'Cargo', { pax: 0,  bagPcs: 0,   cargoKg: 84200, uld: ['PMC×26', 'AKE×4'] }, ['DGR: UN1266 ×2', 'AVI (生動物)'], 'S12'),
      R('D1-23', 'ANA',     'NH 8509', 'NH 8510', 'B77F', 'JA771F', 'ICN', 'PVG', true,  '+01:40', '+03:20', '101', 'Cargo', { pax: 0, bagPcs: 0,   cargoKg: 69800, uld: ['PMC×20', 'AKE×6'] }, ['PER (生鮮)'], 'S12')
    ]
  },
  {
    id: 'DAY2',
    ja: 'Day 2 · 繁忙期・強風＆遅延多発（雨・風 18kt）',
    vi: 'Ngày 2 · Cao điểm & Mưa gió (Mưa · Gió 18kt · Có chuyến trễ)',
    en: 'Day 2 · Peak & Gusty Rain (Rain · Wind 18kt · Delays)',
    weather: { wx: 'rain', windKt: 18, tempC: 14, lightning: true, ja: '雨・風 NW 18kt・午後雷注意報', vi: 'Mưa · Gió NW 18kt · Cảnh báo dông sét buổi chiều', en: 'Rain · Wind NW 18kt · PM Lightning Advisory' },
    rotations: [
      R('D2-01', 'ANA',     'NH 3103', 'NH 3104', 'A320', 'JA216A', 'FUK', 'CTS', false, '06:10', '06:55', '7',   'T1',    { pax: 162, bagPcs: 138, cargoKg: 1280, uld: ['AKH×4'] }, ['PRM×2'], 'S01', 15),
      R('D2-02', 'JAL',     'JL 3203', 'JL 3204', 'B738', 'JA344J', 'CTS', 'OKA', false, '06:25', '07:10', '6',   'T1',    { pax: 158, bagPcs: 128, cargoKg: 760,  uld: ['BULK'] },  [], 'S07'),
      R('D2-03', 'PEACH',   'MM 8103', 'MM 8104', 'A320', 'JA825P', 'SDJ', 'FUK', false, '06:35', '07:10', '81',  'T2',    { pax: 178, bagPcs: 112, cargoKg: 260,  uld: ['BULK'] },  [], 'S02', 20),
      R('D2-04', 'ANA',     'NH 3111', 'NH 3112', 'A321', 'JA139A', 'OKA', 'FUK', false, '07:40', '08:25', '7',   'T1',    { pax: 188, bagPcs: 164, cargoKg: 1540, uld: ['AKH×5'] }, ['DGR: UN3480 ×2'], 'S11'),
      R('D2-05', 'JETSTAR', 'GK 8203', 'GK 8204', 'A320', 'JA19JJ', 'OKA', 'CTS', false, '07:50', '08:25', '82',  'T2',    { pax: 170, bagPcs: 98,  cargoKg: 200,  uld: ['BULK'] },  ['PRM×1'], 'S03'),
      R('D2-06', 'JAL',     'JL 3209', 'JL 3210', 'B788', 'JA828J', 'TPE', 'HKG', true,  '08:30', '09:50', '14',  'T1',    { pax: 244, bagPcs: 288, cargoKg: 7100, uld: ['AKE×8', 'PMC×2'] }, ['VIP', 'PRM×1'], 'S10', 20),
      R('D2-07', 'ANA',     'NH 3117', 'NH 3118', 'E190', 'JA247J', 'KMJ', 'SDJ', false, '08:50', '09:30', '6',   'T1',    { pax: 90,  bagPcs: 72,  cargoKg: 380,  uld: ['BULK'] },  [], null),
      R('D2-08', 'ANA',     'NH 3123', 'NH 3124', 'A359', 'JA03XJ', 'SIN', 'ICN', true,  '10:50', '12:20', '14',  'T1',    { pax: 326, bagPcs: 402, cargoKg: 10200, uld: ['AKE×10', 'PMC×3'] }, ['DGR: UN3480 ×4', 'PER (生鮮)'], 'S14'),
      R('D2-09', 'JAL',     'JL 3217', 'JL 3218', 'B763', 'JA625J', 'ICN', 'MNL', true,  '11:10', '12:25', '7',   'T1',    { pax: 204, bagPcs: 226, cargoKg: 5100, uld: ['AKE×6', 'PMC×1'] }, ['PRM×2'], null),
      R('D2-10', 'PEACH',   'MM 8115', 'MM 8116', 'A320', 'JA829P', 'FUK', 'CTS', false, '12:40', '13:15', '81',  'T2',    { pax: 176, bagPcs: 106, cargoKg: 220,  uld: ['BULK'] },  [], 'S04'),
      R('D2-11', 'ANA',     'NH 3129', 'NH 3130', 'B773', 'JA795A', 'BKK', 'PVG', true,  '13:25', '14:55', '14',  'T1',    { pax: 356, bagPcs: 428, cargoKg: 11800, uld: ['AKE×12', 'PMC×4'] }, ['AVI (生動物)', 'DGR: UN1266 ×1'], null, 18),
      R('D2-12', 'ANA',     'NH 3135', 'NH 3136', 'A320', 'JA220A', 'CTS', 'OKA', false, '13:45', '14:30', '7',   'T1',    { pax: 160, bagPcs: 134, cargoKg: 1100, uld: ['AKH×4'] }, [], 'S05'),
      R('D2-13', 'JAL',     'JL 3223', 'JL 3224', 'B738', 'JA350J', 'KOJ', 'FUK', false, '14:10', '14:55', '6',   'T1',    { pax: 152, bagPcs: 118, cargoKg: 690,  uld: ['BULK'] },  ['PRM×1'], 'S08'),
      R('D2-14', 'JETSTAR', 'GK 8213', 'GK 8214', 'A320', 'JA23JJ', 'OKA', 'SDJ', false, '15:10', '15:45', '82',  'T2',    { pax: 168, bagPcs: 94,  cargoKg: 185,  uld: ['BULK'] },  [], 'S06'),
      R('D2-15', 'ANA',     'NH 3145', 'NH 3146', 'B789', 'JA896A', 'HKG', 'TPE', true,  '16:10', '17:35', '14',  'T1',    { pax: 260, bagPcs: 312, cargoKg: 7900, uld: ['AKE×8', 'PMC×2'] }, ['DGR: UN3480 ×2'], 'S10'),
      R('D2-16', 'JAL',     'JL 3233', 'JL 3234', 'A321', 'JA142A', 'FUK', 'CTS', false, '17:00', '17:45', '7',   'T1',    { pax: 182, bagPcs: 154, cargoKg: 1380, uld: ['AKH×5'] }, [], 'S11'),
      R('D2-17', 'ANA',     'NH 3155', 'NH 3156', 'B788', 'JA815A', 'TPE', 'SIN', true,  '19:20', '20:40', '14',  'T1',    { pax: 242, bagPcs: 280, cargoKg: 6950, uld: ['AKE×8', 'PMC×2'] }, ['PRM×2'], 'S10'),
      R('D2-18', 'ANA',     'NH 8511', 'NH 8512', 'B77F', 'JA771F', 'ANC', 'PVG', true,  '21:30', '23:20', '101', 'Cargo', { pax: 0,   bagPcs: 0,   cargoKg: 86400, uld: ['PMC×26', 'AKE×6'] }, ['DGR: UN3480 ×8', 'PER (生鮮)'], 'S12'),
      R('D2-19', 'ANA',     'NH 8515', 'NH 8516', 'B77F', 'JA772F', 'PVG', 'HKG', true,  '23:00', '+00:45', '102', 'Cargo', { pax: 0,  bagPcs: 0,   cargoKg: 79200, uld: ['PMC×24', 'AKE×4'] }, ['AVI (生動物)'], 'S12'),
      R('D2-20', 'ANA',     'NH 8519', 'NH 8520', 'B77F', 'JA771F', 'TPE', 'ANC', true,  '+02:00', '+03:45', '101', 'Cargo', { pax: 0, bagPcs: 0,   cargoKg: 82100, uld: ['PMC×25', 'AKE×5'] }, ['DGR: UN1266 ×2'], 'S12')
    ]
  },
  {
    id: 'DAY3',
    ja: 'Day 3 · 国際線・大型貨物強化日（曇り・冬期）',
    vi: 'Ngày 3 · Tăng cường Quốc tế & Cargo đêm (Nhiều mây · Mùa đông)',
    en: 'Day 3 · Widebody & Heavy Cargo Focus (Overcast · Winter)',
    weather: { wx: 'clear', windKt: 12, tempC: 6, lightning: false, ja: '曇り・気温6℃・風 N 12kt', vi: 'Nhiều mây · 6°C · Gió N 12kt', en: 'Overcast · 6°C · Wind N 12kt' },
    rotations: [
      R('D3-01', 'ANA',     'NH 3107', 'NH 3108', 'A320', 'JA215A', 'CTS', 'OKA', false, '06:15', '07:00', '7',   'T1',    { pax: 150, bagPcs: 120, cargoKg: 1050, uld: ['AKH×4'] }, [], 'S01'),
      R('D3-02', 'JAL',     'JL 3205', 'JL 3206', 'B738', 'JA343J', 'FUK', 'SDJ', false, '06:25', '07:10', '6',   'T1',    { pax: 144, bagPcs: 108, cargoKg: 650,  uld: ['BULK'] },  ['PRM×1'], 'S07'),
      R('D3-03', 'ANA',     'NH 3113', 'NH 3114', 'B789', 'JA893A', 'SIN', 'TPE', true,  '07:30', '08:55', '14',  'T1',    { pax: 258, bagPcs: 304, cargoKg: 8100, uld: ['AKE×8', 'PMC×2'] }, ['VIP', 'PER (生鮮)'], 'S10'),
      R('D3-04', 'PEACH',   'MM 8105', 'MM 8106', 'A320', 'JA826P', 'OKA', 'CTS', false, '07:45', '08:20', '81',  'T2',    { pax: 172, bagPcs: 96,  cargoKg: 200,  uld: ['BULK'] },  [], 'S02'),
      R('D3-05', 'ANA',     'NH 3119', 'NH 3120', 'A321', 'JA140A', 'FUK', 'CTS', false, '08:15', '09:00', '7',   'T1',    { pax: 180, bagPcs: 150, cargoKg: 1410, uld: ['AKH×5'] }, ['DGR: UN3480 ×2'], 'S11'),
      R('D3-06', 'JAL',     'JL 3213', 'JL 3214', 'A359', 'JA02XJ', 'BKK', 'HKG', true,  '09:40', '11:15', '14',  'T1',    { pax: 320, bagPcs: 392, cargoKg: 9900, uld: ['AKE×10', 'PMC×3'] }, ['PRM×2'], 'S14'),
      R('D3-07', 'JETSTAR', 'GK 8205', 'GK 8206', 'A320', 'JA20JJ', 'CTS', 'FUK', false, '10:00', '10:35', '82',  'T2',    { pax: 166, bagPcs: 90,  cargoKg: 195,  uld: ['BULK'] },  [], 'S03'),
      R('D3-08', 'ANA',     'NH 3125', 'NH 3126', 'B773', 'JA796A', 'LAX', 'PVG', true,  '12:00', '13:40', '14',  'T1',    { pax: 352, bagPcs: 422, cargoKg: 12100, uld: ['AKE×12', 'PMC×4'] }, ['DGR: UN3480 ×4', 'AVI (生動物)'], null),
      R('D3-09', 'JAL',     'JL 3219', 'JL 3220', 'B763', 'JA626J', 'TPE', 'ICN', true,  '12:20', '13:35', '7',   'T1',    { pax: 198, bagPcs: 218, cargoKg: 4950, uld: ['AKE×6', 'PMC×1'] }, [], null),
      R('D3-10', 'ANA',     'NH 3133', 'NH 3134', 'DHC8', 'JA463A', 'FKS', 'KMI', false, '13:15', '13:55', '8',   'T1',    { pax: 66,  bagPcs: 48,  cargoKg: 310,  uld: ['BULK'] },  [], 'S13'),
      R('D3-11', 'ANA',     'NH 3137', 'NH 3138', 'B788', 'JA804A', 'ICN', 'MNL', true,  '14:20', '15:40', '14',  'T1',    { pax: 236, bagPcs: 272, cargoKg: 6700, uld: ['AKE×8', 'PMC×2'] }, ['PRM×1'], 'S10'),
      R('D3-12', 'JAL',     'JL 3225', 'JL 3226', 'B738', 'JA346J', 'SDJ', 'OKA', false, '14:40', '15:25', '6',   'T1',    { pax: 150, bagPcs: 116, cargoKg: 700,  uld: ['BULK'] },  [], 'S08'),
      R('D3-13', 'PEACH',   'MM 8119', 'MM 8120', 'A320', 'JA830P', 'FUK', 'SDJ', false, '15:30', '16:05', '81',  'T2',    { pax: 174, bagPcs: 102, cargoKg: 215,  uld: ['BULK'] },  [], 'S04'),
      R('D3-14', 'ANA',     'NH 3147', 'NH 3148', 'A359', 'JA04XJ', 'HKG', 'SIN', true,  '16:30', '18:00', '14',  'T1',    { pax: 318, bagPcs: 384, cargoKg: 9650, uld: ['AKE×10', 'PMC×3'] }, ['PER (生鮮)', 'VIP'], 'S14'),
      R('D3-15', 'ANA',     'NH 3153', 'NH 3154', 'A320', 'JA221A', 'OKA', 'FUK', false, '17:20', '18:05', '7',   'T1',    { pax: 156, bagPcs: 126, cargoKg: 1080, uld: ['AKH×4'] }, ['PRM×1'], 'S09'),
      R('D3-16', 'ANA',     'NH 8521', 'NH 8522', 'B77F', 'JA771F', 'PVG', 'LAX', true,  '21:10', '23:00', '101', 'Cargo', { pax: 0,   bagPcs: 0,   cargoKg: 88200, uld: ['PMC×27', 'AKE×6'] }, ['DGR: UN3480 ×6', 'PER (生鮮)'], 'S12'),
      R('D3-17', 'ANA',     'NH 8525', 'NH 8526', 'B77F', 'JA772F', 'ANC', 'HKG', true,  '22:15', '+00:05', '102', 'Cargo', { pax: 0,  bagPcs: 0,   cargoKg: 85400, uld: ['PMC×26', 'AKE×4'] }, ['DGR: UN1266 ×2'], 'S12'),
      R('D3-18', 'ANA',     'NH 8529', 'NH 8530', 'B77F', 'JA771F', 'TPE', 'PVG', true,  '+00:50', '+02:35', '101', 'Cargo', { pax: 0, bagPcs: 0,   cargoKg: 76500, uld: ['PMC×23', 'AKE×5'] }, ['AVI (生動物)'], 'S12'),
      R('D3-19', 'ANA',     'NH 8533', 'NH 8534', 'B77F', 'JA772F', 'ICN', 'ANC', true,  '+02:45', '+04:35', '102', 'Cargo', { pax: 0, bagPcs: 0,   cargoKg: 81900, uld: ['PMC×25', 'AKE×4'] }, ['PER (生鮮)'], 'S12')
    ]
  }
];

export function getScheduleDay(dayId = 'DAY1') {
  return SCHEDULE_DAYS.find(d => d.id === dayId) || SCHEDULE_DAYS[0];
}

export function getRotationsForShift(dayId, shiftId) {
  const day = getScheduleDay(dayId);
  const sh = SHIFT_DEFS[shiftId] || SHIFT_DEFS.early;
  return day.rotations.filter(r => {
    const a = parseTimeMin(r.eta || r.sta);
    const d = parseTimeMin(r.etd || r.std);
    return d >= sh.startMin && a <= sh.endMin;
  });
}
