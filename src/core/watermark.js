// Watermark mờ lặp chéo trên toàn màn hình: "© Aviation Ops Sim JP Pro" + tên trang đang mở.
// Mục đích: ảnh chụp màn hình nào cũng mang tên app, khó nhận là nội dung của người khác.
// - pointer-events: none → không chặn bấm nút, kéo 3D, nhập liệu.
// - Màu lấy theo --text-primary (đổi theo giao diện sáng/tối), độ mờ chỉnh ở .app-wm trong app.css.
// - SVG chỉ dùng font hệ thống (ảnh SVG không tải được font web), không gọi mạng ngoài → vẫn 100% offline.

const APP_NAME = 'Aviation Ops Sim JP Pro';
const TILE_W = 320;
const TILE_H = 200;
let layer = null;
let lastKey = '';

function escXml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

let licensee = '';

// T16: tên người mua + 4 ký tự cuối mã hiện trong watermark → ảnh chụp/quay màn hình bị lộ là của ai.
export function setWatermarkLicensee(text) {
  licensee = String(text || '').trim().slice(0, 48);
  lastKey = null;
  if (layer) updateWatermark(lastPage);
}

let lastPage = '';
function tileUri(page) {
  const cx = TILE_W / 2, cy = TILE_H / 2;
  const font = "system-ui,-apple-system,'Hiragino Sans','Noto Sans JP','Segoe UI',sans-serif";
  const line3 = licensee ? `<text x="${cx}" y="${cy + 28}" font-size="11" font-weight="500">${escXml(licensee)}</text>` : '';
  const line2 = (page ? `<text x="${cx}" y="${cy + 12}" font-size="12" font-weight="500">${escXml(page)}</text>` : '') + line3;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE_W}" height="${TILE_H}">`
    + `<g transform="rotate(-30 ${cx} ${cy})" text-anchor="middle" font-family="${font}" fill="#000">`
    + `<text x="${cx}" y="${page ? cy - 6 : cy}" font-size="15" font-weight="700">© ${APP_NAME}</text>${line2}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function updateWatermark(pageName) {
  if (typeof document === 'undefined' || !document.body) return;
  const page = String(pageName || '').trim().slice(0, 40);
  lastPage = page;
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'app-wm';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }
  if (page === lastKey && layer.style.maskImage) return;
  lastKey = page;
  const uri = tileUri(page);
  layer.style.webkitMaskImage = uri;
  layer.style.maskImage = uri;
}
