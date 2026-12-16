// Dùng chung cho mọi bài tập chọn đáp án: xáo thứ tự lựa chọn để đáp án đúng không nằm cố định ở ô A.

export function shuffleInPlace(arr, rnd = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function shuffled(arr, rnd = Math.random) { return shuffleInPlace([...arr], rnd); }

// Xáo mảng lựa chọn của từng bài (cùng một mảng, nên chỉ số đang dùng trên màn hình vẫn khớp).
// Gọi một lần khi mở app, và gọi lại mỗi khi người học bắt đầu lại lượt mới.
export function reshuffleOptions(items, key = 'options', rnd = Math.random) {
  items.forEach(it => { if (Array.isArray(it[key]) && it[key].length > 1) shuffleInPlace(it[key], rnd); });
  return items;
}

// Chọn n phần tử nhiễu khác nhau từ một danh sách (trừ các phần tử đã loại).
export function pickDistractors(all, exclude, n, rnd = Math.random) {
  return shuffled(all.filter(x => !exclude.includes(x)), rnd).slice(0, n);
}

// Một lượt bài tập: mỗi câu xuất hiện đúng một lần, thứ tự ngẫu nhiên, trả lời một lần nên điểm không vượt quá số câu.
export function newRound(n, rnd = Math.random) {
  return { order: shuffled(Array.from({ length: n }, (_, i) => i), rnd), i: 0, score: 0, picked: null, opts: null };
}
export const roundIndex = r => r.order[r.i];
export const roundIsLast = r => r.i >= r.order.length - 1;
export function answerRound(r, pick, ok) {
  if (r.picked !== null) return false;
  r.picked = pick;
  if (ok) r.score += 1;
  return true;
}
export function nextInRound(r, rnd = Math.random) {
  if (roundIsLast(r)) Object.assign(r, newRound(r.order.length, rnd));
  else { r.i += 1; r.picked = null; r.opts = null; }
}

export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
