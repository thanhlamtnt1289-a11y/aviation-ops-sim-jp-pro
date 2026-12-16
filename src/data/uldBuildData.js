// Dữ liệu bài xếp ULD (T18): thông số ULD, đế kê, ván phân tải, dây chằng, kiện hàng, 6 bài tập.
// File này chỉ chứa dữ liệu, không import three/DOM, để scripts/check_uld_build.mjs đọc thẳng.
//
// Trục toạ độ trong bài xếp (cm): X = chiều dài đáy, Z = chiều rộng đáy, Y = chiều cao tính từ mặt mâm.
//
// Nguồn:
//   [ISO]  ISO 21785:2020 — độ lệch tâm cho phép ±10% dài/rộng đáy; cỡ G (20 ft) chiều dài chỉ ±5%
//   [BOE]  Boeing "Pallets and containers" — PLA 3,175 kg, PGA 500 kg vỏ / 11,340 kg, P6P cao 64 in ở khoang dưới
//   [LCAG] Lufthansa Cargo / Swiss WorldCargo — AKH trên A320/A321 tối đa 1,134 kg
//   [JEAE] Giáo trình SSW-1/SSW-2 ground handling (JEAE) + bảng kích thước ULD của ANA (tr. 104–121)
//   [WBM]  Giới hạn tải sàn theo khoang (số tham khảo tập huấn, mỗi hãng ghi trong WBM riêng)

// ---------------------------------------------------------------- 1. ULD
const clamp01 = v => Math.max(0, Math.min(1, v));

// Trần cho phép tại (x, z). `taper`: từ |trục| = from, trần hạ đều xuống `low` ở |trục| = to.
function pallet(spec) {
  const t = spec.taper;
  return {
    kind: 'pallet',
    ...spec,
    inside: (x, z) => Math.abs(x) <= spec.usableL / 2 + 0.5 && Math.abs(z) <= spec.usableW / 2 + 0.5,
    contourMaxY(x, z) {
      if (!this.inside(x, z)) return 0;
      return spec.maxH - clamp01((Math.abs(t.axis === 'x' ? x : z) - t.from) / (t.to - t.from)) * (spec.maxH - t.low);
    },
    contourMinY() { return 0; }
  };
}

// Thùng kín: trần phẳng, phần trên nhô ra ngoài đáy (`over.left/right`), thành vát từ đáy lên `knee`.
function container(spec) {
  const hb = spec.usableL / 2, o = spec.over;
  return {
    kind: 'container',
    ...spec,
    inside: (x, z) => x >= -hb - o.left - 0.5 && x <= hb + o.right + 0.5 && Math.abs(z) <= spec.usableW / 2 + 0.5,
    contourMaxY(x, z) { return this.inside(x, z) ? spec.maxH : 0; },
    contourMinY(x) {
      if (x > hb + 0.5 && o.right) return spec.knee * clamp01((x - hb) / o.right);
      if (x < -hb - 0.5 && o.left) return spec.knee * clamp01((-x - hb) / o.left);
      return 0;
    }
  };
}

