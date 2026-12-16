// Hình vẽ cho câu hỏi và bài tập: nhãn hàng nguy hiểm, biển báo sân bay, tín hiệu tay của Marshaller.
// Quy tắc: hình KHÔNG ghi sẵn đáp án (không chữ "FLAMMABLE", "HOLD SHORT"…), vì hình chính là câu hỏi.
// Tư thế tín hiệu tay theo ICAO Annex 2, Appendix 1 (nhìn từ buồng lái: tay phải của Marshaller nằm bên trái hình).

// ---------- Nhãn hàng nguy hiểm ----------
const FLAME = 'M0 -30 C3 -20 12 -15 14 -3 C16 9 9 20 0 22 C-9 20 -16 9 -13 -3 C-12 -9 -8 -12 -8 -18 C-4 -15 -2 -11 -2 -7 C2 -13 2 -22 0 -30 Z';
const flame = (c, y = 0, k = 1) => `<g transform="translate(100 ${y}) scale(${k})"><path d="${FLAME}" fill="${c}"/><path d="M0 2 C3 7 6 9 5 14 C4 18 2 20 0 20 C-3 20 -5 17 -4 13 C-3 9 -1 7 0 2 Z" fill="${c === '#111' ? '#fff' : '#111'}" opacity=".16"/><rect x="-17" y="25" width="34" height="3.6" fill="${c}"/></g>`;
const SKULL = '<g transform="translate(100 62)" fill="#111"><path d="M0 -24 C14 -24 21 -15 21 -5 C21 2 17 6 13 8 L13 15 C13 17 12 18 10 18 L-10 18 C-12 18 -13 17 -13 15 L-13 8 C-17 6 -21 2 -21 -5 C-21 -15 -14 -24 0 -24 Z"/><g fill="#fff"><ellipse cx="-8.5" cy="-4" rx="5.4" ry="5"/><ellipse cx="8.5" cy="-4" rx="5.4" ry="5"/><path d="M0 2 L3.4 8 L-3.4 8 Z"/><rect x="-7" y="12" width="1.6" height="6"/><rect x="-2.4" y="12" width="1.6" height="6"/><rect x="2" y="12" width="1.6" height="6"/><rect x="6.4" y="12" width="1.6" height="6"/></g><g stroke="#111" stroke-width="6" stroke-linecap="round"><path d="M-27 20 L27 38 M27 20 L-27 38"/></g><g><circle cx="-28" cy="17" r="4.2"/><circle cx="-30" cy="23" r="4.2"/><circle cx="28" cy="17" r="4.2"/><circle cx="30" cy="23" r="4.2"/><circle cx="-28" cy="41" r="4.2"/><circle cx="-30" cy="35" r="4.2"/><circle cx="28" cy="41" r="4.2"/><circle cx="30" cy="35" r="4.2"/></g></g>';
const BOMB = '<g transform="translate(100 64)" fill="#111"><path d="M-12 6 A13 13 0 1 1 10 8 L4 2 L0 10 L-5 3 Z"/><path d="M-16 -18 l6 4 l-9 3 Z M2 -28 l2 8 l-7 -5 Z M18 -20 l-2 8 l-5 -6 Z M24 0 l-8 2 l5 -7 Z M22 18 l-8 -3 l8 -3 Z M6 26 l-1 -9 l6 6 Z M-12 25 l3 -8 l5 6 Z M-25 12 l8 -2 l-4 6 Z M-27 -6 l8 1 l-6 5 Z"/></g>';
const CORROSIVE = '<g transform="translate(100 56)"><g fill="none" stroke="#111" stroke-width="2.6"><path d="M-40 -16 L-16 -8 M-38 -23 L-13 -15" /><path d="M-40 -16 A3.6 3.6 0 0 1 -38 -23"/><path d="M40 -16 L16 -8 M38 -23 L13 -15"/><path d="M40 -16 A3.6 3.6 0 0 0 38 -23"/></g><g fill="#111"><path d="M-38 -17 L-17 -10 L-14 -14 L-36 -20 Z"/><path d="M38 -17 L17 -10 L14 -14 L36 -20 Z"/><path d="M-16 -4 c3 5 3 8 0 8 c-3 0 -3 -3 0 -8 Z M-12 6 c3 5 3 8 0 8 c-3 0 -3 -3 0 -8 Z M16 -4 c3 5 3 8 0 8 c-3 0 -3 -3 0 -8 Z M12 6 c3 5 3 8 0 8 c-3 0 -3 -3 0 -8 Z"/><path d="M-44 24 L-28 24 C-24 18 -20 17 -17 19 L-14 23 C-12 25 -9 25 -7 23 L-4 26 C-6 31 -12 32 -18 32 L-44 32 Z"/><path d="M6 24 L11 24 C12 28 17 28 18 24 L44 24 L44 32 L6 32 Z"/></g></g>';
const FLAME_O = `${flame('#111', 48, 0.82)}<circle cx="100" cy="82" r="10.5" fill="none" stroke="#111" stroke-width="5"/>`;
const STRIPES9 = '<g fill="#111"><path d="M64 46 h8 v46 h-8 Z M80 30 h8 v62 h-8 Z M96 14 h8 v78 h-8 Z M112 30 h8 v62 h-8 Z M128 46 h8 v46 h-8 Z M48 62 h8 v30 h-8 Z M144 62 h8 v30 h-8 Z"/></g>';
const TREFOIL = '<g transform="translate(100 56)" fill="#111"><circle r="4.6"/><path id="tf" d="M0 -7.4 m-3.7 1 L-12.6 -21.8 A25.2 25.2 0 0 1 12.6 -21.8 L3.7 -6.4 A7.4 7.4 0 0 0 -3.7 -6.4 Z"/><path transform="rotate(120)" d="M-3.7 -6.4 L-12.6 -21.8 A25.2 25.2 0 0 1 12.6 -21.8 L3.7 -6.4 A7.4 7.4 0 0 0 -3.7 -6.4 Z"/><path transform="rotate(240)" d="M-3.7 -6.4 L-12.6 -21.8 A25.2 25.2 0 0 1 12.6 -21.8 L3.7 -6.4 A7.4 7.4 0 0 0 -3.7 -6.4 Z"/></g>';
const BATTERY = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#111"><path d="M-26 -10 h16 v24 h-16 Z M-22 -14 h8 v4 h-8 Z" fill="none" stroke="#111" stroke-width="3"/><path d="M-4 -10 h16 v24 h-16 Z M0 -14 h8 v4 h-8 Z"/><path d="M18 -10 h14 l-5 8 l6 4 l-7 12 h-8 Z M21 -14 h8 v4 h-8 Z"/><path d="M34 -14 c2 5 7 7 7 12 c0 4 -3 7 -6 7 c-4 0 -6 -3 -5 -7 c1 -3 4 -6 4 -12 Z"/></g>`;

