# Trang chủ công khai EduHub

Trang hiển thị banner tính năng, thông báo đào tạo, kế hoạch học vụ, biểu mẫu, hỗ trợ và đăng nhập.

- `HomePage.tsx` gắn bố cục tĩnh vào React và dùng `useAuth` để đăng nhập. Tài khoản đã xác thực có nút vào khu vực theo vai trò. Nếu backend yêu cầu đổi mật khẩu, `App` ưu tiên mở màn hình đổi mật khẩu.
- `home.html` và `homeBehavior.js` chứa nội dung trang công khai, bộ lọc thông báo, hộp thoại và banner luân phiên. Thông báo, kế hoạch và quy trình biểu mẫu là dữ liệu minh họa.
- `home.css` và `integration.css` giới hạn CSS trong trang chủ. `fonts.css` tải font Be Vietnam Pro và Noto Serif cục bộ.

Mục quên mật khẩu hướng dẫn người dùng liên hệ quản trị viên của nhà trường.
