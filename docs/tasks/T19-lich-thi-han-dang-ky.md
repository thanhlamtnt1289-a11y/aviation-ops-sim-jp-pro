# T19 — Hạn đăng ký và lịch thi trong năm ở đầu trang chủ

**Người làm:** Claude · **Phát hành:** v65, v66 · **Yêu cầu của chủ app:** thêm ở đầu trang một phần ghi hạn đăng ký và lịch thi trong năm (v65); kèm mục link đăng ký, và mỗi tuần tự xem JAEA để cập nhật (v66).

## Người học thấy gì

![Điện thoại: trước, sau khi gọn, sau khi mở](assets/T19/truoc-sau-dien-thoai.jpg)

- **Luôn hiện:** kỳ tới của Số 1 và Số 2, gồm khoảng ngày đăng ký, ngày thi, thành phố và số ngày còn lại. Trạng thái tự đổi: sắp mở → đang nhận → hết hạn → đang thi → chờ kết quả.
- **Bấm "Lịch cả năm 2026 và nơi thi":** các kỳ từ 4/2026 đến 3/2027, nơi thi và số chỗ, lệ phí, giấy tờ cần có, nút mở thông báo của JAEA, các kỳ ở nước ngoài.
- **Chọn nơi thi** thì ô "Ngày thi" ở thẻ bên dưới đổi theo và đếm ngược.
- **Link đăng ký** (v66): ① trả lệ phí trên STORES (nút mở đúng trang bán vé ghi trong thông báo), ② làm theo email JAEA gửi để điền thông tin, cần ảnh chân dung chụp trong 3 tháng và ảnh thẻ cư trú, ③ với Số 2 thêm phiếu 技能進度確認票. Kèm link hướng dẫn mua vé và thông báo của JAEA. Hết hạn thì chỉ còn dòng "Kỳ này đã hết hạn đăng ký".
- Tìm nhanh bằng "lịch thi", "hạn đăng ký", "締切", "deadline"… Đường dẫn thẳng: `#dashboard/exam`.

![Máy tính, lịch đang mở](assets/T19/may-tinh.jpg)

![Mục link đăng ký: Số 1 đang nhận đơn, Số 2, hết hạn (v66)](assets/T19/link-dang-ky.jpg)

## Dữ liệu (đọc trên trang JAEA ngày 16/12/2026)