const DGR = {
  c1: { bg: '#F08A1D', num: '1', art: BOMB },
  c2: { bg: '#D6231F', num: '2', fg: '#fff', art: flame('#fff', 60) },
  c3: { bg: '#D6231F', num: '3', fg: '#fff', art: flame('#fff', 60) },
  c4: { bg: 'url(#dgr-stripes)', num: '4', art: flame('#111', 60) },
  c5: { bg: '#F6D21B', num: '5.1', art: FLAME_O },
  c6: { bg: '#fff', num: '6', art: SKULL },
  c7: { bg: '#fff', num: '7', art: TREFOIL, top: '#F6D21B' },
  c8: { bg: '#fff', num: '8', fg: '#fff', bottom: '#111', art: CORROSIVE },
  c9: { bg: '#fff', num: '9', art: STRIPES9, underline: true }
};
// Nhãn hình thoi 100×100 mm: viền trong cách mép 5 mm, ký hiệu ở nửa trên, số phân loại ở góc dưới
export function dgrLabelSvg(id, size = 128) {
  const d = DGR[id];
  if (!d) return '';
  const fg = d.fg || '#111';
  return `<svg viewBox="0 0 200 200" width="${size}" height="${size}" role="img" style="display:block;margin:0 auto;max-width:100%;height:auto;">
    <defs><pattern id="dgr-stripes" width="26" height="10" patternUnits="userSpaceOnUse" x="87"><rect width="26" height="10" fill="#fff"/><rect width="13" height="10" fill="#D6231F"/></pattern></defs>
    <polygon points="100,3 197,100 100,197 3,100" fill="${d.bg}" stroke="#111" stroke-width="1.5"/>
    ${d.top ? `<polygon points="100,3 197,100 3,100" fill="${d.top}"/>` : ''}
    ${d.bottom ? `<polygon points="197,100 100,197 3,100" fill="${d.bottom}"/>` : ''}
    <polygon points="100,15 185,100 100,185 15,100" fill="none" stroke="${d.bottom ? '#111' : fg}" stroke-width="1.8"/>
    ${d.bottom ? `<polyline points="185,100 100,185 15,100" fill="none" stroke="#fff" stroke-width="1.8"/>` : ''}
    ${d.art}
    <text x="100" y="${d.num.length > 1 ? 160 : 163}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${d.num.length > 1 ? 26 : 34}" font-weight="700" fill="${fg}">${d.num}</text>
    ${d.underline ? '<rect x="89" y="166" width="22" height="2.4" fill="#111"/>' : ''}
  </svg>`;
}
// Dấu pin lithium: viền gạch chéo đỏ, nhóm pin, dòng số UN
export function lithiumMarkSvg(un = 'UN3481', size = 150) {
  return `<svg viewBox="0 0 200 184" width="${size}" height="${Math.round(size * 0.92)}" role="img" style="display:block;margin:0 auto;max-width:100%;height:auto;">
    <defs><pattern id="li-hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="14" fill="#fff"/><rect width="7" height="14" fill="#D6231F"/></pattern></defs>
    <rect x="3" y="3" width="194" height="178" rx="3" fill="url(#li-hatch)" stroke="#111" stroke-width="1"/>
    <rect x="17" y="17" width="166" height="150" fill="#fff"/>
    ${BATTERY(94, 74, 1.5)}
    <text x="100" y="${un.length > 8 ? 146 : 148}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${un.length > 8 ? 19 : 28}" font-weight="700" fill="#111">${un}</text>
  </svg>`;
}
// Nhãn "Cargo Aircraft Only": chữ là một phần của nhãn thật nên giữ nguyên
export function caoLabelSvg(size = 190) {
  return `<svg viewBox="0 0 240 220" width="${size}" height="${Math.round(size * 0.917)}" role="img" style="display:block;margin:0 auto;max-width:100%;height:auto;">
    <rect x="2" y="2" width="236" height="216" rx="3" fill="#F08A1D" stroke="#111" stroke-width="3"/>
    <text x="120" y="38" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="700" fill="#111">CARGO AIRCRAFT ONLY</text>
    <g fill="#111"><path d="M28 112 C40 100 62 96 84 96 L150 96 L174 70 L188 70 L180 97 L206 100 C214 101 216 106 212 110 C204 118 176 122 150 122 L70 122 C50 122 34 120 28 112 Z"/><path d="M96 108 L136 108 L104 146 L90 146 Z" opacity=".9"/></g>
    <g fill="#F08A1D"><path d="M36 108 l12 -6 l6 0 l0 6 Z"/><rect x="64" y="101" width="20" height="15"/></g>
    <g fill="#111"><circle cx="196" cy="140" r="5"/><path d="M190 147 h12 v15 h-3 v14 h-6 v-14 h-3 Z"/><path d="M160 158 h22 v18 h-22 Z"/></g>
    <text x="120" y="204" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11.4" font-weight="700" fill="#111">FORBIDDEN IN PASSENGER AIRCRAFT</text>
  </svg>`;
}

