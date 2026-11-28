# Rà soát kết nối API

Chuẩn đối chiếu: [API_SPECIFICATION.md](./API_SPECIFICATION.md) và [fe-api-contract.ts](./fe-api-contract.ts) được đồng bộ từ BE. Phạm vi là frontend trong repository này, không kiểm thử hoặc sửa source/database backend.

## Kết quả về phạm vi

Các nhóm nghiệp vụ chính đã có caller trong nhánh API. Đối chiếu hằng URL cùng caller riêng cho refresh, SSE/What-If, tải Excel và tệp nguồn cho thấy các đường dẫn trong API_URLS chuẩn đều có biểu diễn ở FE. [LIVE_API_COVERAGE.md](./LIVE_API_COVERAGE.md) ghi rõ nguồn gọi. Đây là kiểm tra ở mức mã, không phải tỷ lệ nghiệp vụ hoạt động đúng.

## Sai lệch cần sửa

| Mức | Vị trí | Sai lệch và ảnh hưởng |
|---|---|---|
| Cao | [catalog.ts](../src/pages/live/catalog.ts), [ActionForm.tsx](../src/pages/live/ActionForm.tsx) | Form sửa sinh viên còn administrativeClassId/academicWarningStatus/academicWarningReason; PUT hiện từ chối những key này kể cả null. Thay lớp hoặc cảnh báo qua form sẽ lỗi toàn request. Backend chưa có UC chuyển lớp; filter cảnh báo cũng đã bỏ khỏi StudentSearchRequest. |
| Cao | [rooms.ts](../src/services/academic/rooms.ts), [RoomsPage.tsx](../src/pages/academic-admin/RoomsPage.tsx) | Form còn bắt nhập/gửi roomCode kiểu 102-TA1, roomNumber tùy chọn và campus không bắt buộc. Contract mới yêu cầu campus/buildingCode/roomNumber, backend tự tính CS1-TA1-102 và không nhận roomCode. Validation cũ còn chặn mã mới khi mở form sửa. |
| Vừa | [catalog.ts](../src/pages/live/catalog.ts) | Form tạo học phần bắt nhập/gửi subjectCode; contract chỉ nhận tên, tín chỉ, tổng tiết và mô tả, BE tự cấp HP000001. |
| Vừa | [Admission.tsx](../src/pages/live/Admission.tsx) | Nút sửa/xóa xuất hiện cho mọi applicant chưa ENROLLED, trong khi API chỉ cho INVALID/CONFLICT, các trạng thái khác trả 409/4134. Form PATCH bỏ toàn bộ giá trị trống nên không gửi được null để xóa field tùy chọn. |
| Vừa | [AccountsPage.tsx](../src/pages/system-admin/AccountsPage.tsx) | Kết quả search được ép thành UserInfoResponse[]; response thực là UserAccountSummaryResponse chỉ có id/username/role/status. Cột họ tên sẽ rỗng cho dữ liệu đúng contract. GET detail đã được gọi trước lock/reset, nhưng thông tin chi tiết chưa có màn xem riêng. |
| Vừa | [apiContract.ts](../src/services/api/apiContract.ts), [backendContract.ts](../src/services/api/backendContract.ts), [LiveChat.tsx](../src/pages/live/LiveChat.tsx) | Bản kiểu chạy còn AiIntent/ChatRequest và chat JSON cũ, thiếu payload/SSE/What-If mới. LiveChat không thuộc route chat đang dùng; không coi endpoint POST /ai/chat là API còn hỗ trợ. Advisor hiện hành đã dùng SSE qua client riêng. |
| Vừa | [Admission.tsx](../src/pages/live/Admission.tsx), [AdmissionDelivery.tsx](../src/pages/live/AdmissionDelivery.tsx) | Màn chính vẫn poll danh sách notifications cũ và dùng số lần retry cố định; progress/details mới chỉ tải theo thao tác làm mới/trang. AdmissionDelivery luôn render trạng thái “Đang tải dữ liệu…” kể cả đã có dữ liệu thành công. Cần dùng isComplete/dispatchEnabled và trạng thái giao nhận từ contract mới. |
| Thấp | [catalog.ts](../src/pages/live/catalog.ts) | Bộ lọc lớp còn thiếu CLOSED/COMPLETED; không chặn sửa/hủy COMPLETED tại nút dù BE từ chối. Các trạng thái vẫn có thể xuất hiện trong danh sách không lọc. |
| Thấp | [vite.config.ts](../vite.config.ts), [App.tsx](../src/app/App.tsx) | Bundle JavaScript hiện tập trung trong một chunk lớn; build có cảnh báo vượt ngưỡng 500 kB. Cần cân nhắc lazy load theo khu vực khi xử lý hiệu năng. |

Các dòng trên là việc còn mở, chưa được coi đã sửa chỉ vì tài liệu đã thống nhất. Form không lỗi compile vẫn có thể sai runtime do dùng Row/unknown hoặc type assertion thay vì DTO request/response thật.

## Giới hạn kiểm chứng

Build/TypeScript và bộ test hiện có đã chạy thành công sau khi chuẩn hóa tài liệu và cập nhật trang chủ. Kiểm thử snapshot dựa trên dữ liệu Java lịch sử; phần đối chiếu bảng ENDPOINTS chỉ kiểm tra tài liệu khớp hằng khai báo, không tự chứng minh route có trên BE hoặc nút gửi đúng body. Cần nghiệm thu bằng [ma trận](./ACCEPTANCE-MATRIX.md).

Ở lần kiểm tra tiếp theo, backend localhost:8080 đã hoạt động: GET students không Bearer trả HTTP 401, success=false và code=4000 đúng envelope. Chưa có phiên tài khoản thật để xác nhận HTTP nghiệp vụ toàn luồng, dữ liệu thật, email, model, transaction hoặc phân quyền server. Các giới hạn backend còn được mô tả trong đặc tả; không tự bổ sung endpoint hoặc mở rộng quyền từ FE.

Kiểm tra helper phòng với dữ liệu CS1/TA1/102 xác nhận body vẫn có roomCode và validation từ chối mã CS1-TA1-102. Thử kiểm tra TypeScript bằng contract chuẩn trong bộ nhớ phát hiện các tham chiếu intent ở LiveChat và API_URLS.ai.chat trong backendContract không còn hợp lệ; phép kiểm tra không thay đổi mã nguồn. Trang chủ đã được kiểm tra desktop/mobile: không còn hai khu vực đã gỡ hoặc liên kết mồ côi, không tràn ngang/lỗi JavaScript, menu và hộp thoại hỗ trợ hoạt động.
