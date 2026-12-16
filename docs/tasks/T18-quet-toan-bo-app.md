# T18 — Quét toàn bộ app và cải tiến

**Yêu cầu (16/12):** "Quét toàn bộ app hàng không và cải tiến thêm."

Cách làm: soát mã, nội dung, giao diện và 3D; sửa thẳng các lỗi tìm thấy; viết kiểm tra tự động để lỗi không quay lại.

## 1. Ôn thi và trang chủ
- Bộ máy thi mới (`src/core/quizEngine.js`): ôn ngắt quãng (sai thì ôn lại trong ngày, rồi 1 → 3 → 7 → 14 ngày), thi thử đúng số câu, thời gian, mốc đỗ của từng phần 学科 / 実技 theo 試験実施要領 áp dụng từ 01/08/2026. Đóng app giữa chừng không mất bài.
- Trang chủ chỉ còn việc nên làm hôm nay, ngày thi và lộ trình 4 chặng. Mọi con số tiến độ tính ở một nơi (`src/core/progress.js`).
- Thêm 16 câu thực hành (実技); sửa đáp án lẫn ngôn ngữ, câu trùng, câu sai số liệu.
- W&B: 14 ca chấm theo đúng khách, hàng, nhiên liệu của chuyến (trước đây cấu hình nào PASS cũng qua).
- Từ điển: mỗi từ một dòng, nghĩa nằm cạnh chữ Nhật trên điện thoại; có nút che nghĩa để tự nhớ.

## 2. Lái xe NGO
- 6 bài SC1–SC6 theo giáo trình J03-5 / J03-6: hỏi tình huống trước, lái sau, chấm lỗi bằng chữ dễ hiểu.
- Bài thi lái tổng hợp; xe giao thông chạy bên trái, nhường đường đúng luật.

## 3. Xếp ULD 3D
- Dựng lại từ đầu: nhà kho, sàn lăn, xe nâng có người lái, hàng có nhãn, khung contour, lưới và dây chằng ôm theo hàng. 3 bước: Xếp → Cố định → Kiểm tra.
- Giới hạn trọng tâm theo ISO 21785; tải sàn; bỏ hệ số pallet không có nguồn.

## 4. Turnaround 3D (5 sân bay)
- Khung 3D và 12 việc nằm cạnh nhau; trên điện thoại khung 3D dính dưới thanh trên.
- `src/three3d/standGseLayout.js`: ô chờ, đường vào, chỗ áp tàu của 11 xe và chỗ đứng của người. Xe "nhìn trước" đường đi nên không chồng lên nhau, lên người, nón, càng hay động cơ.
- Ống lồng nối tới nhà ga và dốc xuống đúng bậu cửa; đẩy lùi ra đúng tim đường lăn, xe kéo bẻ lái rồi tách ra.
- Sửa dữ liệu: tàu đâm vào nhà ga ở Tân Chitose (S05, S14, S65); đường nội bộ chui dưới bụng tàu ở NRT, HND, KIX, CTS; giới hạn cỡ tàu theo vị trí đỗ (Code C/D/E) không có tác dụng; đổi vị trí đỗ làm hai tàu chồng nhau; xe trên đường nội bộ chạy bên phải với tốc độ 60–130 km/h.
- 4 sân bay ngoài NGO là mô hình rút gọn, không có số đo AIP từng vị trí đỗ.

## 5. Nền tảng
- Cài lên màn hình chính: `manifest.json` trỏ sai đường dẫn (mở ra trang 404), icon 404. Đã sửa và thêm icon PNG.
- `sw.js`: mở tức thì khi mất mạng; danh sách file và mã băm do `scripts/build_singlefile.py` tự ghi; tải thiếu file thì không cài bản mới.
- `build_singlefile.py` gộp mọi file CSS trong `src/styles/`, báo lỗi khi còn import chưa gộp.
- Số phiên bản ở `src/core/version.js` (v64), hiện ở chân menu trái.

## Kiểm tra tự động thêm mới
`check_learning` (câu hỏi, đề thi, ôn ngắt quãng, W&B), `check_drive_scenarios` (xe tự lái 6 bài), `check_uld_build` (bản mẫu, lỗi, lưới), `check_stand_gse` (216 lượt phục vụ, 9 loại tàu), `check_turnaround_geo` (44 vị trí đỗ ở 5 sân bay).

## Nguồn
- Đề thi từ 01/08/2026: https://www.mlit.go.jp/koku/content/002015084.pdf
- Giáo trình 2号 (JAEA): https://exam.jaea.or.jp/wp-content/uploads/2025/02/b7e98ac4397f07101fbb927f57b77d2c.pdf
- Giới hạn trọng tâm ULD, ISO 21785: https://standards.iteh.ai/catalog/standards/iso/312bcc18-092c-4b11-849b-1edcb4824260/iso-21785-2020
- Pallet và container Boeing: https://boeing.com/content/dam/boeing/boeingdotcom/company/about_bca/pdf/CargoPalletsContainers.pdf
- Contour hầm dưới: https://www.exfreight.com/?p=27238
- AKH 1.134 kg: https://www.swissworldcargo.com/en/network_fleet/fleet_ulds/ulds/containers
- Pin dự phòng từ 24/04/2026: https://www.mlit.go.jp/report/press/kouku10_hh_000310.html
- Tín hiệu tay: https://lernprogramm.sphair.ch/en/taxiing/marshalling-signals
- Cách ly hàng nguy hiểm: https://www.dgsafety.com/images/table9.3A.pdf
- Luật lái xe NGO: 教材1 (2022-07-08), 教材2 (2022-07-11) đã có trong repo. Mốc đỗ 80% (hàng hoá 70%) là mục tiêu của app.

## Còn lại
- JAEA đã có bản REV2 của hai giáo trình 1号 (https://jaeaexamfee.stores.jp/categories/620f1aebc15c5a14ae534620). Câu hỏi 1号 trong app theo bản REV1 (2022-09); cần file REV2 để đối chiếu.

## Ảnh trước / sau
![Điện thoại](assets/T18/dien_thoai_truoc_sau.jpg)
![Turnaround](assets/T18/turnaround_truoc_sau.jpg)
![Xếp ULD](assets/T18/xep_uld_truoc_sau.jpg)
![Lái xe NGO](assets/T18/lai_xe_ngo_truoc_sau.jpg)