// Hình cho các ca kiểm hàng nguy hiểm (module Hàng hóa)
export function renderDgrSvg(type) {
  if (type === 'class2') return dgrLabelSvg('c2', 112);
  if (type === 'class3') return dgrLabelSvg('c3', 112);
  if (type === 'class7_ti') return dgrLabelSvg('c7', 112);
  if (type === 'class9_dryice') return dgrLabelSvg('c9', 112);
  if (type === 'class9_li') return lithiumMarkSvg('UN3481', 122);
  return caoLabelSvg(150);
}

// ---------- Biển báo & vạch sơn ----------
const PAVE = '<rect x="1" y="1" width="298" height="158" rx="8" fill="#4B5563"/><g fill="#fff" opacity=".05"><circle cx="40" cy="30" r="2"/><circle cx="96" cy="120" r="2"/><circle cx="214" cy="40" r="2"/><circle cx="262" cy="128" r="2"/><circle cx="150" cy="76" r="2"/></g>';
const SKY = '<defs><linearGradient id="qv-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17233A"/><stop offset="1" stop-color="#31445F"/></linearGradient></defs><rect x="1" y="1" width="298" height="158" rx="8" fill="url(#qv-sky)"/><path d="M1 128 H299 V151 Q299 159 291 159 H9 Q1 159 1 151 Z" fill="#3F4A58"/>';
const box = inner => `<svg viewBox="0 0 300 160" width="300" height="160" role="img" style="display:block;margin:0 auto;max-width:100%;height:auto;">${inner}</svg>`;
// Máy bay nhìn từ trên, mũi hướng lên
const PLANE_TOP = (x, y, k, fill = '#E5EAF0') => `<g transform="translate(${x} ${y}) scale(${k})" fill="${fill}" stroke="#64748B" stroke-width="1.2"><path d="M0 -58 C5 -54 7 -46 7 -36 L7 -14 L56 16 L56 24 L7 10 L6 40 L22 50 L22 56 L0 51 L-22 56 L-22 50 L-6 40 L-7 10 L-56 24 L-56 16 L-7 -14 L-7 -36 C-7 -46 -5 -54 0 -58 Z"/><rect x="20" y="-8" width="9" height="18" rx="4"/><rect x="-29" y="-8" width="9" height="18" rx="4"/></g>`;
const SIGNS = {
  sign_holdshort: () => box(`${PAVE}
    <path d="M150 1 V58 M150 104 V159" stroke="#111" stroke-width="9"/><path d="M150 1 V58 M150 104 V159" stroke="#F6C21B" stroke-width="5"/>
    <g stroke="#111" stroke-width="10"><path d="M14 64 H286 M14 76 H286"/></g><g stroke="#F6C21B" stroke-width="6"><path d="M14 64 H286 M14 76 H286"/></g>
    <g stroke="#111" stroke-width="10" stroke-dasharray="26 14"><path d="M14 88 H286 M14 100 H286"/></g><g stroke="#F6C21B" stroke-width="6" stroke-dasharray="22 18" stroke-dashoffset="-2"><path d="M14 88 H286 M14 100 H286"/></g>`),
  sign_rwy_mand: () => box(`${SKY}
    <g fill="#9CA3AF"><rect x="92" y="116" width="8" height="22"/><rect x="200" y="116" width="8" height="22"/></g>
    <rect x="62" y="40" width="176" height="78" rx="4" fill="#1F2937"/><rect x="67" y="45" width="166" height="68" rx="2" fill="#C81E1E"/>
    <text x="150" y="98" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="52" font-weight="700" fill="#fff" stroke="#111" stroke-width="1.2">36-18</text>`),
  sign_twy_loc: () => box(`${SKY}
    <g fill="#9CA3AF"><rect x="122" y="116" width="8" height="22"/><rect x="170" y="116" width="8" height="22"/></g>
    <rect x="100" y="34" width="100" height="84" rx="4" fill="#1F2937"/><rect x="106" y="40" width="88" height="72" fill="#0B0D10" stroke="#F6C21B" stroke-width="4"/>
    <text x="150" y="98" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="60" font-weight="700" fill="#F6C21B">A</text>`),
  sign_era_red: () => box(`${PAVE}
    <path d="M150 1 V159" stroke="#111" stroke-width="5"/><path d="M150 1 V159" stroke="#F6C21B" stroke-width="3"/>
    ${PLANE_TOP(150, 84, 1.06)}
    <path d="M70 14 H230 V148 H70 Z" fill="none" stroke="#E11D1D" stroke-width="5"/>
    <g transform="translate(34 92)"><rect x="-19" y="-11" width="38" height="22" rx="3" fill="#F3F4F6" stroke="#111"/><rect x="6" y="-9" width="10" height="18" rx="2" fill="#334155"/></g>
    <path d="M54 92 h8" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`),
  sign_hydrant: () => box(`${PAVE}
    <rect x="84" y="20" width="132" height="120" rx="4" fill="none" stroke="#E11D1D" stroke-width="5"/>
    <circle cx="150" cy="80" r="42" fill="#F6D21B" stroke="#111" stroke-width="2"/><circle cx="150" cy="80" r="33" fill="none" stroke="#B91C1C" stroke-width="3"/>
    <g fill="#111"><circle cx="150" cy="44" r="2.6"/><circle cx="150" cy="116" r="2.6"/><circle cx="114" cy="80" r="2.6"/><circle cx="186" cy="80" r="2.6"/></g>
    <text x="150" y="76" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="700" fill="#111">HYDRANT</text>
    <text x="150" y="91" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="700" fill="#111">FUEL PIT</text>`),
  sign_papi_ok: () => box(`<defs><linearGradient id="qv-night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#060B16"/><stop offset="1" stop-color="#14213A"/></linearGradient></defs><rect x="1" y="1" width="298" height="158" rx="8" fill="url(#qv-night)"/>
    <path d="M176 159 L204 54 H232 L296 157 Q294 159 290 159 Z" fill="#1F2937"/><g stroke="#fff" stroke-width="2" stroke-dasharray="8 8" opacity=".7"><path d="M232 159 L218 56"/></g>
    ${['#fff', '#fff', '#FF3B30', '#FF3B30'].map((c, i) => `<g transform="translate(${40 + i * 34} 92)"><rect x="-11" y="8" width="22" height="7" rx="2" fill="#475569"/><circle r="15" fill="${c}" opacity=".18"/><circle r="8" fill="${c}"/></g>`).join('')}`),
  sign_noentry: () => box(`${SKY}<rect x="146" y="104" width="8" height="34" fill="#9CA3AF"/><circle cx="150" cy="68" r="46" fill="#C81E1E" stroke="#fff" stroke-width="4"/><rect x="118" y="58" width="64" height="20" rx="2" fill="#fff"/>`),
  sign_apron_road: () => box(`${PAVE}
    <g stroke="#fff" stroke-width="5"><path d="M10 34 H290 M10 126 H290"/></g><path d="M10 80 H290" stroke="#fff" stroke-width="3.6" stroke-dasharray="22 16"/>
    <g transform="translate(86 104)"><rect x="-26" y="-12" width="52" height="24" rx="4" fill="#F6C21B" stroke="#111"/><rect x="10" y="-10" width="11" height="20" rx="2" fill="#334155"/></g>
    <g transform="translate(206 57)"><rect x="-30" y="-12" width="60" height="24" rx="4" fill="#E5E7EB" stroke="#111"/><rect x="-25" y="-10" width="11" height="20" rx="2" fill="#334155"/></g>
    <g stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M122 104 h18 m-7 -6 l7 6 l-7 6"/><path d="M166 57 h-18 m7 -6 l-7 6 l7 6"/></g>`)
};

