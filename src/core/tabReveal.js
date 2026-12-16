// Hàng tab cuộn ngang (điện thoại): khi màn hình vẽ lại, kéo tab đang chọn vào giữa tầm nhìn.
// Không có việc này thì chọn tab ở cuối hàng xong, hàng tab lại nhảy về đầu và không thấy mình đang ở đâu.
const ROWS = '.seg-tabs, .subtabs, .ub-chips, .h-scroll-row, .pov-bar, .ta-cam-bar';
const ACTIVE = '.active, .on, .btn-primary, [aria-selected="true"]';

export function initTabReveal() {
  if (typeof document === 'undefined' || !document.body) return;
  const pending = new Set();
  const flush = () => {
    for (const row of pending) {
      if (!row.isConnected || row.scrollWidth <= row.clientWidth + 4) continue;
      const tab = row.querySelector(ACTIVE);
      if (tab) row.scrollLeft = Math.max(0, tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2);
    }
    pending.clear();
  };
  const take = n => {
    if (n.nodeType !== 1) return;
    if (!pending.size) requestAnimationFrame(flush);
    if (n.matches(ROWS)) pending.add(n);
    n.querySelectorAll(ROWS).forEach(r => pending.add(r));
    const row = n.parentElement?.closest(ROWS); // chỉ thay ruột của hàng tab
    if (row) pending.add(row);
  };
  new MutationObserver(list => { for (const r of list) r.addedNodes.forEach(take); }).observe(document.body, { childList: true, subtree: true });
  take(document.body); // màn hình đầu tiên đã vẽ trước khi gọi hàm này
}
