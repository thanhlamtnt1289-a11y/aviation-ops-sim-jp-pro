# T15 — Đề xuất nâng cấp giao diện Sân bay 3D (phong cách GTA-like, trong giới hạn trình duyệt)

Trạng thái: ĐỀ XUẤT — chờ Lâm chọn hạng mục. Không làm trước khi được duyệt.

## 0. Giới hạn cần biết
- Đồ họa kiểu GTA 6 (ánh sáng toàn cảnh, phản chiếu thật, bóng đổ mềm) không chạy được trên iPhone trong trình duyệt với ngân sách hiện tại: main đang ~1.500 draw call (Mac headless) và ~250k tam giác (iPhone).
- Có thể đạt phong cách "điện ảnh" bằng ánh sáng, hậu xử lý nhẹ, HUD kính mờ và chuyển động mượt. Mục tiêu: 60 fps trên iPhone, không tăng draw call quá 20%.

## 1. Hạng mục đề xuất (ưu tiên từ trên xuống)

### U1. HUD kiểu kính mờ & nhấn màu (ít rủi ro, làm trước)
- Pill, nút lái, bảng log: nền kính mờ (`backdrop-filter: blur`), viền sáng mảnh, bóng đổ mềm.
- Bảng màu: một màu nhấn duy nhất (cyan) cho trạng thái bình thường, cam cho cảnh báo, đỏ cho va chạm.
- Nút R/D, Nối/Tháo: trạng thái bật có viền phát sáng nhẹ, không đổi bố cục.
- Không thêm lớp chồng lấn; giữ bố cục gọn, sạch (theo sở thích của Lâm).

### U2. Ánh sáng & sương mù ban ngày/hoàng hôn
- Thêm hai chế độ: ban ngày (mặc định) và hoàng hôn (ánh vàng dài, bóng dài).
- Sương mù mỏng ở xa để che mép cảnh.
- Chi phí: chỉ đổi đèn và fog, không thêm vật thể.

### U3. Hậu xử lý nhẹ (tùy chọn, bật trong Cài đặt)
- Bloom nhẹ cho đèn đường và đèn xe, vignette nhẹ.
- Tắt mặc định trên iPhone; chỉ bật khi FPS > 50 trong 10 giây đầu (tự hạ cấp).
- Cần đo: bloom có thể làm FPS giảm mạnh trên iPhone.

### U4. Camera & chuyển động điện ảnh
- Chuyển camera mượt (ease-in-out), rung nhẹ khi va chạm (đã có `camShake`, chỉ tinh chỉnh).
- Chuyển cảnh giữa Flight/Drive không nháy trắng.

### U5. Minimap/la bàn sân đỗ (HUD)
- Vòng tròn nhỏ góc trên phải, hiển thị vị trí xe lái và các xe sim gần nhất.
- Dùng Canvas 2D riêng, không đụng WebGL.

## 2. Tiêu chí nghiệm thu
1. `scripts/check_all.sh` đạt 14/14 (hoặc thêm bước kiểm tra UI nếu cần).
2. Headless: không lỗi JavaScript, bấm R/Nối/Đặt nhanh/Camera không tạo lại canvas.
3. iPhone: FPS trung bình ≥ 55 khi lái và có nhiều xe; số đo `ctx` vẫn 0/0.
4. Ảnh so sánh trước/sau cho từng hạng mục U1–U5 (Claude chụp và gửi).

## 3. Thứ tự đề xuất
U1 → U4 → U2 → U5 → U3 (U3 chỉ làm nếu đo được FPS đủ).

## 4. Đã làm (Claude, 2026-12-05)
- U1 HUD kính mờ: pill, nút lái, joystick, Diag HUD, Đặt nhanh; một màu nhấn; trạng thái R/Nối/Phanh có viền sáng.
- Nhãn vùng: tối đa 2 dòng, ngắt theo cụm từ; bỏ phần "(制限…km/h)" vì ô tốc độ đã hiện giới hạn (đầy đủ ở tooltip). Hàng trên không còn đẩy nút ⓘ ra ngoài (390×844, 844×390, 1280×800 × JA/VI/EN).
- U2 ánh sáng ban ngày: mặt trời thấp và ấm hơn (bóng dài), trời xanh sâu hơn, sương mù gần hơn tạo chiều sâu, bê tông bớt chói.
- Vignette CSS + chỉnh màu (contrast/saturate) chỉ ở chất lượng "Cao", tự tắt nếu < 40 fps trong 4 s.
- U5 minimap: đã có sẵn, không làm thêm. U3 bloom: không làm (không có postprocessing, chi phí cao trên iPhone).
- Draw call không đổi (drive 337–338, flight ~1.370).
- Ảnh trước/sau: assets/T15/T15_truoc_sau.png
