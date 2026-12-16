# T19 — Hạn đăng ký và lịch thi trong năm ở đầu trang chủ

**Người làm:** Claude · **Phát hành:** v65 · **Yêu cầu của chủ app:** thêm ở đầu trang một phần ghi hạn đăng ký và lịch thi trong năm.

## Người học thấy gì

![Điện thoại: trước, sau khi gọn, sau khi mở](assets/T19/truoc-sau-dien-thoai.jpg)

- **Luôn hiện:** kỳ tới của Số 1 và Số 2, gồm khoảng ngày đăng ký, ngày thi, thành phố và số ngày còn lại. Trạng thái tự đổi: sắp mở → đang nhận → hết hạn → đang thi → chờ kết quả.
- **Bấm "Lịch cả năm 2026 và nơi thi":** các kỳ từ 4/2026 đến 3/2027, nơi thi và số chỗ, lệ phí, giấy tờ cần có, nút mở thông báo của JAEA, các kỳ ở nước ngoài.
- **Chọn nơi thi** thì ô "Ngày thi" ở thẻ bên dưới đổi theo và đếm ngược.
- Tìm nhanh bằng "lịch thi", "hạn đăng ký", "締切", "deadline"… Đường dẫn thẳng: `#dashboard/exam`.

![Máy tính, lịch đang mở](assets/T19/may-tinh.jpg)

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

## Cách cập nhật khi JAEA đăng lịch mới

1. Mở https://exam.jaea.or.jp/, thêm kỳ mới vào `EXAM_ROUNDS` hoặc `EXAM_ABROAD` trong `src/data/examSchedule.js`, sửa `EXAM_CHECKED`.
2. Sang năm mới (JAEA đăng kế hoạch khoảng tháng 3): đổi `EXAM_YEAR` và thay các kỳ của năm cũ.
3. Chạy `bash scripts/check_all.sh`. Bước 19 kiểm tra ngày tháng và nhắc khi dữ liệu đã quá 30 ngày hoặc không còn kỳ nào nộp được.

## Phạm vi file

`src/data/examSchedule.js`, `src/core/examCalendar.js`, `src/modules/examCalendarUI.js` (mới) · `src/modules/dashboard.js`, `src/main.js`, `src/core/commandPalette.js`, `src/styles/learn.css`, `src/core/version.js` · `scripts/check_exam_schedule.mjs` (mới), `scripts/check_all.sh` · `offline-singlefile.html`, `sw.js` (do script build ghi) · tài liệu.
