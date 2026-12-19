// Tính trạng thái từng kỳ thi theo giờ Nhật (không đụng giao diện). Dữ liệu: src/data/examSchedule.js
const DAY = 86400000, JST = 9 * 3600000;

// '2027-01-21T10:00' hoặc '2027-01-21' (0 giờ), giờ Nhật → mốc thời gian, đúng ở mọi múi giờ của máy
export const jstMs = s => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number), [hh = 0, mm = 0] = s.slice(11).split(':').map(Number);
  return Date.UTC(y, m - 1, d, hh || 0, mm || 0) - JST;
};
const jstDay = ms => Math.floor((ms + JST) / DAY);
export const firstDay = r => r.days[0][0];
export const lastDay = r => r.days[r.days.length - 1][0];
// 年度 của một ngày 'YYYY-MM-DD': tháng 4 đến tháng 3 năm sau (2027-03-05 → 2026)
export const fiscalYear = s => { const [y, m] = s.split('-').map(Number); return m >= 4 ? y : y - 1; };
export const roundYear = r => fiscalYear(firstDay(r));

// key: soon (chưa mở) → open (đang nhận) → closed (hết hạn, chưa thi) → exam (đang thi) → wait (chờ kết quả) → done
// days: số ngày theo lịch tới mốc kế tiếp
export function roundState(r, now = Date.now()) {
  const until = s => jstDay(jstMs(s)) - jstDay(now), today = jstDay(now);
  if (now < jstMs(r.open)) return { key: 'soon', days: until(r.open) };
  if (now < jstMs(r.close)) return { key: 'open', days: until(r.close) };
  if (until(firstDay(r)) > 0) return { key: 'closed', days: until(firstDay(r)) };
  if (today <= jstDay(jstMs(lastDay(r)))) return { key: 'exam', days: 0 };
  if (r.result && until(r.result) > 0) return { key: 'wait', days: until(r.result) };
  return { key: 'done', days: 0 };
}

const byFirstDay = (a, b) => firstDay(a).localeCompare(firstDay(b));

// Kỳ nên để ý: kỳ còn nộp đơn được; không còn thì kỳ chưa thi xong hoặc đang chờ kết quả
export function nextRound(rounds, now = Date.now()) {
  const live = rounds.filter(r => roundState(r, now).key !== 'done').sort(byFirstDay);
  return live.find(r => now < jstMs(r.close)) || live[0] || null;
}
export const inOrder = rounds => [...rounds].sort(byFirstDay);

// Năm hiện trong bảng "cả năm": năm của kỳ tới; hết kỳ thì năm mới nhất có dữ liệu; không có dữ liệu thì năm hiện tại
export function shownYear(rounds, now = Date.now()) {
  const next = nextRound(rounds, now);
  if (next) return roundYear(next);
  if (rounds.length) return Math.max(...rounds.map(roundYear));
  return fiscalYear(new Date(now + JST).toISOString().slice(0, 10));
}