export const ULD_SIM_SPECS = {
  PMC_LD: pallet({
    id: 'PMC_LD', code: 'PMC',
    nameJa: 'PMC ロアデッキ用', nameVi: 'PMC khoang dưới', nameEn: 'PMC lower deck',
    baseL: 318, baseW: 244, usableL: 302, usableW: 228, maxH: 163,
    taper: { axis: 'x', from: 112, to: 151, low: 118 },
    tareKg: 110, maxGrossKg: 5102, floorLimitKgM2: 1465, deckLimitId: 'WB_LD', cgLimitPct: { x: 10, z: 10 },
    acJa: 'B777・B787・B767ER・A350 の下部貨物室', acVi: 'Khoang dưới B777, B787, B767ER, A350', acEn: 'B777, B787, B767ER, A350 lower hold',
    noteJa: '高さは163cmまで。両端の上角は機体の丸みに合わせて低くなります。',
    noteVi: 'Cao tối đa 163 cm. Hai góc trên thấp dần theo độ cong thân tàu bay.',
    noteEn: 'Up to 163 cm high. The upper corners drop to follow the fuselage.'
  }),
  PMC_MD: pallet({
    id: 'PMC_MD', code: 'PMC',
    nameJa: 'PMC メインデッキ用', nameVi: 'PMC khoang chính', nameEn: 'PMC main deck',
    baseL: 318, baseW: 244, usableL: 302, usableW: 228, maxH: 244,
    taper: { axis: 'x', from: 108, to: 151, low: 188 },
    tareKg: 110, maxGrossKg: 6803, floorLimitKgM2: 1953, deckLimitId: 'WB_MD_HEAVY', cgLimitPct: { x: 10, z: 10 },
    acJa: 'B767F・B777F のメインデッキ', acVi: 'Khoang chính tàu chở hàng B767F, B777F', acEn: 'B767F, B777F main deck',
    noteJa: '貨物専用機用。高さ244cm、最大総重量6,803kg（15,000lb）。',
    noteVi: 'Dùng cho tàu chở hàng. Cao 244 cm, tổng tối đa 6.803 kg (15.000 lb).',
    noteEn: 'For freighters. 244 cm high, max gross 6,803 kg (15,000 lb).'
  }),
  PLA: pallet({
    id: 'PLA', code: 'PLA',
    nameJa: 'PLA ハーフパレット', nameVi: 'PLA nửa mâm', nameEn: 'PLA half pallet',
    baseL: 318, baseW: 153, usableL: 300, usableW: 139, maxH: 163,
    taper: { axis: 'x', from: 114, to: 150, low: 121 },
    tareKg: 100, maxGrossKg: 3175, floorLimitKgM2: 1465, deckLimitId: 'WB_LD', cgLimitPct: { x: 10, z: 10 },
    acJa: 'B787・A380 は3,175kg、B777 は2,449kg まで', acVi: 'B787, A380 tối đa 3.175 kg; B777 tối đa 2.449 kg', acEn: 'B787, A380 up to 3,175 kg; B777 up to 2,449 kg',
    noteJa: '有効幅は139cmだけ。左右の偏りがすぐ大きくなります。',
    noteVi: 'Bề ngang dùng được chỉ 139 cm, đặt lệch một chút là mất cân bằng ngay.',
    noteEn: 'Only 139 cm of usable width, so a small offset matters.'
  }),
  PGA: pallet({
    id: 'PGA', code: 'PGA',
    nameJa: 'PGA 20フィート', nameVi: 'PGA 20 ft', nameEn: 'PGA 20 ft',
    baseL: 606, baseW: 244, usableL: 580, usableW: 228, maxH: 299,
    taper: { axis: 'z', from: 56, to: 114, low: 195 },
    tareKg: 500, maxGrossKg: 11339, floorLimitKgM2: 1953, deckLimitId: 'WB_MD_HEAVY', cgLimitPct: { x: 5, z: 10 },
    acJa: 'B777F・B747F のメインデッキ', acVi: 'Khoang chính B777F, B747F', acEn: 'B777F, B747F main deck',
    noteJa: '長さ6m。前後の重心ズレは全長の5%以内（短いパレットの半分）です。',
    noteVi: 'Dài 6 m. Lệch tâm theo chiều dài chỉ được 5% (mâm ngắn được 10%).',
    noteEn: '6 m long. Lengthwise offset is limited to 5% (10% on short pallets).'
  }),
  PAG: pallet({
    id: 'PAG', code: 'PAG',
    nameJa: 'PAG 88インチ', nameVi: 'PAG 88 inch', nameEn: 'PAG 88 in',
    baseL: 318, baseW: 224, usableL: 302, usableW: 208, maxH: 163,
    taper: { axis: 'x', from: 112, to: 151, low: 119 },
    tareKg: 100, maxGrossKg: 4676, floorLimitKgM2: 1465, deckLimitId: 'WB_LD', cgLimitPct: { x: 10, z: 10 },
    acJa: 'B777・B787 の下部貨物室', acVi: 'Khoang dưới B777, B787', acEn: 'B777, B787 lower hold',
    noteJa: '幅224cmの標準パレット。PMCより20cm狭いです。',
    noteVi: 'Mâm tiêu chuẩn rộng 224 cm, hẹp hơn PMC 20 cm.',
    noteEn: 'Standard 224 cm pallet, 20 cm narrower than a PMC.'
  }),
  AKE: container({
    id: 'AKE', code: 'AKE',
    nameJa: 'AKE（LD-3）', nameVi: 'AKE (LD-3)', nameEn: 'AKE (LD-3)',
    baseL: 156, baseW: 153, topL: 200, usableL: 148, usableW: 140, maxH: 158, extH: 163,
    over: { left: 0, right: 43 }, knee: 47,
    tareKg: 71, maxGrossKg: 1587, floorLimitKgM2: 976, deckLimitId: 'WB_LD', cgLimitPct: { x: 10, z: 10 },
    acJa: 'B777・B787・B767・A350 の下部貨物室', acVi: 'Khoang dưới B777, B787, B767, A350', acEn: 'B777, B787, B767, A350 lower hold',
    noteJa: '右側の上部は44cm張り出しています。2段目からこの空間も使えます。',
    noteVi: 'Phía trên bên phải nhô ra 44 cm, từ tầng hai trở lên xếp được vào khoảng này.',
    noteEn: 'The upper right side juts out 44 cm. From the second tier up you can use that space.'
  }),
  AKH: container({
    id: 'AKH', code: 'AKH',
    nameJa: 'AKH（LD3-45W）', nameVi: 'AKH (LD3-45W)', nameEn: 'AKH (LD3-45W)',
    baseL: 156, baseW: 153, topL: 244, usableL: 144, usableW: 138, maxH: 106, extH: 114,
    over: { left: 42, right: 42 }, knee: 43,
    tareKg: 95, maxGrossKg: 1134, floorLimitKgM2: 976, deckLimitId: 'NB_LD', cgLimitPct: { x: 10, z: 10 },
    acJa: 'A320・A321 専用', acVi: 'Dành cho A320, A321', acEn: 'For A320, A321',
    noteJa: '内側の高さは約106cm。3段積むと天井に当たります。',
    noteVi: 'Lòng thùng cao khoảng 106 cm, xếp 3 tầng là chạm trần.',
    noteEn: 'About 106 cm inside. Three tiers will hit the roof.'
  })
};

