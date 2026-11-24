# Kết nối API của frontend

Đối chiếu với các controller Spring Boot trong `../src/main/java` của kho backend và `docs/API_SPECIFICATION.md` ở thư mục gốc. Bản [bàn giao 44 endpoint](FE_API_INTEGRATION.md) là tài liệu lịch sử.

## Trạng thái theo màn hình

| Màn hình | Kết nối |
|---|---|
| Đăng nhập, tài khoản, hồ sơ | Đăng nhập, đổi mật khẩu, đăng xuất, quản lý tài khoản, hồ sơ sinh viên và giảng viên |
| Nhập học | Tải mẫu XLSX, nhập danh sách, chuẩn bị lớp hành chính, phân bổ, xác nhận và theo dõi thông báo |
| Học vụ và đăng ký | Tổng quan, bảng điểm, chương trình đào tạo, lớp mở, đăng ký và hủy đăng ký |
| Lớp học phần | Form mở lớp và sửa sức chứa đọc giá trị mặc định và giới hạn từ backend |
| Lịch học | Lịch tuần của sinh viên, giảng viên và admin học vụ. Admin có thể tạo, xem, dừng và áp dụng phương án, công bố hoặc thu hồi toàn kỳ |
| Giảng viên | Danh sách lớp được phân công, danh sách sinh viên và xuất Excel, nhập điểm quá trình, tải mẫu và nhập điểm Excel, xuất CSV điểm đã lưu |
| AI | Hỏi đáp quy chế, lịch sử và trích dẫn, tải lên và quản trị nguồn tri thức |
| Quản trị hệ thống | Đọc và cập nhật tham số theo revision |

## Phần còn thiếu

- Backend đã có API chi tiết nguồn tri thức, dữ liệu lịch chính thức toàn kỳ, chi tiết tài khoản và truy vấn học phần đã đăng ký riêng theo kỳ. Các màn hiện tại chưa gọi trực tiếp những route này. Các luồng tải mẫu nhập học, tải mẫu điểm và xuất danh sách lớp dùng phản hồi XLSX ngoài bảng client JSON dưới đây.
- Backend hiện chưa có REST cho tư vấn tốt nghiệp AI dựa trên dữ liệu cá nhân, refresh token, quản lý danh mục ngành/khoa/khóa và nhập điểm thi hoặc điểm tổng kết.
- Danh sách dưới đây dùng để kiểm tra method và path trong `ENDPOINTS`. Cần chạy backend với dữ liệu và tài khoản của từng vai trò để nghiệm thu toàn luồng.

## Endpoint trong client