// ---------- Tín hiệu tay ----------
// a = [khuỷu, bàn tay, đầu gậy] cho tay bên trái hình và bên phải hình; mark = nét chuyển động
const SH = { l: [131, 88], r: [169, 88] };
const arrow = (d, c = '#F6D21B', dash = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
const upDown = (x, y1, y2) => arrow(`M${x} ${y1} V${y2} M${x - 6} ${y1 + 8} L${x} ${y1} L${x + 6} ${y1 + 8} M${x - 6} ${y2 - 8} L${x} ${y2} L${x + 6} ${y2 - 8}`);
const SIGNALS = {
  marshal_straight: { l: [[102, 90], [98, 62], [96, 22]], r: [[198, 90], [202, 62], [204, 22]], mark: upDown(70, 30, 98) + upDown(230, 30, 98) },
  marshal_left: { l: [[100, 88], [72, 88], [30, 88]], r: [[198, 90], [202, 62], [204, 22]], mark: upDown(230, 30, 98) },
  marshal_right: { l: [[102, 90], [98, 62], [96, 22]], r: [[200, 88], [228, 88], [270, 88]], mark: upDown(70, 30, 98) },
  marshal_slow: { l: [[108, 108], [88, 124], [54, 138]], r: [[192, 108], [212, 124], [246, 138]], mark: upDown(36, 104, 150) + upDown(264, 104, 150) },
  marshal_stop: { l: [[112, 62], [128, 40], [170, 14]], r: [[188, 62], [172, 40], [130, 14]], mark: arrow('M34 96 C36 62 58 36 92 24 M82 20 L93 24 L86 33', '#F6D21B', '') + arrow('M266 96 C264 62 242 36 208 24 M218 20 L207 24 L214 33', '#F6D21B', '') },
  marshal_estop: { l: [[112, 62], [128, 40], [170, 14]], r: [[188, 62], [172, 40], [130, 14]], alarm: true, mark: arrow('M92 34 L74 26 M96 18 L82 6 M208 34 L226 26 M204 18 L218 6', '#FF5A4F') + arrow('M88 50 L68 50 M212 50 L232 50', '#FF5A4F') },
  marshal_chocks: { l: [[122, 58], [118, 30], [146, 22]], r: [[178, 58], [182, 30], [154, 22]], mark: arrow('M66 26 H98 M89 19 L98 26 L89 33') + arrow('M234 26 H202 M211 19 L202 26 L211 33') },
  marshal_cut: { l: [[116, 110], [112, 136], null], r: [[198, 92], [180, 76], [128, 74]], mark: arrow('M104 75 H64 M73 68 L64 75 L73 82') }
};
const limb = (pts, w, c) => `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
function armSvg(sh, [elbow, hand, tip]) {
  const wand = tip ? (() => {
    const dx = tip[0] - hand[0], dy = tip[1] - hand[1], L = Math.hypot(dx, dy) || 1, g = [hand[0] + (dx / L) * 9, hand[1] + (dy / L) * 9];
    return `${limb([hand, g], 7, '#1F2937')}${limb([g, tip], 12, 'rgba(255,122,26,.28)')}${limb([g, tip], 6.4, '#FF7A1A')}${limb([g, tip], 2, '#FFD9B8')}`;
  })() : '';
  return `${limb([sh, elbow, hand], 15, '#16324F')}${limb([sh, elbow, hand], 12, '#C9E234')}${limb([[elbow[0] + (hand[0] - elbow[0]) * .42, elbow[1] + (hand[1] - elbow[1]) * .42], [elbow[0] + (hand[0] - elbow[0]) * .58, elbow[1] + (hand[1] - elbow[1]) * .58]], 12, '#EEF2F6')}${wand}<circle cx="${hand[0]}" cy="${hand[1]}" r="6" fill="#F2C9A1" stroke="#16324F" stroke-width="1"/>`;
}
function marshalSvg(key) {
  const s = SIGNALS[key];
  if (!s) return '';
  return `<svg viewBox="0 0 300 200" width="300" height="200" role="img" style="display:block;margin:0 auto;max-width:100%;height:auto;">
    <defs><linearGradient id="qv-apron" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101B2E"/><stop offset="1" stop-color="#24344C"/></linearGradient></defs>
    <rect x="1" y="1" width="298" height="198" rx="8" fill="url(#qv-apron)" ${s.alarm ? 'stroke="#FF5A4F" stroke-width="3"' : ''}/>
    <path d="M1 168 H299 V191 Q299 199 291 199 H9 Q1 199 1 191 Z" fill="#3B4756"/>
    <ellipse cx="150" cy="186" rx="34" ry="5" fill="#000" opacity=".3"/>
    <g fill="none" stroke-linecap="round"><path d="M141 138 L138 182 M159 138 L162 182" stroke="#0E2034" stroke-width="17"/><path d="M141 138 L138 182 M159 138 L162 182" stroke="#1E3A5C" stroke-width="14"/><path d="M134 166 h9 M157 166 h9" stroke="#DDE4EC" stroke-width="4"/></g>
    <path d="M131 183 q-1 6 -7 6 h14 q4 0 4 -6 Z M158 183 q0 6 4 6 h14 q-6 0 -7 -6 Z" fill="#111827"/>
    <path d="M130 82 Q150 74 170 82 L173 142 Q150 148 127 142 Z" fill="#C9E234" stroke="#16324F" stroke-width="1.6"/>
    <path d="M137 79 L140 144 M163 79 L160 144" stroke="#EEF2F6" stroke-width="6"/><path d="M128.6 112 H171.4 M128 130 H172" stroke="#FF7A1A" stroke-width="9"/><path d="M128.6 112 H171.4 M128 130 H172" stroke="#EEF2F6" stroke-width="4"/>
    <rect x="143" y="68" width="14" height="12" rx="4" fill="#E0B187"/>
    <ellipse cx="150" cy="56" rx="13" ry="15" fill="#F2C9A1" stroke="#16324F" stroke-width="1"/>
    <path d="M134 52 Q134 33 150 33 Q166 33 166 52 L169 54 H131 Z" fill="#F8FAFC" stroke="#16324F" stroke-width="1.4"/><path d="M150 33 V50" stroke="#CBD5E1" stroke-width="3"/>
    <rect x="130" y="50" width="7" height="14" rx="3" fill="#D6231F"/><rect x="163" y="50" width="7" height="14" rx="3" fill="#D6231F"/>
    <g fill="#1F2937"><circle cx="145" cy="58" r="1.6"/><circle cx="155" cy="58" r="1.6"/></g><path d="M146 65 q4 2.4 8 0" stroke="#A8693F" stroke-width="1.4" fill="none"/>
    ${armSvg(SH.l, s.l)}${armSvg(SH.r, s.r)}${s.mark}
  </svg>`;
}

// ---------- Cửa vào chung ----------
export function renderQuizVisualSvg(key) {
  if (!key) return '';
  if (key === 'dgr_c9_li') return lithiumMarkSvg('UN3480 / UN3481');
  if (key === 'dgr_cao') return caoLabelSvg();
  if (key.startsWith('dgr_')) return dgrLabelSvg(key.slice(4));
  if (key.startsWith('sign_')) return SIGNS[key] ? SIGNS[key]() : '';
  if (key.startsWith('marshal_')) return marshalSvg(key);
  return '';
}

// ---------- Hình cho phần lái xe NGO ----------
// tr = hàm dịch t(ja, vi, en): có thì hiện chú thích (sổ tay), không có thì hình trống chữ (đề thi).
const cap = (x, y, txt, { size = 12.5, fill = '#fff', anchor = 'middle', weight = 700 } = {}) => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="-apple-system, 'Hiragino Sans', 'Noto Sans JP', 'Be Vietnam Pro', sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${txt}</text>`;
const frame = (inner, h = 180) => `<svg viewBox="0 0 360 ${h}" width="360" height="${h}" role="img" style="display:block;margin:0 auto;max-width:100%;height:auto;">${inner}</svg>`;
const pave = (h = 180) => `<rect x="1" y="1" width="358" height="${h - 2}" rx="8" fill="#4B5563"/>`;
const dark = (h = 180) => `<rect x="1" y="1" width="358" height="${h - 2}" rx="8" fill="#101B2E"/>`;
// Xe nhìn từ trên, đầu xe hướng lên
const VEH = (x, y, rot = 0, c = '#F6C21B') => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-11" y="-20" width="22" height="40" rx="4" fill="${c}" stroke="#111" stroke-width="1.2"/><rect x="-9" y="-16" width="18" height="9" rx="2" fill="#334155"/></g>`;
const PLANE_SIDEWAYS = (x, y, k) => `<g transform="rotate(-90 ${x} ${y})">${PLANE_TOP(x, y, k)}</g>`;

const NGO_VIS = {
  ngo_pass_colors: tr => {
    const rows = [['#2563EB', '青', 'Xanh dương', 'Blue'], ['#EAB308', '黄', 'Vàng', 'Yellow'], ['#DC2626', '赤', 'Đỏ', 'Red'], ['#38BDF8', '水色', 'Xanh nhạt', 'Light blue'], ['#9333EA', '紫', 'Tím', 'Purple']];
    return frame(`${dark(150)}${rows.map((r, i) => `<g transform="translate(${12 + i * 69} 16)"><rect width="60" height="${tr ? 94 : 112}" rx="5" fill="#fff"/><path d="M0 5 Q0 0 5 0 H55 Q60 0 60 5 V24 H0 Z" fill="${r[0]}"/><circle cx="19" cy="${tr ? 46 : 52}" r="10" fill="#CBD5E1"/><path d="M6 ${tr ? 66 : 74} q13 -14 26 0 Z" fill="#CBD5E1"/><rect x="36" y="${tr ? 40 : 46}" width="18" height="4" rx="2" fill="#94A3B8"/><rect x="36" y="${tr ? 50 : 56}" width="13" height="4" rx="2" fill="#CBD5E1"/><rect x="7" y="${tr ? 78 : 88}" width="46" height="6" rx="2" fill="#E2E8F0"/></g>`).join('')}
      ${tr ? rows.map((r, i) => cap(42 + i * 69, 133, tr(r[1], r[2], r[3]), { size: 11.5 })).join('') : ''}`, 150);
  },
  ngo_solid_dashed: tr => frame(`${pave()}
    ${[0, 180].map((o, i) => `<g transform="translate(${o} 0)"><g stroke="#fff" stroke-width="4"><path d="M34 12 V${tr ? 146 : 168} M146 12 V${tr ? 146 : 168}"/></g><path d="M90 12 V${tr ? 146 : 168}" stroke="#fff" stroke-width="4" ${i ? '' : 'stroke-dasharray="18 12"'}/>${VEH(62, tr ? 112 : 130)}<path d="M62 ${tr ? 86 : 104} C62 60 116 72 116 34 M110 42 L116 33 L122 42" fill="none" stroke="#F6D21B" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></g>`).join('')}
    <path d="M180 8 V${tr ? 150 : 172}" stroke="#111827" stroke-width="3"/>
    ${tr ? cap(90, 168, tr('破線：安全を確認して変更できる', 'Nét đứt: được đổi làn', 'Dashed: may change'), { size: 12 }) + cap(270, 168, tr('実線：変更・はみ出し禁止', 'Nét liền: cấm đổi làn', 'Solid: no crossing'), { size: 12, fill: '#FCA5A5' }) : ''}`),
  ngo_pbb_danger: tr => frame(`${pave()}<defs><pattern id="qv-red" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="14" fill="#E11D1D"/></pattern></defs>
    <rect x="1" y="1" width="358" height="26" fill="#94A3B8"/>${[...Array(12)].map((_, i) => `<rect x="${10 + i * 29}" y="6" width="22" height="13" fill="#64748B"/>`).join('')}
    <path d="M96 46 H292 V150 H96 Z" fill="url(#qv-red)"/><path d="M96 46 H292 V150 H96 Z" fill="none" stroke="#E11D1D" stroke-width="3"/>
    <circle cx="128" cy="36" r="17" fill="#E2E8F0" stroke="#111"/><g transform="rotate(27 128 36)"><rect x="128" y="25" width="152" height="22" rx="3" fill="#F1F5F9" stroke="#111"/><rect x="206" y="22" width="84" height="28" rx="3" fill="#E2E8F0" stroke="#111"/><rect x="236" y="14" width="14" height="44" rx="3" fill="#475569"/></g>
    <circle cx="236" cy="92" r="11" fill="#FB923C" opacity=".35"/><circle cx="236" cy="92" r="5.5" fill="#FB923C" stroke="#111"/>
    ${VEH(328, 118, -90)}<path d="M302 118 h-8" stroke="#fff" stroke-width="3"/>
    ${tr ? cap(180, 170, tr('車両は常に進入禁止・人は回転灯が消えている時だけ', 'Xe cấm vào mọi lúc, người chỉ vào khi đèn xoay tắt', 'Vehicles never; people only when the light is off'), { size: 12 }) : ''}`),
  ngo_front_priority: tr => frame(`${pave()}
    <path d="M180 12 L262 126 L98 126 Z" transform="rotate(180 180 69)" fill="#D6231F" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><path d="M180 34 L238 112 L122 112 Z" transform="rotate(180 180 69)" fill="#F8FAFC"/>
    <g transform="translate(180 50) scale(.56)" fill="#D6231F"><path d="M0 -58 C5 -54 7 -46 7 -36 L7 -14 L56 16 L56 24 L7 10 L6 40 L22 50 L22 56 L0 51 L-22 56 L-22 50 L-6 40 L-7 10 L-56 24 L-56 16 L-7 -14 L-7 -36 C-7 -46 -5 -54 0 -58 Z"/></g>
    <rect x="40" y="140" width="280" height="9" fill="#fff"/>
    ${tr ? cap(180, 170, tr('停止線で必ず止まり、航空機の動きを見る', 'Dừng tại vạch, quan sát tàu bay rồi mới đi', 'Stop at the line and check for aircraft'), { size: 12.5 }) : ''}`),
  ngo_service_lane: tr => frame(`${pave()}
    <path d="M1 44 H359 M1 120 H359" stroke="#E11D1D" stroke-width="4"/><path d="M1 82 H359" stroke="#111" stroke-width="5"/><path d="M1 82 H359" stroke="#F6C21B" stroke-width="2.6"/>
    <rect x="146" y="1" width="68" height="178" fill="#4B5563" opacity=".001"/>
    <g stroke="#fff" stroke-width="3.4"><path d="M144 4 V176 M216 4 V176" stroke-dasharray="11 9"/><path d="M149 14 V176 M211 14 V176" stroke-dasharray="11 9"/><path d="M180 4 V176"/></g>
    <rect x="152" y="134" width="26" height="5" fill="#fff"/><path d="M165 126 l-8 -13 h16 Z" fill="#D6231F" stroke="#fff" stroke-width="1.4"/>
    ${VEH(165, 160)}${PLANE_SIDEWAYS(62, 82, 0.62)}
    ${tr ? cap(292, 70, tr('誘導経路', 'Đường lăn vào bãi', 'Taxilane')) + cap(292, 100, tr('航空機が最優先', 'ưu tiên tàu bay', 'aircraft first'), { size: 12, weight: 600 }) + cap(292, 30, tr('出口では止まらない', 'không dừng ở lối ra', 'do not stop at exit'), { size: 12, weight: 600 }) : ''}`),
  ngo_blast_100m: tr => frame(`${pave()}<defs><linearGradient id="qv-jet" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FB923C" stop-opacity=".75"/><stop offset="1" stop-color="#FB923C" stop-opacity="0"/></linearGradient></defs>
    <path d="M1 72 H359" stroke="#111" stroke-width="5"/><path d="M1 72 H359" stroke="#F6C21B" stroke-width="2.6"/>
    <path d="M112 52 C180 36 260 30 330 34 L330 64 C250 62 180 60 112 60 Z" fill="url(#qv-jet)"/><path d="M112 92 C180 108 260 114 330 110 L330 80 C250 82 180 84 112 84 Z" fill="url(#qv-jet)"/>
    ${PLANE_SIDEWAYS(72, 72, 0.9)}
    <g stroke="#fff" stroke-width="3"><path d="M270 124 V176 M330 124 V176"/><path d="M300 124 V176" stroke-dasharray="9 7"/></g><rect x="272" y="126" width="26" height="5" fill="#fff"/>${VEH(285, 154)}
    <g stroke="#7DD3FC" stroke-width="2.4" fill="none"><path d="M122 138 H262 M130 132 L122 138 L130 144 M254 132 L262 138 L254 144"/></g>
    ${cap(192, 128, tr ? tr('100 m以上（約2スポット）', 'từ 100 m (khoảng 2 spot)', '100 m or more (about 2 stands)') : '? m', { fill: '#BAE6FD', size: tr ? 12.5 : 17 })}`),
  ngo_ils_sign: tr => frame(`<defs><linearGradient id="qv-sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1B2940"/><stop offset="1" stop-color="#3A4E69"/></linearGradient></defs><rect x="1" y="1" width="358" height="178" rx="8" fill="url(#qv-sky2)"/><path d="M1 146 H359 V171 Q359 179 351 179 H9 Q1 179 1 171 Z" fill="#4B5563"/>
    <g fill="#94A3B8"><rect x="128" y="112" width="7" height="46"/><rect x="225" y="112" width="7" height="46"/></g>
    <circle cx="180" cy="26" r="24" fill="#FF3B30" opacity=".22"/><circle cx="180" cy="26" r="13" fill="#FF3B30" stroke="#FECACA" stroke-width="2"/>
    <rect x="92" y="42" width="176" height="72" rx="4" fill="#fff" stroke="#D6231F" stroke-width="5"/>${cap(180, 74, 'ILS', { size: 25, fill: '#111', weight: 800 })}${cap(180, 100, '制限区域', { size: 19, fill: '#111', weight: 800 })}
    ${tr ? cap(180, 168, tr('赤灯が点いたら通行止め・反対側へ迂回', 'Đèn đỏ sáng: cấm đi, vòng sang phía kia', 'Red light on: closed, use the other side'), { size: 12.5 }) : ''}`),
  ngo_light_gun: () => {
    const L = [['#FF3B30', 0], ['#FF3B30', 1], ['#22C55E', 0], ['alt', 1], ['#fff', 1]];
    return frame(`${dark(150)}<path d="M1 124 H359 V141 Q359 149 351 149 H9 Q1 149 1 141 Z" fill="#334155"/>
      ${L.map(([c, f], i) => { const x = 42 + i * 69; const col = c === 'alt' ? '#FF3B30' : c; return `<g transform="translate(${x} 66)">${f ? [...Array(8)].map((_, k) => `<path d="M0 -24 V-32" stroke="${c === 'alt' && k % 2 ? '#22C55E' : col}" stroke-width="3.4" stroke-linecap="round" transform="rotate(${k * 45})"/>`).join('') : ''}<circle r="27" fill="${col}" opacity=".14"/>${c === 'alt' ? '<path d="M0 -17 A17 17 0 0 0 0 17 Z" fill="#FF3B30"/><path d="M0 -17 A17 17 0 0 1 0 17 Z" fill="#22C55E"/>' : `<circle r="17" fill="${col}"/>`}</g>`; }).join('')}`, 150);
  }
};
export function renderNgoVisualSvg(key, tr = null) { return NGO_VIS[key] ? NGO_VIS[key](tr) : ''; }