| Loại | Đăng ký (giờ Nhật) | Ngày thi | Kết quả | Thông báo |
|---|---|---|---|---|
| 1号 | 24/4 10:00 – 8/5 12:00 | 22/5 Tokyo, 25/5 Chiba, 27/5 Fukuoka, 28/5 Osaka | 7/6 | [?p=43102](https://exam.jaea.or.jp/?p=43102) |
| 1号 | 14/7 10:00 – 21/7 12:00 | 3/8 Nagoya, 4/8 Osaka, 12/8 Tokyo, 13/8 Chiba | 23/8 | [?p=51408](https://exam.jaea.or.jp/?p=51408) |
| 1号 | 14/10 10:00 – 21/10 12:00 | 4/11 Tokyo, 7/11 Chiba, 19/11 Fukuoka, 20/11 Osaka | 30/11 | [?p=59143](https://exam.jaea.or.jp/?p=59143) |
| **1号** | **21/1 10:00 – 4/2/2027 12:00** | 18/2 Chiba, 2/3 Tokyo, 3/3 Fukuoka, 4/3 Osaka, 5/3 Nagoya | 15/3 | [?p=61220](https://exam.jaea.or.jp/?p=61220) |
| 2号 | 16/4 10:00 – 23/4 12:00 | 21/5 Tokyo | 31/5 | [?p=43130](https://exam.jaea.or.jp/?p=43130) |
| 2号 | 21/4 10:00 – 23/4 12:00 | 1/6 Tokyo | 11/6 | [?p=43361](https://exam.jaea.or.jp/?p=43361) |
| 2号 | 10/10 10:00 – 17/10 12:00 | 5/11 Tokyo, 8/11 Chiba, 20/11 Osaka | 30/11 | [?p=59147](https://exam.jaea.or.jp/?p=59147) |
| **2号** | **14/1 10:00 – 20/1/2027 12:00** | 19/2 Chiba, 4/3 Osaka, 10/3 Tokyo | 20/3 | [?p=61227](https://exam.jaea.or.jp/?p=61227) |

Thi ở nước ngoài (chỉ 1号): `?p=` 42008, 43748, 50260, 53352, 56519, 56510, 60775, 61195. Trang ghi giờ địa phương, app đổi sang giờ Nhật (đều là 10:00 và 12:00).

Nguồn khác: [kế hoạch năm 2026 của JAEA](https://exam.jaea.or.jp/?page_id=30), [hướng dẫn thi 1号](https://exam.jaea.or.jp/?page_id=539), [hướng dẫn thi 2号](https://exam.jaea.or.jp/?page_id=28077) (phải nộp 技能進度確認票, mọi mục 優良).

### Chỗ trang JAEA ghi không khớp

- **?p=61220 (1号, tháng 2–3/2027):** hạn nộp trong bài là 4/2 12:00, ở tiêu đề là 8/2. App lấy 4/2 và có dòng lưu ý. Hai thông báo mới còn gõ nhầm năm của hạn nộp (2026 thay vì 2027).
- **?p=43102 (1号, tháng 5/2026):** tiêu đề ghi 26 và 27/5, phần chi tiết ghi Fukuoka 27/5, Osaka 28/5. App theo phần chi tiết.

## Đăng ký thi gồm 2 bước (nguồn cho mục link đăng ký)

- Thông báo ?p=61220 và ?p=61227 dẫn tới trang mua vé https://jaea-exam.stores.jp/ ; kỳ Bangladesh ?p=61195 dẫn tới https://jaeaexamfee.stores.jp/ . Vì vậy mỗi kỳ có trường `shop` riêng, chép từ thông báo.
- Mô tả vé trên STORES (ví dụ [kỳ 3/8/2026 ở Aichi](https://jaeaexamfee.stores.jp/items/6a4c81fac5bd302069760865)): chỉ trả lệ phí thì chưa được thi; trả xong phải làm theo email JAEA gửi để làm thủ tục đăng ký.
- [Hướng dẫn thi 1号](https://exam.jaea.or.jp/?page_id=539): lúc đăng ký phải tải lên ảnh chân dung chụp trong 3 tháng và ảnh thẻ (người ở Nhật dùng thẻ cư trú). [Hướng dẫn thi 2号](https://exam.jaea.or.jp/?page_id=28077): thêm 技能進度確認票 dạng PDF, mọi mục phải 優良.
- [利用ガイド](https://exam.jaea.or.jp/?page_id=8269): cách mua vé trên STORES (chọn ngày, buổi AM/PM, nơi thi; mua không cần tài khoản; trả bằng thẻ hoặc PayPal).

## Cách cập nhật khi JAEA đăng lịch mới

**Tự động:** việc định kỳ "Cập nhật lịch thi JAEA hằng tuần" chạy 7:33 sáng thứ Bảy (giờ Nhật). Nó đọc https://exam.jaea.or.jp/?cat=6, so số `?p=` với dữ liệu, có kỳ mới hoặc thay đổi thì sửa `src/data/examSchedule.js`, chạy `check_all.sh`, mở PR "[T19] Cập nhật lịch thi JAEA …" và nhắn anh Lâm kèm link đăng ký. Nó không tự gộp vào `main`. Kỳ nào sắp mở hoặc sắp hết hạn đăng ký trong 7 ngày tới cũng được nhắc.

**Bằng tay:**
1. Mở https://exam.jaea.or.jp/?cat=6, thêm kỳ mới vào `EXAM_ROUNDS` hoặc `EXAM_ABROAD` trong `src/data/examSchedule.js` (kèm `shop` là link mua vé trong thông báo), sửa `EXAM_CHECKED`.
2. Không cần đổi gì khi sang năm mới: năm (年度, tháng 4 đến tháng 3) tự tính theo ngày thi. Bảng "cả năm" hiện năm của kỳ còn đăng ký được. Kỳ có kết quả từ hơn 12 tháng trước thì bỏ đi.
3. Chạy `bash scripts/check_all.sh`. Bước 19 kiểm tra ngày tháng, link mua vé, việc chuyển sang năm mới, và nhắc khi dữ liệu đã quá 30 ngày hoặc không còn kỳ nào nộp được.

## Phạm vi file

`src/data/examSchedule.js`, `src/core/examCalendar.js`, `src/modules/examCalendarUI.js` (mới) · `src/modules/dashboard.js`, `src/main.js`, `src/core/commandPalette.js`, `src/styles/learn.css`, `src/core/version.js` · `scripts/check_exam_schedule.mjs` (mới), `scripts/check_all.sh` · `offline-singlefile.html`, `sw.js` (do script build ghi) · tài liệu.
