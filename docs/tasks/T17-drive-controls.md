# T17 — Chọn kiểu nút lái xe kéo (Joystick hoặc Nút điều hướng)

**Yêu cầu (14/12):** nút điều khiển xe kéo (TT) trong 3D cần cho người dùng chuyển giữa chế độ joystick và nút điều hướng.

## Làm gì
- Thêm lựa chọn `a3d.ui.ctl` = `joy` (mặc định, như cũ) hoặc `dpad`. Lưu trong `localStorage` (`a3d.oc.v1`, khoá `ctl`).
- Đổi ngay trên màn hình lái: nút gạt nhỏ 🕹 / ✚ phía trên bộ điều khiển. Đổi trong ⚙ Cài đặt: "Kiểu lái xe".
- Đổi chế độ không dựng lại cảnh 3D (chỉ đổi class trên HUD), và thả hết phím đang giữ.
- Nút điều hướng: ▲ tiến, ▼ lùi/phanh, ◀ ▶ đánh lái. Một ngón có thể trượt giữa các nút hoặc giữ chéo (▲+◀); ngón thứ hai giữ nút khác được.
- Ga và lái tăng dần khi giữ nút (lái ~0,4 s tới hết, ga ~0,3 s), thả ra thì về 0 nhanh → điều chỉnh mịn trên điện thoại. Số R giữ nguyên quy tắc của joystick.
- Không đổi vật lý kéo, giới hạn tốc độ NGO, giới hạn dolly (bulk tối đa 6 = 3+3; PMC 96" tối đa 5 rỗng / 1 có hàng).
- Camera tự do (Free cam) vẫn dùng joystick như cũ.

## Phạm vi file
`src/modules/airport3dModule.js`, `src/styles/app.css`, `sw.js` (cache v63), `offline-singlefile.html`, tài liệu này.

## Ảnh xem thử (mô phỏng giao diện, vẽ lại từ CSS)
![Joystick](assets/T17/ctl_joystick.jpg)
![Nút điều hướng](assets/T17/ctl_dpad.jpg)
