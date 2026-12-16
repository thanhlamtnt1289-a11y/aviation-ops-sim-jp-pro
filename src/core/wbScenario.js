// Chấm bài cân bằng tải: đạt giới hạn chưa đủ, còn phải giữ đúng khách, hàng và nhiên liệu của chuyến.
// (Trước đây chỉ cần bấm chấm với bất kỳ cấu hình PASS nào là qua hết 14 bài mà không phải làm.)

const sum = o => Object.values(o || {}).reduce((a, v) => a + (typeof v === 'object' ? sum(v) : Number(v) || 0), 0);
export function loadTotals(inp) {
  return { pax: sum(inp.pax), cargo: sum(inp.holds) + sum(inp.ulds), block: Number(inp.fuel.block) || 0, taxi: Number(inp.fuel.taxi) || 0, trip: Number(inp.fuel.trip) || 0 };
}

// base = bài đang nạp: { id, aircraft, input, ref (lời giải mẫu), auto (đang xem lời giải mẫu) }
// state = { aircraftId, input, dow, dowArm, stdPaxWt, simError }; prof = hồ sơ tàu bay; res = kết quả tính W&B
export function judgeLoad(base, state, prof, res) {
  const issues = [];
  const add = (ja, vi, en) => issues.push({ ja, vi, en });
  const kg = n => Math.round(n).toLocaleString('en-US');
  if (!base || base.aircraft !== state.aircraftId) {
    add('先に「シナリオ読込」でこの課題を読み込んでください。', 'Hãy bấm “Tải kịch bản” để nạp đúng bài này trước.', 'Load this case first with “Load Case”.');
    return { ok: false, credit: false, issues };
  }
  const now = loadTotals(state.input), start = loadTotals(base.input), ref = loadTotals(base.ref || base.input);
  if (state.dow !== prof.dow || Math.abs(state.dowArm - prof.dowArm) > 1e-6 || state.stdPaxWt !== 75) {
    add('運航自重・アーム・旅客標準重量は変えられません。', 'Không được đổi DOW, cánh tay đòn hay cân nặng chuẩn của khách.', 'DOW, its arm and the standard passenger weight must stay as given.');
  }
  if (state.simError && (state.simError.unreportedAftKg || state.simError.unreportedFwdKg)) {
    add('未申告重量の設定を0に戻してください。', 'Đưa phần hàng quên khai báo về 0.', 'Set the unreported cargo back to 0.');
  }
  if (now.pax !== start.pax) {
    add(`旅客は${start.pax}名のままです（現在 ${now.pax}名）。席の移動だけで調整します。`, `Phải giữ đủ ${start.pax} khách (đang là ${now.pax}). Chỉ được đổi chỗ ngồi.`, `Keep all ${start.pax} passengers (now ${now.pax}). You may only reseat them.`);
  }
  // Chỉ được bớt hàng tới mức lời giải mẫu đã bớt (dung sai 2%), và không được thêm hàng
  const minCargo = Math.min(start.cargo, ref.cargo) * 0.98, maxCargo = start.cargo * 1.005;
  if (now.cargo < minCargo) add(`貨物を降ろしすぎです（現在 ${kg(now.cargo)}kg、最低 ${kg(minCargo)}kg）。`, `Bỏ lại quá nhiều hàng (đang ${kg(now.cargo)} kg, cần ít nhất ${kg(minCargo)} kg).`, `Too much cargo left behind (now ${kg(now.cargo)} kg, at least ${kg(minCargo)} kg required).`);
  if (now.cargo > maxCargo) add(`貨物が元より増えています（元 ${kg(start.cargo)}kg）。`, `Hàng nhiều hơn ban đầu (ban đầu ${kg(start.cargo)} kg).`, `There is more cargo than at the start (${kg(start.cargo)} kg).`);
  if (now.taxi !== start.taxi || now.trip !== start.trip) {
    add('地上走行燃料と消費燃料は飛行計画の値のままにします。', 'Nhiên liệu chạy lăn và nhiên liệu bay phải giữ như kế hoạch.', 'Taxi and trip fuel must stay as planned.');
  }
  if (now.block < Math.min(start.block, ref.block) - 50) add(`燃料が少なすぎます（最低 ${kg(Math.min(start.block, ref.block))}kg）。`, `Nhiên liệu quá ít (cần ít nhất ${kg(Math.min(start.block, ref.block))} kg).`, `Too little fuel (at least ${kg(Math.min(start.block, ref.block))} kg required).`);
  if (res.status !== 'PASS') {
    res.violations.forEach(v => add(v.ja || v.messageJa || '', v.vi || v.messageVi || '', v.en || v.messageEn || ''));
    if (!res.violations.length) add('制限を満たしていません。', 'Chưa đạt giới hạn.', 'Limits are not met.');
  }
  return { ok: issues.length === 0, credit: issues.length === 0 && !base.auto, issues };
}
