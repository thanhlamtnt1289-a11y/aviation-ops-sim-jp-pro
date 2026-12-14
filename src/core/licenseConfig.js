// T16 — Mã đăng nhập (license). Để trống LICENSE_API = app mở tự do như trước (chưa bật).
// Sau khi dựng máy chủ mã (docs/LICENSE_LOGIN.md), dán địa chỉ worker vào đây, ví dụ:
//   export const LICENSE_API = 'https://aos-license.<tên-tài-khoản>.workers.dev';
// Đây là ngoại lệ duy nhất của quy tắc "không gọi API ngoài": chỉ gọi máy chủ mã của chính chủ app.
export const LICENSE_API = '';
// Kiểm tra lại online mỗi 30 phút; không có mạng thì phiên đã kích hoạt dùng tiếp tối đa 7 ngày.
export const LICENSE_RECHECK_MS = 30 * 60 * 1000;