// ---------------------------------------------------------------- 2. Đế kê cho xe nâng
export const BASE_PALLET_CATALOG = {
  NONE: { id: 'NONE', lCm: 0, wCm: 0, hCm: 0, wtKg: 0, ja: 'なし（直置き）', vi: 'Không kê đế', en: 'None (straight on the deck)' },
  T11_110: { id: 'T11_110', lCm: 110, wCm: 110, hCm: 14, wtKg: 20, ja: 'T11パレット', vi: 'Pallet Nhật T11', en: 'JIS T11 pallet' },
  ISO_120x100: { id: 'ISO_120x100', lCm: 120, wCm: 100, hCm: 14, wtKg: 22, ja: '輸出用パレット', vi: 'Pallet xuất khẩu', en: 'Export pallet' },
  EURO_120x80: { id: 'EURO_120x80', lCm: 120, wCm: 80, hCm: 14, wtKg: 18, ja: 'ユーロパレット', vi: 'Pallet châu Âu', en: 'Euro pallet' },
  SKID_SPREADER: { id: 'SKID_SPREADER', lCm: 150, wCm: 120, hCm: 12, wtKg: 28, ja: '角材スキッド＋補強板', vi: 'Đế gỗ + ván 補強板', en: 'Timber skid + planks' },
  TUNA_PAN: { id: 'TUNA_PAN', lCm: 184, wCm: 149, hCm: 15, wtKg: 150, waterproofPan: true, ja: 'ツナパン（防水）', vi: 'Khay chống nước ツナパン', en: 'Tuna pan (leak-proof)' },
  BIKE_SKID: { id: 'BIKE_SKID', lCm: 208, wCm: 74, hCm: 14, wtKg: 180, bikeSkid: true, ja: 'バイクスキッド', vi: 'Khung mô tô バイクスキッド', en: 'Bike skid' }
};

// ---------------------------------------------------------------- 3. Giới hạn tải sàn theo khoang [WBM]
export const AIRCRAFT_FLOOR_LIMITS = {
  NB_LD: { id: 'NB_LD', limitKgM2: 732, lbFt2: 150, source: 'Airbus A320 / Boeing 737-800 WBM (training ref.)', ja: 'A320・B737 下部貨物室', vi: 'Khoang dưới A320, B737', en: 'A320, B737 lower hold' },
  WB_LD: { id: 'WB_LD', limitKgM2: 976, lbFt2: 200, source: 'Boeing 777/787 WBM & IATA ULDR (training ref.)', ja: 'B777・B787・A350 下部貨物室', vi: 'Khoang dưới B777, B787, A350', en: 'B777, B787, A350 lower hold' },
  WB_MD_STD: { id: 'WB_MD_STD', limitKgM2: 1465, lbFt2: 300, source: 'Boeing 777F / 747F WBM main deck (training ref.)', ja: '貨物機メインデッキ（標準）', vi: 'Khoang chính tàu hàng (vùng thường)', en: 'Freighter main deck (standard)' },
  WB_MD_HEAVY: { id: 'WB_MD_HEAVY', limitKgM2: 1953, lbFt2: 400, source: 'Boeing 777F / 747F WBM centre zone (training ref.)', ja: '貨物機メインデッキ（中央）', vi: 'Khoang chính tàu hàng (vùng giữa)', en: 'Freighter main deck (centre)' }
};

