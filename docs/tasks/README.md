# Bảng điều phối task — Aviation Ops Sim JP Pro

Claude (đầu não) viết đặc tả · Antigravity / Gemini thực hiện · Claude review & gộp.

## Cách giao việc (người dùng làm)

Mở **Google Antigravity** với repo này (hoặc Gemini có quyền đọc/ghi repo) và gõ đúng 1 câu:

> Đọc `AGENTS.md` rồi thực hiện task **T0x** theo `docs/tasks/T0x-....md`. Tạo nhánh, mở Pull Request, không merge.

Xong thì báo Claude: **"review PR T0x"** — Claude sẽ kiểm tra, sửa nếu cần và gộp.

## Task đợt 1

| ID | Task | Giao cho | Ưu tiên | Trạng thái |
|---|---|---|---|---|
| [T01](T01-tg2-question-bank.md) | Ngân hàng 60 câu hỏi 特定技能2号 (JA/VI/EN) | **Gemini** | Cao | ✅ Đã gộp (PR #4) |
| [T02](T02-responsive-mobile.md) | Viết lại giao diện iPhone / iPad: dễ nhìn, dễ bấm | **Antigravity** | Cao | ✅ Đã gộp (PR #6) |
| [T02b](T02b-mobile-fixes.md) | Sửa 5 lỗi còn lại sau T02 (biểu đồ W&B, Thi/3D màn ngang, desktop, ngắt dòng) | **Antigravity** | Cao | ✅ Đã gộp (cùng PR #17) |
| [T05](T05-3d-era-camera-dolly.md) | 3D: GSE ngoài ERA khi máy bay vào spot · góc nhìn không tự nhảy · khớp nối dolly tiến/lùi · dọn nốt T02b | **Antigravity / Gemini** | Cao | ✅ Đã gộp (PR #17) |
| [T03](T03-glossary-consistency.md) | Rà soát thuật ngữ 3 ngôn ngữ thống nhất toàn app | **Gemini** | Trung bình | ✅ Đã gộp (PR #9, #31) |
| [T04](T04-distractor-length.md) | Cân độ dài phương án nhiễu (TG1 110 câu + NGO 50 câu) | **Gemini** | Cao | ✅ Đã gộp (PR #8) |
| [T06](T06-flight-schedule-shift-missions.md) | Bảng giờ bay (FIDS, Gantt spot, chi tiết chuyến) + nhiệm vụ theo ca ở 8 vị trí | **Antigravity** | Cao | ✅ Đã gộp (PR #18, #19) |
| [T08](T08-audit-fixes.md) | Sửa lỗi sau kiểm tra tổng thể main (W&B ca làm, resume 3D, script ERA hỏng, ULD tràn ngang…) | **Antigravity** | Cao | ✅ Đã gộp (PR #24) |
| [T09](T09-ngo-real-layout.md) | Sân đỗ NGO đúng thực tế theo AIP: 99 stand, pier chữ T, taxilane/đường GSE theo dữ liệu, ERA không đè đường (làm sau T08) | **Antigravity** | Cao | ✅ Đã gộp (PR #25) |
| [T10](T10-turnaround-sync-stale-frame.md) | Bản đồ Turnaround khớp sân bay 3D (348,79°, spot vuông góc, nhà ga từ dữ liệu) · xóa va chạm ma / tọa độ khung cũ · vạch vàng viền đen | **Antigravity** | Cao | ✅ Đã gộp (PR #26) |
| [T11](T11-ngo-traffic-sim.md) | Giao thông sân bay: máy bay theo vạch vàng, chờ nhau, 1 tàu trên đường băng · GSE nối đuôi, né nhau, đúng thứ tự · giờ cao điểm đông đúc (làm sau T10) | **Antigravity** | Cao | ✅ Đã gộp (PR #27) |
| [T12](T12-drive-ux-dolly-gse-models.md) | Lái bằng joystick · đặt nhanh GSE · bãi dolly có sẵn + nối 3+3 · model xe buýt / GSE phụ thật (làm sau T10) | **Antigravity** | Cao | ✅ Đã gộp (PR #28) |
| [T13](T13-fan-corner-stands.md) | Stand 8 & 18 (sát Sky Deck, gốc Centre Pier) đỗ chéo ~45° như cái quạt — dữ liệu xoay, vạch sơn, Turnaround, sim (làm ngay sau T12) | **Antigravity** | Cao nhất | ✅ Đã gộp (PR #29) |
| [T16](T16-realism-login.md) | 3D chân thật (bê tông tấm 5 m, bóng tiếp đất, biển, núi xa) + mã đăng nhập gắn người dùng, phát hiện chia sẻ, khoá mã | **Claude** | Cao | ✅ Đã gộp (PR #34, #35) |
| [T17](T17-drive-controls.md) | Nút lái xe kéo: chọn Joystick hoặc Nút điều hướng (đổi ngay trên màn hình + trong Cài đặt, lưu lựa chọn) | **Claude** | Vừa | ✅ Đã gộp (PR #36) |
| [T18](T18-quet-toan-bo-app.md) | Quét toàn bộ app: ôn thi, trang chủ, lái xe NGO, xếp ULD 3D, Turnaround 3D, cài lên màn hình chính | **Claude** | Cao | ✅ Đã gộp (PR #37) |
| [T19](T19-lich-thi-han-dang-ky.md) | Đầu trang chủ: hạn đăng ký và lịch thi trong năm (特定技能1号・2号, theo JAEA) | **Claude** | Cao | ✅ Đã gộp (PR #38) |
| [T19](T19-lich-thi-han-dang-ky.md#đăng-ký-thi-gồm-2-bước-nguồn-cho-mục-link-đăng-ký) | Link đăng ký (STORES → email JAEA, phiếu 2号) + lịch thi tự cập nhật mỗi tuần | **Claude** | Cao | Đang làm |

Làm **song song** được: T01 và T03 sửa file dữ liệu khác nhau, T02 chỉ sửa CSS/markup. Mỗi task 1 PR riêng.

## Mẫu mô tả Pull Request

```
## Task
[T0x] <tên task> — đặc tả: docs/tasks/T0x-....md

## Đã làm
- ...

## File đã sửa
- ...

## Nguồn tham khảo (task nội dung)
- ...

## Checklist
- [ ] Chỉ sửa file trong phạm vi cho phép
- [ ] node --check các file .js đã sửa: OK
- [ ] python3 scripts/build_singlefile.py: OK
- [ ] Đủ 3 ngôn ngữ JA / VI / EN, không lẫn tiếng Việt vào EN
- [ ] Không thêm CDN / API / dependency
- [ ] (Giao diện) ảnh chụp trước/sau đính kèm
```
