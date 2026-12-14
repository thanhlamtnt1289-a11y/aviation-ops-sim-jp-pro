# Mã đăng nhập chống chia sẻ (T16)

## Cách hoạt động
1. Bạn tạo mã trên trang quản lý, ví dụ `AOS-7DFC-6XMN-FM8E`, rồi gửi cho người mua.
2. Lần đầu mở app, người mua gõ **họ tên + email + mã**. Mã được gắn với người đó và với máy đó.
3. Mỗi mã dùng được tối đa **2 máy** (đổi được 1–10 cho từng mã).
4. App tự kiểm tra lại với máy chủ mỗi 30 phút và mỗi lần mở lại. Không có mạng thì vẫn dùng được tối đa 7 ngày.

## Tự phát hiện sao chép
| Trường hợp | App làm gì |
|---|---|
| Người khác (tên hoặc email khác) gõ mã | Từ chối, ghi lại tên + email người đó vào nhật ký |
| Gõ mã trên máy thứ 3 khi giới hạn là 2 | Từ chối, ghi cảnh báo |
| Chép dữ liệu trình duyệt sang máy khác | Máy mới bị đăng xuất, ghi cảnh báo "sao chép phiên" |
| Đủ **3 cảnh báo** | Mã **tự khoá**, mọi máy đang dùng mã đó bị đăng xuất trong vòng 30 phút |

Tên so khớp không phân biệt hoa thường, dấu cách thừa và dấu tiếng Việt ("Nguyễn Văn A" = "nguyen van a").

## Trang quản lý (`https://<địa-chỉ-worker>/admin`)
- Tạo 1–50 mã một lần, có ghi chú (ví dụ "khách lớp tháng 12").
- Xem từng mã: ai đang dùng, email, mấy máy, ở nước nào, lần cuối dùng, số cảnh báo, nhật ký.
- Nút: **Khoá mã**, **Mở khoá**, **Đặt lại** (xoá người dùng để bán lại), **Đổi số máy**, **Gỡ máy** (khi khách đổi điện thoại).

## Chặn được gì, không chặn được gì (nói thẳng)
Chặn được:
- Đưa mã cho bạn bè dùng: bị từ chối, bạn thấy ngay tên + email người đó.
- Một mã dùng trên nhiều máy hơn số đã bán.
- Tiếp tục dùng sau khi bạn khoá mã (tối đa 30 phút, hoặc 7 ngày nếu máy đó tắt mạng suốt).

Không chặn được (giới hạn của web app):
- **Mã nguồn đang công khai** trên GitHub, kể cả file `offline-singlefile.html`. Người biết lập trình có thể tải về và xoá đoạn kiểm tra mã. Muốn chặn phần này: chuyển repo sang **riêng tư** và đưa app lên host có kiểm tra mã ở phía máy chủ (Cloudflare Pages). Mình làm tiếp được khi bạn muốn.
- Quay màn hình / chụp ảnh: không chặn được trên web. Watermark mờ giờ có thêm **tên người mua + 4 ký tự cuối của mã**, nên ảnh hay video bị lan ra sẽ biết là của ai.
- Hai chiếc iPhone cùng đời: dấu vân tay phần cứng giống nhau, nên phát hiện "chép phiên" giữa hai máy đó yếu hơn; giới hạn số máy và so tên/email vẫn hoạt động.

## Bật lên (việc của bạn, khoảng 10 phút, miễn phí, không cần cài gì)
Máy chủ mã chạy trên Cloudflare Workers + KV (gói miễn phí: 100.000 lượt/ngày, đủ cho vài nghìn người dùng).

1. Tạo tài khoản Cloudflare miễn phí tại dash.cloudflare.com.
2. **Workers & Pages → Create → Create Worker**, đặt tên `aos-license`, bấm Deploy.
3. **Edit code**: xoá hết code mẫu, dán toàn bộ file `server/license-worker/worker.single.js`, bấm Deploy.
4. **Storage & Databases → KV → Create**, đặt tên `LICENSES`.
5. Vào worker `aos-license` → **Settings → Bindings → Add → KV namespace**: tên biến `LICENSES`, chọn `LICENSES`.
6. **Settings → Variables and Secrets**:
   - Thêm **Secret** `ADMIN_KEY` = mật khẩu quản trị bạn tự nghĩ (ít nhất 16 ký tự, giữ kín).
   - Thêm **Text** `ALLOWED_ORIGINS` = `https://thanhlamtnt1289-a11y.github.io`
7. Mở `https://aos-license.<tên-tài-khoản>.workers.dev/admin`, nhập mật khẩu, tạo thử 1 mã.
8. Gửi địa chỉ worker (không gửi mật khẩu) cho Claude. Claude dán vào `src/core/licenseConfig.js`, thử kích hoạt bằng mã thử, rồi mở PR bật cổng mã cho app.

Trước bước 8 app vẫn mở tự do như hiện nay, không ai bị khoá nhầm.

Người quen dùng dòng lệnh có thể làm thay bước 2–6 bằng `wrangler` với `server/license-worker/wrangler.toml`.

## File liên quan
- `server/license-worker/` — máy chủ mã (`src/`), bản 1 file để dán `worker.single.js` (tạo lại bằng `node server/license-worker/build-single.mjs`), `wrangler.toml`
- `src/core/licenseGate.js`, `src/core/licenseConfig.js` — màn hình kích hoạt trong app
- `src/core/watermark.js` — watermark có tên người mua
- `scripts/check_license.mjs` — 27 bài kiểm tra tự động (bước 16 của `check_all.sh`)