| Method | Path |
|---|---|
| GET | `/api/v1/admin/system-configs` |
| PATCH | `/api/v1/admin/system-configs` |
| GET | `/api/v1/admin/users` |
| POST | `/api/v1/admin/users/{id}/lock` |
| POST | `/api/v1/admin/users/{id}/reset-password` |
| POST | `/api/v1/admin/users/{id}/unlock` |
| POST | `/api/v1/ai/chat` |
| GET | `/api/v1/ai/documents` |
| POST | `/api/v1/ai/documents` |
| DELETE | `/api/v1/ai/documents/{id}` |
| POST | `/api/v1/ai/documents/{id}/activate` |
| POST | `/api/v1/ai/documents/{id}/deactivate` |
| POST | `/api/v1/ai/documents/{id}/reprocess` |
| GET | `/api/v1/ai/sessions` |
| GET | `/api/v1/ai/sessions/{id}` |
| POST | `/api/v1/auth/change-password` |
| POST | `/api/v1/auth/login` |
| POST | `/api/v1/auth/logout` |
| GET | `/api/v1/lecturers` |
| POST | `/api/v1/lecturers` |
| GET | `/api/v1/lecturers/me/semesters/{id}/timetable` |
| GET | `/api/v1/lecturers/{id}` |
| PUT | `/api/v1/lecturers/{id}` |
| GET | `/api/v1/module-classes` |
| GET | `/api/v1/module-classes/configuration` |
| GET | `/api/v1/module-classes/{id}` |
| PATCH | `/api/v1/module-classes/{id}` |
| POST | `/api/v1/module-classes/{id}/cancel` |
| GET | `/api/v1/module-classes/{id}/process-scores` |
| PATCH | `/api/v1/module-classes/{id}/process-scores` |
| POST | `/api/v1/module-classes/{id}/process-scores/import` |
| GET | `/api/v1/module-classes/{id}/roster` |
| GET | `/api/v1/rooms` |
| POST | `/api/v1/rooms` |
| DELETE | `/api/v1/rooms/{id}` |
| GET | `/api/v1/rooms/{id}` |
| PUT | `/api/v1/rooms/{id}` |
| PATCH | `/api/v1/rooms/{id}/status` |
| GET | `/api/v1/semesters` |
| POST | `/api/v1/semesters` |
| GET | `/api/v1/semesters/{id}` |
| PUT | `/api/v1/semesters/{id}` |
| POST | `/api/v1/semesters/{id}/module-classes/batch` |
| GET | `/api/v1/semesters/{id}/module-classes/export-options` |
| POST | `/api/v1/semesters/{id}/module-classes/publish` |
| POST | `/api/v1/semesters/{id}/module-classes/withdraw-publication` |
| GET | `/api/v1/semesters/{id}/opening-subjects` |
| POST | `/api/v1/semesters/{id}/timetable-plans` |
| GET | `/api/v1/semesters/{id}/weekly-timetable` |
| GET | `/api/v1/student-admissions/configuration` |
| POST | `/api/v1/student-admissions/plans/import` |
| GET | `/api/v1/student-admissions/plans/{id}` |
| PATCH | `/api/v1/student-admissions/plans/{id}/allocation` |
| POST | `/api/v1/student-admissions/plans/{id}/applicants` |
| POST | `/api/v1/student-admissions/plans/{id}/confirm` |
| GET | `/api/v1/student-admissions/plans/{id}/notifications` |
| GET | `/api/v1/students` |
| POST | `/api/v1/students` |
| GET | `/api/v1/students/me` |
| PATCH | `/api/v1/students/me` |
| GET | `/api/v1/students/me/academic` |
| GET | `/api/v1/students/me/academic/transcript` |
| GET | `/api/v1/students/me/curriculum` |
| POST | `/api/v1/students/me/enrollments` |
| POST | `/api/v1/students/me/enrollments/{id}/drop` |
| GET | `/api/v1/students/me/semesters/{id}/registration` |
| GET | `/api/v1/students/me/semesters/{id}/timetable` |
| GET | `/api/v1/students/{id}` |
| PUT | `/api/v1/students/{id}` |
| GET | `/api/v1/subjects` |
| POST | `/api/v1/subjects` |
| DELETE | `/api/v1/subjects/{id}` |
| GET | `/api/v1/subjects/{id}` |
| PUT | `/api/v1/subjects/{id}` |
| POST | `/api/v1/subjects/{id}/deactivate` |
| POST | `/api/v1/subjects/{id}/prerequisites` |
| GET | `/api/v1/timetable-plans/{id}` |
| POST | `/api/v1/timetable-plans/{id}/apply` |
| POST | `/api/v1/timetable-plans/{id}/stop` |
| GET | `/api/v1/majors` |
| GET | `/api/v1/cohorts` |
| GET | `/api/v1/faculties` |
| GET | `/api/v1/student-admissions/plans/by-scope` |
| PATCH | `/api/v1/student-admissions/plans/{planId}/applicants/{applicantId}` |
| DELETE | `/api/v1/student-admissions/plans/{planId}/applicants/{applicantId}` |
| GET | `/api/v1/student-admissions/plans/{id}/notifications/progress` |
| GET | `/api/v1/student-admissions/plans/{id}/notifications/details` |
| GET | `/api/v1/admin/users/{id}` |
| GET | `/api/v1/ai/documents/{id}` |
| GET | `/api/v1/course-grades` |
| PATCH | `/api/v1/enrollments/{id}/course-grade` |
| POST | `/api/v1/module-classes/{id}/course-grades/import` |

| GET | `/api/v1/students/me/academic/registration` |
| GET | `/api/v1/semesters/{semesterId}/timetable` |

| POST | `/api/v1/cohorts` |
| GET | `/api/v1/training-types` |