// ---------------------------------------------------------------- 4. Ván phân tải (kg ước tính theo gỗ ~600 kg/m³)
export const SPREADER_TYPES = {
  NONE: { id: 'NONE', lCm: 0, wCm: 0, hCm: 0, wtKg: 0, areaM2: 0, planks: 0, ja: 'なし', vi: 'Không dùng', en: 'None' },
  PLANK_1: { id: 'PLANK_1', lCm: 150, wCm: 20, hCm: 5, wtKg: 8, areaM2: 0.30, planks: 1, ja: '角材 1本', vi: '1 thanh gỗ', en: '1 plank' },
  PLANK_2: { id: 'PLANK_2', lCm: 150, wCm: 60, hCm: 5, wtKg: 16, areaM2: 0.90, planks: 2, ja: '補強板 2枚', vi: '2 tấm ván', en: '2 planks' },
  PLANK_3: { id: 'PLANK_3', lCm: 180, wCm: 90, hCm: 5, wtKg: 26, areaM2: 1.62, planks: 3, ja: '補強板 3枚', vi: '3 tấm ván', en: '3 planks' },
  BOARD_120x100: { id: 'BOARD_120x100', lCm: 120, wCm: 100, hCm: 4, wtKg: 18, areaM2: 1.20, planks: 0, ja: '合板', vi: 'Ván ép', en: 'Plywood board' },
  BOARD_150x120: { id: 'BOARD_150x120', lCm: 150, wCm: 120, hCm: 5, wtKg: 28, areaM2: 1.80, planks: 0, ja: '合板（標準）', vi: 'Ván ép tiêu chuẩn', en: 'Standard board' },
  BOARD_200x120: { id: 'BOARD_200x120', lCm: 200, wCm: 120, hCm: 6, wtKg: 42, areaM2: 2.40, planks: 0, ja: '合板（大）', vi: 'Ván ép lớn', en: 'Large board' },
  BOARD_244x150: { id: 'BOARD_244x150', lCm: 244, wCm: 150, hCm: 6, wtKg: 62, areaM2: 3.66, planks: 0, ja: '合板（特大）', vi: 'Ván ép cỡ đại', en: 'Extra-large board' }
};

// ---------------------------------------------------------------- 5. Dây chằng
// Sức chịu định mức: NAS 3610 / FAA TSO-C172. Hệ số giữ tập huấn: ngang 1,5 g, lên 2,0 g.
export const RESTRAINT_FACTORS = { fwd: 1.5, aft: 1.5, lat: 1.5, up: 2.0 };

export const STRAP_TYPES = {
  WEB_2000: { id: 'WEB_2000', ratedLbf: 2000, ratedKg: 907, wtKg: 0.8, colorTag: '#38BDF8', ja: '軽量ベルト 2,000 lbf（907 kg）', vi: 'Đai nhẹ 2.000 lbf (907 kg)', en: 'Light strap 2,000 lbf (907 kg)' },
  WEB_5000: { id: 'WEB_5000', ratedLbf: 5000, ratedKg: 2268, wtKg: 1.4, colorTag: '#FACC15', ja: '標準ベルト 5,000 lbf（2,268 kg）', vi: 'Đai chuẩn 5.000 lbf (2.268 kg)', en: 'Standard strap 5,000 lbf (2,268 kg)' },
  WEB_10000: { id: 'WEB_10000', ratedLbf: 10000, ratedKg: 4536, wtKg: 2.4, colorTag: '#EF4444', ja: '重荷重ベルト 10,000 lbf（4,536 kg）', vi: 'Đai nặng 10.000 lbf (4.536 kg)', en: 'Heavy strap 10,000 lbf (4,536 kg)' },
  CHAIN_20000: { id: 'CHAIN_20000', ratedLbf: 20000, ratedKg: 9072, wtKg: 12, colorTag: '#94A3B8', ja: 'チェーン 20,000 lbf（9,072 kg）', vi: 'Xích 20.000 lbf (9.072 kg)', en: 'Chain 20,000 lbf (9,072 kg)' }
};

