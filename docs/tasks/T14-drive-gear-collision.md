# T14 — Sửa nút R (số lùi) làm reset cảnh 3D & va chạm xe TT với phương tiện sim

Trạng thái: đặc tả (Claude viết, chờ Lâm duyệt). Nhánh đề xuất: `agent/T14-drive-gear-collision`, base = main sau khi merge PR #29.

## 1. Triệu chứng (theo báo cáo của Lâm, iPhone, trang Sân bay 3D → Lái GSE)

- B1: Bấm nút bánh răng (R/D) → cảnh bị khựng và mọi phương tiện lùi lại khoảng 3–5 giây.
- B2: Bấm R lần 2 (chuyển sang D) → app văng, tải lại từ đầu.
- B3: Xe TT lao vào phương tiện khác (xe sim) thay vì va chạm, không có báo cáo sự cố.

Số đo sau khi xảy ra B1 (iPhone): `contextLostCount 0`, `navType back_forward`. Đây là dấu hiệu trang bị tải lại từ bộ nhớ đệm, không phải mất context WebGL.

## 2. Nguyên nhân đã xác minh trong code (nhánh `agent/T13` = main hiện tại `b56fd0a`)

### 2.1 B1, B2: nút R gọi `renderAirport3dUI()`

- `src/modules/airport3dModule.js` ~2725–2731:
  ```js
  drvGear.onclick = e => {
    e.stopPropagation();
    a3d.driveGear = a3d.driveGear === 'R' ? 'D' : 'R';
    if (a3d.driveGear === 'R') triggerYubikoshi('rev');
    renderAirport3dUI();   // ← vấn đề
  };
  ```
- `renderAirport3dUI()` gán lại `mount.innerHTML` (~1981) và tạo lại `<canvas id="airport3d-gl">` (~2105). Canvas WebGL cũ bị hủy, scene mới được dựng với trạng thái sim mới. Đây là lý do cảnh "lùi về trước" và xe trở về điểm xuất phát.
- Chính code đã cảnh báo điều này ở ~1791: *"update on-stage controls IN-PLACE (never call renderAirport3dUI() which destroys WebGL canvas!)"*. Nút R đã đi ngược quy tắc này.
- Các nút khác trong HUD lái cũng gọi `renderAirport3dUI()` (kiểm tra ~2755, ~2763 — `drvCouple`, `drvQuick`). Cùng lỗi, phải sửa cùng lúc.
- B2 là hệ quả: lần render thứ hai chồng lên scene vừa dựng, vượt giới hạn WebGL/bộ nhớ trên iPhone → tải lại trang.

### 2.2 B3: va chạm chỉ kiểm tra một tập cố định, không gồm xe sim

- `src/three3d/AirportScene3D.js` ~2653 `getDynamicColliders()` chỉ đăng ký ~15 đối tượng cố định (`tr_busE1`, `tr_dollyE1`, `tr_behind2`, `gse_loader`, ...) qua `pushVeh`/`pushPer`.
- Các xe sim của T11 (`this.ngoTraffic.agents()`, ~2141: di chuyển, đỗ, GSE) **không** được đưa vào danh sách này.
- `src/modules/airport3dModule.js` ~1031–1040 kiểm tra va chạm TT chỉ với `scene3d.getDynamicColliders()` và `cartPoses`. Vì vậy TT đi xuyên qua xe sim, không bị chặn, không sinh sự cố.
- Đường báo cáo sự cố (`logA3d`, overlay sự cố) chỉ được gọi khi `hitCol` tồn tại, nên xe sim không bao giờ tạo báo cáo.

## 3. Yêu cầu sửa

### R1. Nút R/D chỉ cập nhật tại chỗ (B1, B2)
- Thay `renderAirport3dUI()` trong `drvGear.onclick` bằng cập nhật DOM tại chỗ:
  - đổi class `a3d-drv-rev` của `#a3d-drv-gear`;
  - đổi nội dung `<span>` thành `R` hoặc `D`;
  - giữ `triggerYubikoshi('rev')` khi chuyển sang R.
- Áp dụng cùng nguyên tắc cho `#a3d-drv-couple` (toggleCoupleDolly) và `#a3d-drv-quick` (mở panel đặt nhanh). Nếu cần vẽ lại panel, chỉ cập nhật phần tử panel, không đụng canvas.
- Không được gọi `renderAirport3dUI()` từ bất kỳ handler nào trong HUD lái.

### R2. Va chạm với xe sim của T11 (B3)
- Trong `getDynamicColliders()`, thêm các agent từ `ngoTraffic.agents()` mỗi khung hình:
  - loại `vehicle` (và `person` nếu agent là GSE có người lái, nếu có trường đó);
  - tâm = `(x, z)` của agent; bán kính = `max(length, width)/2 + 0.6`, để bao được xe dài như xe buýt.
- Agent đang ở trạng thái `parked` vẫn là vật cản.
- Không đăng ký agent đang `pushback` kéo TT (tránh TT tự va vào xe mình kéo), dùng trường `coupledTo` hoặc `towing` để lọc.
- Giữ nguyên logic hiện có cho `tr_*`, `gse_*`.

### R3. Báo cáo sự cố khi va chạm (B3)
- Khi `hitCol` là agent sim, gọi cùng luồng báo cáo đang dùng cho xe cố định: ghi `logA3d` (song ngữ JA/VI/EN) và đưa vào overlay sự cố.
- Nội dung báo cáo gồm: loại xe TT, loại xe bị va (lấy từ `kind` và `type` của agent), tốc độ va chạm (`impactKmh`).

### R4. Không tải lại / không lùi thời gian
- Sau R1, chạy 10 lần bấm R liên tiếp trong 30 giây. Yêu cầu:
  - `contextLostCount` = 0 và `contextRestoredCount` = 0;
  - `navType` không đổi sang `reload` hoặc `back_forward`;
  - vị trí agent (`ngoTraffic.agents()`) tiếp tục theo thời gian, không quay về trạng thái trước đó.

## 4. Kiểm tra nghiệm thu

Tất cả chạy trên PR, Antigravity không tự merge:

1. `bash scripts/check_all.sh` → 14/14 PASS. Thêm bước nhỏ `check_drive_collision.mjs`: TT chạy thẳng vào một agent sim thì `hitCol` có giá trị và sinh một bản ghi sự cố.
2. Trình duyệt headless, viewport 844×390, cảm ứng:
   - vào Lái GSE, bấm R 10 lần → số đo FPS và context như R4;
   - TT chạy vào xe sim → có dòng sự cố trong log.
3. Trên iPhone (Lâm kiểm tra): bấm R hai lần, không khựng, không tải lại; TT dừng lại khi chạm xe khác và có báo cáo.

## 5. Ngoài phạm vi

- Không sửa logic lái (joystick, gia tốc, phanh) trừ khi cần cho R2.
- Không tối ưu draw call (đã đo 258 dc trên iPhone, FPS 60).
