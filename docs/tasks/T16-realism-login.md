# T16 — 3D chân thật hơn + mã đăng nhập chống chia sẻ

Người làm: Claude (Lâm giao 14/12/2026). Hai phần, cùng PR #34.

## Phần A — 3D chân thật hơn
Module chung mới `src/three3d/realism3D.js` (toàn bộ tạo bằng Canvas/shader, không tải mạng, chạy được trong bản offline):
- **Nền sân đỗ bê tông thật**: tấm bê tông 5 m × 5 m (đúng cỡ tấm PCC sân bay), mỗi tấm một sắc xám riêng, cốt liệu lấm tấm, khe chèn nhựa đen, vết nứt chân chim, vệt dầu. UV tính theo mét nên tấm đúng kích thước ở cả 2 cảnh.
- **Phong hoá theo toàn sân** (shader, tọa độ thế giới): mảng đậm nhạt 50–100 m, vệt cao su/bẩn, không còn thấy lặp ô. Trời mưa: nền sẫm và bóng ướt.
- **Bóng tiếp đất** (ambient occlusion giả): vệt tối mềm dưới máy bay (thân, càng chính, càng mũi, cánh), dưới mọi xe GSE, dolly, xe kéo và nhân viên. Máy bay cất cánh thì bóng mờ dần. Mỗi vệt chỉ 2 tam giác.
- **Biển vịnh Ise**: bỏ kim loại 0.62 (mặt gương tối), thành mặt nước có gợn sóng trôi (normal map tự sinh). Turnaround: nước đúng màu (có tone-map + sRGB).
- **Núi xa**: thay 3 hình nón bằng 2 lớp dãy núi mờ (Suzuka ở phía Tây), màu hoà vào chân trời theo thời tiết/giờ.
- **Điện thoại**: lần đầu mở trên điện thoại chọn đồ hoạ "Vừa" (mượt), máy tính giữ "Cao". Người dùng vẫn đổi được.
- Giữ nguyên giới hạn kéo NGO: bulk cart tối đa 6 (3+3), dolly PMC 96" tối đa 5 rỗng / 1 có hàng.

Nghiệm thu: `bash scripts/check_all.sh` đạt 15/15, `python3 scripts/build_singlefile.py` OK, ảnh trước/sau.

## Phần B — Mã đăng nhập gắn người dùng
Thiết kế, cách bật và giới hạn: `docs/LICENSE_LOGIN.md`.
- Máy chủ mã: Cloudflare Worker + KV (`server/license-worker/`), trang quản lý `/admin`.
- Mã gắn tên + email + máy; giới hạn số máy; phát hiện người khác dùng, máy thứ N+1, phiên chép sang máy khác; tự khoá sau 3 cảnh báo; khoá / mở / đặt lại / gỡ máy bằng tay.
- App: màn hình kích hoạt 3 ngôn ngữ, phiên ký ES256 kiểm offline, kiểm lại online 30 phút; watermark có tên người mua.
- Chưa dán địa chỉ máy chủ thì app mở tự do như cũ.

Nghiệm thu: bước 16 của `check_all.sh` (27 bài) đạt.