// ---------------------------------------------------------------- 6. Kiện hàng
// mode: 'hand' = xếp tay, 'forklift' = phải dùng xe nâng. look: kiểu dựng hình trong three3d/uldCargoModels.js
export const MARK_LABELS = {
  THIS_SIDE_UP: { ja: '天地無用', vi: 'Không lật', en: 'This side up' },
  KEEP_DRY: { ja: '水濡れ厳禁', vi: 'Tránh ướt', en: 'Keep dry' },
  FRAGILE: { ja: 'こわれもの', vi: 'Dễ vỡ', en: 'Fragile' },
  SHOCKWATCH: { ja: '衝撃検知ラベル', vi: 'Tem báo va đập', en: 'Shock label' },
  WET: { ja: '水物', vi: 'Hàng ướt', en: 'Wet cargo' },
  HEAVY: { ja: '重量物 HEA', vi: 'Hàng nặng HEA', en: 'Heavy HEA' },
  STACK_MAX_2: { ja: '2段まで', vi: 'Tối đa 2 tầng', en: 'Max 2 high' },
  NO_TOP: { ja: '上積み厳禁', vi: 'Cấm chồng', en: 'No top load' }
};

export const CARGO_TEMPLATES = {
  BOX_STD_28: { tpl: 'BOX_STD_28', mode: 'hand', look: 'carton', lCm: 60, wCm: 50, hCm: 40, wtKg: 28, color: 0xb98a52, marks: ['THIS_SIDE_UP'], ja: '自動車部品', vi: 'Phụ tùng ô tô', en: 'Auto parts' },
  BOX_APPAREL_14: { tpl: 'BOX_APPAREL_14', mode: 'hand', look: 'carton', lCm: 60, wCm: 50, hCm: 36, wtKg: 14, color: 0xd9b27c, marks: ['KEEP_DRY'], ja: '衣料品', vi: 'Hàng may mặc', en: 'Clothing' },
  BOX_PHARMA_18: { tpl: 'BOX_PHARMA_18', mode: 'hand', look: 'carton', lCm: 50, wCm: 45, hCm: 34, wtKg: 18, color: 0xeef2f6, marks: ['THIS_SIDE_UP', 'KEEP_DRY', 'STACK_MAX_2'], ja: '医薬品', vi: 'Dược phẩm', en: 'Medicine' },
  BOX_FRAGILE_10: { tpl: 'BOX_FRAGILE_10', mode: 'hand', look: 'carton', lCm: 56, wCm: 46, hCm: 32, wtKg: 10, color: 0xe9d3a6, marks: ['FRAGILE', 'THIS_SIDE_UP', 'SHOCKWATCH', 'NO_TOP'], ja: '光学レンズ', vi: 'Thấu kính quang học', en: 'Optical lenses' },
  BOX_SEAFOOD_20: { tpl: 'BOX_SEAFOOD_20', mode: 'hand', look: 'foam', lCm: 60, wCm: 45, hCm: 32, wtKg: 20, color: 0xf4f8fb, marks: ['WET', 'THIS_SIDE_UP'], ja: '鮮魚（発泡箱）', vi: 'Hải sản tươi (thùng xốp)', en: 'Fresh fish (foam box)' },
  BAG_SUITCASE_23: { tpl: 'BAG_SUITCASE_23', mode: 'hand', look: 'suitcase', lCm: 72, wCm: 48, hCm: 30, wtKg: 23, color: 0x2f6f9f, marks: [], ja: 'スーツケース', vi: 'Vali ký gửi', en: 'Suitcase' },
  BAG_PRIO_15: { tpl: 'BAG_PRIO_15', mode: 'hand', look: 'case', lCm: 58, wCm: 42, hCm: 26, wtKg: 15, color: 0x3a3f4a, marks: ['FRAGILE', 'NO_TOP'], ja: '楽器ケース（優先）', vi: 'Hộp nhạc cụ (ưu tiên)', en: 'Instrument case (priority)' },
  HEAVY_CNC_680: { tpl: 'HEAVY_CNC_680', mode: 'forklift', look: 'crate', lCm: 104, wCm: 96, hCm: 88, wtKg: 680, color: 0xc08b4f, marks: ['HEAVY', 'THIS_SIDE_UP'], recBases: ['SKID_SPREADER', 'T11_110', 'ISO_120x100'], ja: '工作機械（木箱）', vi: 'Máy CNC (thùng gỗ)', en: 'CNC machine (crate)' },
  HEAVY_SEMI_820: { tpl: 'HEAVY_SEMI_820', mode: 'forklift', look: 'ply', lCm: 112, wCm: 102, hCm: 104, wtKg: 820, color: 0xe3d3b0, marks: ['HEAVY', 'FRAGILE', 'THIS_SIDE_UP', 'SHOCKWATCH', 'NO_TOP'], recBases: ['SKID_SPREADER', 'ISO_120x100'], ja: '半導体装置', vi: 'Máy bán dẫn', en: 'Semiconductor tool' },
  HEAVY_ENGINE_1180: { tpl: 'HEAVY_ENGINE_1180', mode: 'forklift', look: 'turbine', lCm: 140, wCm: 110, hCm: 96, wtKg: 1180, color: 0x8a9099, marks: ['HEAVY', 'THIS_SIDE_UP'], recBases: ['SKID_SPREADER'], ja: 'タービン部品', vi: 'Cụm tua-bin', en: 'Turbine assembly' },
  HEAVY_EV_480: { tpl: 'HEAVY_EV_480', mode: 'forklift', look: 'bin', lCm: 112, wCm: 74, hCm: 68, wtKg: 260, color: 0x1c7d78, marks: ['HEAVY', 'THIS_SIDE_UP'], recBases: ['EURO_120x80', 'ISO_120x100'], ja: 'EVモーター', vi: 'Động cơ xe điện', en: 'EV motor' },
  HEAVY_TUNA_380: { tpl: 'HEAVY_TUNA_380', mode: 'forklift', look: 'tuna', lCm: 172, wCm: 132, hCm: 56, wtKg: 380, color: 0xe8f1f7, marks: ['HEAVY', 'WET', 'THIS_SIDE_UP'], recBases: ['TUNA_PAN'], ja: '生鮮マグロ（氷詰め）', vi: 'Cá ngừ tươi ướp đá', en: 'Fresh tuna on ice' },
  HEAVY_BIKE_260: { tpl: 'HEAVY_BIKE_260', mode: 'forklift', look: 'bike', lCm: 204, wCm: 68, hCm: 110, wtKg: 260, color: 0xc81e2b, marks: ['HEAVY', 'THIS_SIDE_UP', 'NO_TOP'], recBases: ['BIKE_SKID'], ja: '大型バイク', vi: 'Mô tô phân khối lớn', en: 'Motorcycle' },
  HEAVY_DIE_1150: { tpl: 'HEAVY_DIE_1150', mode: 'forklift', look: 'die', lCm: 90, wCm: 80, hCm: 65, wtKg: 1150, color: 0x515a66, marks: ['HEAVY', 'THIS_SIDE_UP'], recBases: ['SKID_SPREADER'], ja: 'プレス金型', vi: 'Khuôn dập thép', en: 'Press die' }
};

// ---------------------------------------------------------------- 7. Sáu bài tập
export const ULD_MISSIONS = [
  {
    id: 'ULD_M1', uldId: 'PMC_LD',
    titleJa: '重い機械と軽い箱を混載する', titleVi: 'Xếp chung máy nặng và thùng nhẹ', titleEn: 'Mix one heavy machine with light boxes',
    goals: [
      { ja: '680kgの機械は木のパレットかスキッドに載せ、中央の近くに置く', vi: 'Máy 680 kg kê trên pallet gỗ hoặc đế gỗ, đặt gần giữa mâm', en: 'Put the 680 kg machine on a pallet or skid, near the centre' },
      { ja: '28kgの箱を下、軽い箱を上に。上の箱は2つの箱にまたがせる', vi: 'Thùng 28 kg ở dưới, thùng nhẹ ở trên, mỗi thùng trên gối lên hai thùng dưới', en: '28 kg boxes below, light ones above, each bridging two boxes' },
      { ja: '防水シート、ベルト、ネットの順に固定する', vi: 'Cố định theo thứ tự: bạt chống nước, dây chằng, lưới', en: 'Secure in order: sheet, straps, net' }
    ],
    manifest: [
      { id: 'm1_c1', tpl: 'HEAVY_CNC_680', ideal: { xCm: -8, zCm: 0, baseId: 'SKID_SPREADER' } },
      { id: 'm1_c2', tpl: 'BOX_STD_28', ideal: { xCm: 98, zCm: -50 } },
      { id: 'm1_c3', tpl: 'BOX_STD_28', ideal: { xCm: 98, zCm: 0 } },
      { id: 'm1_c4', tpl: 'BOX_STD_28', ideal: { xCm: 98, zCm: 50 } },
      { id: 'm1_c5', tpl: 'BOX_APPAREL_14', ideal: { xCm: 98, zCm: -25 } },
      { id: 'm1_c6', tpl: 'BOX_PHARMA_18', ideal: { xCm: 98, zCm: 25 } },
      { id: 'm1_c7', tpl: 'BOX_FRAGILE_10', ideal: { xCm: 98, zCm: 0 } }
    ],
    finish: { waterproof: true, tiedown: true, netOrDoor: true }
  },
  {
    id: 'ULD_M2', uldId: 'AKE',
    titleJa: 'AKEコンテナに手で積む', titleVi: 'Xếp tay vào thùng AKE', titleEn: 'Hand-load an AKE container',
    goals: [
      { ja: 'スーツケースと28kgの箱を1段目に敷き詰める', vi: 'Vali và thùng 28 kg xếp kín tầng một', en: 'Fill the floor with suitcases and 28 kg boxes' },
      { ja: '軽い物とこわれ物は上の段に置く', vi: 'Đồ nhẹ và đồ dễ vỡ để tầng trên', en: 'Keep light and fragile items on top' },
      { ja: '最後に扉を閉めてロックする', vi: 'Cuối cùng đóng cửa và khoá chốt', en: 'Close and lock the door at the end' }
    ],
    manifest: [
      { id: 'm2_c1', tpl: 'BAG_SUITCASE_23', ideal: { xCm: -36, zCm: -30 } },
      { id: 'm2_c2', tpl: 'BAG_SUITCASE_23', ideal: { xCm: 36, zCm: -30 } },
      { id: 'm2_c3', tpl: 'BOX_STD_28', ideal: { xCm: -30, zCm: 30 } },
      { id: 'm2_c4', tpl: 'BOX_STD_28', ideal: { xCm: 30, zCm: 30 } },
      { id: 'm2_c5', tpl: 'BOX_APPAREL_14', ideal: { xCm: 0, zCm: 30 } },
      { id: 'm2_c6', tpl: 'BAG_PRIO_15', ideal: { xCm: 0, zCm: -30 } },
      { id: 'm2_c7', tpl: 'BOX_FRAGILE_10', ideal: { xCm: 0, zCm: 30 } }
    ],
    finish: { waterproof: false, tiedown: false, netOrDoor: true }
  },
  {
    id: 'ULD_M3', uldId: 'AKH',
    titleJa: '天井の低いAKHに積む', titleVi: 'Xếp thùng thấp AKH', titleEn: 'Load the low AKH',
    goals: [
      { ja: '内側の高さは約106cm。2段までに収める', vi: 'Lòng thùng cao khoảng 106 cm, chỉ xếp 2 tầng', en: 'About 106 cm inside, so two tiers only' },
      { ja: '鮮魚の箱があるので、中にビニールシートを敷く', vi: 'Có thùng hải sản nên phải lót bạt nilon', en: 'There is fresh fish, so line it with plastic sheet' },
      { ja: 'こわれ物の上には何も載せない', vi: 'Không chồng gì lên đồ dễ vỡ', en: 'Put nothing on top of the fragile box' }
    ],
    manifest: [
      { id: 'm3_c1', tpl: 'BOX_STD_28', ideal: { xCm: -30, zCm: -28 } },
      { id: 'm3_c2', tpl: 'BOX_STD_28', ideal: { xCm: 30, zCm: -28 } },
      { id: 'm3_c3', tpl: 'BOX_SEAFOOD_20', ideal: { xCm: -30, zCm: 28 } },
      { id: 'm3_c4', tpl: 'BOX_PHARMA_18', ideal: { xCm: 27, zCm: 28 } },
      { id: 'm3_c5', tpl: 'BOX_APPAREL_14', ideal: { xCm: 0, zCm: -28 } },
      { id: 'm3_c6', tpl: 'BOX_FRAGILE_10', ideal: { xCm: 0, zCm: 28 } }
    ],
    finish: { waterproof: true, tiedown: false, netOrDoor: true }
  },
  {
    id: 'ULD_M4', uldId: 'PLA',
    titleJa: '細いPLAにバイクとモーター', titleVi: 'Mô tô và động cơ trên mâm hẹp PLA', titleEn: 'Motorcycle and EV motor on a narrow PLA',
    goals: [
      { ja: 'バイクは専用のバイクスキッドに載せる', vi: 'Mô tô phải kê trên khung バイクスキッド', en: 'The motorcycle goes on its own bike skid' },
      { ja: 'EVモーターは90°回して幅139cmに収める', vi: 'Xoay động cơ điện 90° để vừa bề ngang 139 cm', en: 'Turn the EV motor 90° to fit the 139 cm width' },
      { ja: '左右前後のつり合いを見てから、ベルトとネットで固定する', vi: 'Cân bằng hai đầu rồi chằng dây và phủ lưới', en: 'Balance both ends, then strap and net' }
    ],
    manifest: [
      { id: 'm4_c1', tpl: 'HEAVY_BIKE_260', ideal: { xCm: -42, zCm: 0, baseId: 'BIKE_SKID' } },
      { id: 'm4_c2', tpl: 'HEAVY_EV_480', ideal: { xCm: 102, zCm: 0, rot90: true, baseId: 'EURO_120x80' } }
    ],
    finish: { waterproof: false, tiedown: true, netOrDoor: true }
  },
  {
    id: 'ULD_M5', uldId: 'PGA',
    titleJa: '20フィートPGAの重量物3個', titleVi: 'Ba kiện nặng trên mâm PGA 20 ft', titleEn: 'Three heavy pieces on a 20 ft PGA',
    goals: [
      { ja: '一番重い1,180kgのタービンを中央に置く', vi: 'Tua-bin 1.180 kg nặng nhất đặt giữa mâm', en: 'Put the heaviest piece, the 1,180 kg turbine, in the centre' },
      { ja: '左右に820kgの装置と380kgのマグロ。前後のズレは5%以内', vi: 'Máy 820 kg và cá ngừ 380 kg ở hai đầu, lệch tâm dọc không quá 5%', en: '820 kg tool and 380 kg tuna at the ends, lengthwise offset within 5%' },
      { ja: 'マグロは塩水が漏れないようツナパンに載せる', vi: 'Cá ngừ kê trên khay ツナパン để nước muối không rò ra', en: 'Put the tuna on a tuna pan so salt water cannot leak' }
    ],
    manifest: [
      { id: 'm5_c1', tpl: 'HEAVY_ENGINE_1180', ideal: { xCm: 0, zCm: 0, baseId: 'SKID_SPREADER' } },
      { id: 'm5_c2', tpl: 'HEAVY_SEMI_820', ideal: { xCm: -160, zCm: 0, baseId: 'SKID_SPREADER' } },
      { id: 'm5_c3', tpl: 'HEAVY_TUNA_380', ideal: { xCm: 190, zCm: 0, baseId: 'TUNA_PAN' } },
      { id: 'm5_c4', tpl: 'BOX_STD_28', ideal: { xCm: 0, zCm: -25 } },
      { id: 'm5_c5', tpl: 'BOX_STD_28', ideal: { xCm: 0, zCm: 25 } },
      { id: 'm5_c6', tpl: 'BOX_FRAGILE_10', ideal: { xCm: 0, zCm: 0 } }
    ],
    finish: { waterproof: true, tiedown: true, netOrDoor: true }
  },
  {
    id: 'ULD_M6', uldId: 'PMC_LD',
    titleJa: '小さくて重い金型の床荷重', titleVi: 'Khuôn thép nhỏ mà nặng: tính tải sàn', titleEn: 'A small, heavy die: floor load',
    goals: [
      { ja: '1,150kgが90×80cmに集中すると1,597kg/m²。上限976kg/m²を超える', vi: '1.150 kg dồn lên đáy 90×80 cm là 1.597 kg/m², vượt giới hạn 976 kg/m²', en: '1,150 kg on a 90×80 cm base is 1,597 kg/m², over the 976 kg/m² limit' },
      { ja: '補強板を選び、床荷重を976kg/m²以下に下げる', vi: 'Chọn ván phân tải để tải sàn còn từ 976 kg/m² trở xuống', en: 'Choose a spreader that brings it to 976 kg/m² or less' },
      { ja: '箱2個を両側に置き、ベルトとネットで固定する', vi: 'Đặt hai thùng ở hai bên, chằng dây và phủ lưới', en: 'Put two boxes on either side, then strap and net' }
    ],
    manifest: [
      { id: 'm6_c1', tpl: 'HEAVY_DIE_1150', ideal: { xCm: 0, zCm: 0, spreaderId: 'BOARD_150x120' } },
      { id: 'm6_c2', tpl: 'BOX_STD_28', ideal: { xCm: -106, zCm: 0 } },
      { id: 'm6_c3', tpl: 'BOX_STD_28', ideal: { xCm: 106, zCm: 0 } }
    ],
    finish: { waterproof: false, tiedown: true, netOrDoor: true }
  }
];
