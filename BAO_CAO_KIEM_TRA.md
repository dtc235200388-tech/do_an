# Báo cáo kiểm tra chức năng — VietTravel (Đặt tour + Chatbot)

Ngày kiểm tra: 15/12/2026 · Phạm vi: toàn bộ `backend/TourBooking.Api` và `frontend/src`.

**Tình trạng build:** Backend `dotnet build` thành công (0 lỗi, 0 cảnh báo). Frontend `tsc` không có lỗi kiểu.
Các lỗi bên dưới là **lỗi logic, bảo mật và chức năng còn thiếu**, không phải lỗi biên dịch.

Mức độ: 🔴 Nghiêm trọng · 🟠 Cao · 🟡 Trung bình · ⚪ Thấp · ➕ Thiếu chức năng

---

## Tổng quan nhanh

| # | Chức năng | 🔴 | 🟠 | 🟡 | ⚪ | ➕ |
|---|-----------|----|----|----|----|----|
| 1 | Thanh toán VNPay | 1 | 2 | 2 | 1 | – |
| 2 | Đặt tour & Hủy tour | – | 2 | 4 | – | 1 |
| 3 | Đánh giá tour | – | 1 | – | 1 | 1 |
| 4 | Quản lý Tour / Lịch khởi hành / Điểm đến | – | 1 | 3 | – | 1 |
| 5 | Khuyến mãi | – | – | 3 | – | 1 |
| 6 | Tài khoản & Phân quyền | – | 1 | 1 | 2 | 1 |
| 7 | Chatbot tư vấn | – | 1 | 1 | 1 | – |
| 8 | Báo cáo thống kê | – | – | 2 | 1 | 1 |
| 9 | Giao diện chung (Frontend) | – | 1 | 2 | 1 | – |
| 10 | Email & Dữ liệu mẫu | – | – | – | 2 | – |

**Nên sửa trước:** 1.1 (ai cũng thanh toán "miễn phí" được), 1.2, 2.1, 2.2, 3.1, 6.1, 7.1, 9.1.

---

## ✅ Kết quả sửa lỗi (15/12/2026)

**Đã sửa toàn bộ các mục trong báo cáo, trừ mục 6.3** (mật khẩu MySQL / khóa bí mật trong `appsettings.json`): bạn sẽ tự xử lý trước khi đẩy lên git.

**Phát hiện thêm 3 lỗi trong lúc sửa (đã sửa):**

| Lỗi mới | Hậu quả | Cách sửa |
|---------|---------|----------|
| `EnableRetryOnFailure` (MySQL) xung đột với `BeginTransactionAsync` | **Trên MySQL, mọi lần đặt tour đều lỗi 500.** Đã kiểm chứng bằng cách chạy lại code gốc. | Bỏ retry strategy (có ghi chú trong `Program.cs`) |
| Câu lệnh UPDATE giữ chỗ: MySQL tính `SET` từ trái qua phải | Lịch bị đánh dấu `FULL` sai (VD: đặt 3/6 chỗ đã báo hết chỗ) | Đặt biểu thức `status` trước `available_seats` |
| IPN trả về `rspCode`/`message` (camelCase) | VNPay yêu cầu đúng `RspCode`/`Message`, nên sẽ coi IPN là thất bại và gửi lại liên tục | Trả JSON giữ nguyên tên trường |

**Cấu hình mới (đều có giá trị mặc định, không bắt buộc khai báo):** `Booking:FreeCancelDays` (7), `Booking:LateCancelRefundPercent` (50). Khi chưa cấu hình SMTP, email (kể cả link đặt lại mật khẩu) được ghi ra thư mục `backend/TourBooking.Api/logs/emails`.

**Kiểm thử (chạy trên database MySQL tạm riêng, đã xóa sau khi test):**
- `test-e2e-flow.mjs`: PASS. Đã thêm các ca: gọi giả lập thanh toán khi chưa đăng nhập (401), khách khác gọi (403), callback lặp lại không làm mất trạng thái PAID.
- `test-concurrency.mjs`: PASS. Đã thêm: hủy cùng một đơn 2 lần đồng thời chỉ thành công 1 lần; đặt 2/4 chỗ thì lịch vẫn OPEN.
- `test-chatbot-30.mjs`: 39/39 PASS (thêm 4 ca hồi quy trích xuất tháng / số ngày / số khách).
- Thêm 25 kiểm tra riêng cho từng mục đã sửa: tất cả đạt.
- Frontend `npm run build` thành công. Đã thử trên trình duyệt: đăng nhập → đặt tour → thanh toán sandbox, menu điện thoại, chatbot, và các trang quản trị. Không có lỗi console.

---

## 1. Thanh toán VNPay

### Lỗi
- 🔴 **1.1 Endpoint giả lập cho phép ai cũng đánh dấu đơn là "đã thanh toán".**
  `POST /api/payments/vnpay/sandbox-complete` ([TransactionControllers.cs:141](backend/TourBooking.Api/Controllers/TransactionControllers.cs:141)) **không yêu cầu đăng nhập**, nhận mọi tham số từ client rồi **server tự ký HMAC bằng secret thật** và xử lý như callback hợp lệ. Chỉ cần biết `vnp_TxnRef` + `vnp_Amount` và gửi `vnp_ResponseCode=00` là đơn được xác nhận. Endpoint vẫn bật cả khi đã cấu hình `TmnCode` thật.
- 🟠 **1.2 Thanh toán về sau khi đơn đã bị tự hủy.** Worker hủy đơn PENDING sau 15 phút và nhả chỗ. Nếu VNPay trả kết quả `00` sau đó, [PaymentService.cs:140](backend/TourBooking.Api/Services/PaymentService.cs:140) đặt Payment = PAID nhưng Booking vẫn CANCELLED và `RefundStatus` vẫn NONE → khách mất tiền, admin không thấy cần hoàn.
- 🟠 **1.3 Callback không idempotent.** Gọi lại callback với mã lỗi (VD: F5 trang kết quả, IPN gửi lại) sẽ đổi Payment từ **PAID → FAILED** ([PaymentService.cs:167](backend/TourBooking.Api/Services/PaymentService.cs:167)).
- 🟡 **1.4 IPN trả sai mã cho VNPay.** [TransactionControllers.cs:130](backend/TourBooking.Api/Controllers/TransactionControllers.cs:130) trả `97` cho mọi trường hợp không thành công (kể cả khách hủy, không tìm thấy đơn, sai số tiền). Chuẩn VNPay: `00` đã ghi nhận, `01` không tìm thấy đơn, `02` đơn đã xác nhận, `04` sai số tiền, `97` sai chữ ký, `99` lỗi khác.
- 🟡 **1.5 Tạo link thanh toán cho đơn đã hết hạn giữ chỗ / đơn COMPLETED.** [PaymentService.cs:34](backend/TourBooking.Api/Services/PaymentService.cs:34) chỉ chặn CANCELLED. Thiếu tham số `vnp_ExpireDate` (bắt buộc ở VNPay 2.1.0).
- ⚪ **1.6 Open redirect:** `frontendBaseUrl` lấy từ query của client được dùng làm `vnp_ReturnUrl` ([PaymentService.cs:57](backend/TourBooking.Api/Services/PaymentService.cs:57)).

### Prompt sửa
```text
Sửa chức năng thanh toán VNPay trong backend/TourBooking.Api (PaymentService.cs và PaymentsController trong Controllers/TransactionControllers.cs):

1. Endpoint POST /api/payments/vnpay/sandbox-complete:
   - Chỉ hoạt động khi VnPay:TmnCode == "DEMO_TMN_CODE" (chế độ giả lập); ngược lại trả 404.
   - Bắt buộc [Authorize]; chỉ chủ đơn (hoặc ADMIN) mới được hoàn tất giao dịch.
   - KHÔNG tin tham số client gửi lên: chỉ nhận vnp_TxnRef, vnp_ResponseCode, vnp_BankCode; server tự tra Payment theo TxnRef để lấy vnp_Amount, rồi mới ký và xử lý.
2. ProcessVnPayCallbackAsync phải idempotent:
   - Nếu Payment đã PAID thì không đổi trạng thái nữa, trả kết quả "đã xác nhận trước đó" (IPN trả RspCode 02).
   - Chỉ chuyển PENDING -> PAID/FAILED.
3. Nếu thanh toán thành công nhưng Booking đã CANCELLED (do hết hạn 15 phút): giữ Payment = PAID, đặt Booking.RefundStatus = "PENDING_REFUND", ghi CancelReason bổ sung "Thanh toán về sau khi đơn đã hết hạn", trả message rõ ràng cho khách. (Tùy chọn: nếu lịch khởi hành còn đủ chỗ thì giữ chỗ lại và xác nhận đơn — dùng UPDATE có điều kiện như CreateBookingAsync.)
4. Endpoint IPN trả đúng mã VNPay: 00 (ghi nhận xong, kể cả giao dịch thất bại), 01 (không tìm thấy đơn), 02 (đơn đã xác nhận), 04 (sai số tiền), 97 (sai chữ ký), 99 (lỗi khác). Thêm trường ResultCode vào PaymentCallbackResultDto để controller map.
5. CreateVnPayUrlAsync: chặn đơn không ở trạng thái PENDING hoặc đã quá ExpiresAt; thêm vnp_ExpireDate = ExpiresAt (giờ VN, định dạng yyyyMMddHHmmss).
6. Chỉ chấp nhận frontendBaseUrl nằm trong danh sách Cors:AllowedOrigins, nếu không thì dùng Frontend:BaseUrl.
Giữ nguyên định dạng response hiện tại để frontend (PaymentPages.tsx) không bị hỏng. Sau khi sửa, chạy lại scripts/test-e2e-flow.mjs.
```

---

## 2. Đặt tour & Hủy tour

### Lỗi
- 🟠 **2.1 Hủy đơn mở lại lịch khởi hành đã đóng.** Câu lệnh nhả chỗ luôn đặt `status = 'OPEN'` ([BookingService.cs:252](backend/TourBooking.Api/Services/BookingService.cs:252)) → lịch admin đã CLOSED/CANCELLED bị mở bán lại.
- 🟠 **2.2 Race condition khi hủy.** Đơn được đọc không khóa ([BookingService.cs:236](backend/TourBooking.Api/Services/BookingService.cs:236)). Hai yêu cầu hủy cùng lúc (khách bấm 2 lần, hoặc worker + khách) đều nhả chỗ → **cộng chỗ 2 lần**. Worker hủy đơn đúng lúc callback thanh toán về cũng gây sai lệch.
- 🟡 **2.3 Không có quy tắc hủy:** khách hủy được đơn CONFIRMED kể cả **sau ngày khởi hành**; không tính phí/số tiền hoàn theo số ngày trước khởi hành ([BookingService.cs:245](backend/TourBooking.Api/Services/BookingService.cs:245)).
- 🟡 **2.4 Không trả lượt mã khuyến mãi** khi đơn bị hủy (đặc biệt đơn hết hạn tự động) → mã bị "đốt" bởi các đơn bỏ dở.
- 🟡 **2.5 Trùng mã đơn:** `BK{giây}{100–999}` ([BookingService.cs:191](backend/TourBooking.Api/Services/BookingService.cs:191)) dễ trùng khi nhiều người đặt cùng giây → lỗi unique index → HTTP 500.
- 🟡 **2.6 Thao tác admin thiếu kiểm tra trạng thái** ([BookingService.cs:280-358](backend/TourBooking.Api/Services/BookingService.cs:280)): xác nhận được đơn COMPLETED (lùi trạng thái), đánh dấu PAID cho đơn đã HỦY, đổi PAID → FAILED; email gửi trước khi `SaveChanges`.
- ➕ **2.7 Không bao giờ có trạng thái COMPLETED.** Không chỗ nào chuyển đơn sang COMPLETED sau ngày về (worker chỉ hủy & nhắc lịch).

### Prompt sửa
```text
Sửa BookingService.cs và BackgroundServices/BookingMaintenanceWorker.cs (backend/TourBooking.Api):

1. CancelBookingAsync:
   - Chuyển trạng thái bằng UPDATE có điều kiện để chống race:
     UPDATE bookings SET booking_status='CANCELLED', ... WHERE id={id} AND booking_status IN ('PENDING','CONFIRMED')
     Nếu affected == 0 thì báo lỗi 409 "Đơn đã được xử lý trước đó" và KHÔNG nhả chỗ.
   - Nhả chỗ nhưng chỉ đổi status FULL -> OPEN; giữ nguyên CLOSED/CANCELLED:
     status = CASE WHEN status='FULL' THEN 'OPEN' ELSE status END
   - Nếu đơn có PromotionId thì giảm used_count (không âm).
   - Khách (không phải admin) không được hủy khi ngày khởi hành <= hôm nay; thêm tham số cấu hình (appsettings "Booking:FreeCancelDays") và lưu số tiền hoàn dự kiến (thêm cột refund_amount vào Booking + schema.sql): hủy trước >= N ngày hoàn 100%, ít hơn thì theo tỷ lệ cấu hình.
2. Mã đơn: dùng $"BK{DateTime.UtcNow:yyMMdd}{6 ký tự ngẫu nhiên từ RandomNumberGenerator}" và thử lại tối đa 3 lần nếu trùng.
3. ConfirmBookingAsync chỉ cho phép PENDING -> CONFIRMED. UpdatePaymentStatusByAdminAsync: không cho đánh dấu PAID khi đơn CANCELLED, không cho PAID -> FAILED/PENDING; gửi email SAU khi SaveChangesAsync thành công.
4. Worker: thêm bước chuyển CONFIRMED -> COMPLETED khi Departure.ReturnDate < hôm nay.
Cập nhật scripts/test-concurrency.mjs thêm ca: 2 yêu cầu hủy cùng một đơn đồng thời -> available_seats chỉ tăng đúng 1 lần.
```

---

## 3. Đánh giá tour

### Lỗi
- 🟠 **3.1 Ai đăng nhập cũng đánh giá được, không giới hạn số lần, không cần đã đi tour.** `BookingId` gửi lên không được kiểm tra là của chính người dùng ([TourService.cs:496](backend/TourBooking.Api/Services/TourService.cs:496)) → dễ spam làm sai điểm trung bình.
- ⚪ **3.2** Lỗi khi gửi đánh giá hiển thị màu xanh như thành công ([TourDetailPage.tsx:195](frontend/src/pages/customer/TourDetailPage.tsx:195)); form hiện cho mọi user.
- ➕ **3.3** Admin không có chức năng ẩn/xóa đánh giá; khách không có nút "Đánh giá" từ trang Lịch sử đặt tour.

### Prompt sửa
```text
Hoàn thiện chức năng đánh giá tour:
Backend (TourService.CreateReviewAsync, Models/Entities.cs, Data/AppDbContext.cs, database/schema.sql):
- Chỉ cho đánh giá khi user có Booking thuộc tour đó với trạng thái COMPLETED (hoặc CONFIRMED và ReturnDate < hôm nay). Bắt buộc BookingId và kiểm tra booking.UserId == userId.
- Mỗi booking chỉ đánh giá 1 lần: unique index (booking_id) trên bảng reviews; trả 409 nếu đã đánh giá.
- Thêm endpoint ADMIN: DELETE /api/tours/{tourId}/reviews/{reviewId}, xóa xong tính lại AverageRating/ReviewCount.
- Thêm GET /api/bookings/my trả thêm cờ CanReview (bool) trong BookingDto.
Frontend:
- MyBookingsPage.tsx: với đơn CanReview hiển thị nút "Đánh giá" mở form chọn sao + bình luận, gửi kèm bookingId.
- TourDetailPage.tsx: bỏ form đánh giá tự do (hoặc chỉ hiện khi user có booking đủ điều kiện); thông báo lỗi màu đỏ, thành công màu xanh.
- Trang admin: thêm nút xóa đánh giá (có thể đặt trong trang quản lý tour).
```

---

## 4. Quản lý Tour / Lịch khởi hành / Điểm đến (Admin)

### Lỗi
- 🟠 **4.1 Sửa số chỗ tối đa làm sai số chỗ còn lại.** [TourService.cs:466](backend/TourBooking.Api/Services/TourService.cs:466): đổi `MaxSeats` mà không tính lại `AvailableSeats` theo số chỗ đã đặt → tăng max thì mất chỗ bán, giảm max thì **overbooking**. `Status` nhận chuỗi bất kỳ.
- 🟡 **4.2 Sửa tour không kiểm tra trùng mã tour / điểm đến tồn tại** ([TourService.cs:297](backend/TourBooking.Api/Services/TourService.cs:297)) → lỗi DB → HTTP 500.
- 🟡 **4.3 Khách vẫn xem được tour INACTIVE và các lịch khởi hành đã qua** ([TourService.cs:194](backend/TourBooking.Api/Services/TourService.cs:194), [TourDetailPage.tsx:241](frontend/src/pages/customer/TourDetailPage.tsx:241)).
- 🟡 **4.4 Cho phép upload ảnh `.svg`** ([TourService.cs:13](backend/TourBooking.Api/Services/TourService.cs:13)) → SVG có thể chứa JavaScript (stored XSS); chỉ kiểm tra đuôi file, không kiểm tra nội dung.
- ➕ **4.5 Giao diện admin thiếu nhiều thao tác** (API đã có nhưng không có UI) — [AdminToursPage.tsx](frontend/src/pages/admin/AdminToursPage.tsx):
  - Không **sửa tour**; form tạo thiếu Điểm nổi bật / Dịch vụ bao gồm / Không bao gồm / Chính sách / Lịch trình từng ngày. Lịch trình bị **tự sinh 2 dòng giả** ([AdminToursPage.tsx:64](frontend/src/pages/admin/AdminToursPage.tsx:64)).
  - Không **sửa / đóng** lịch khởi hành.
  - Không có trang **quản lý Điểm đến** (CRUD API đã có).
  - Không quản lý **gallery ảnh** (xóa ảnh, chọn ảnh chính); mỗi lần upload đều thành ảnh chính.
  - Bảng tour không hiển thị trạng thái ACTIVE/INACTIVE, nổi bật.

### Prompt sửa
```text
Hoàn thiện quản lý Tour/Lịch khởi hành/Điểm đến.
Backend (TourService.cs, CatalogControllers.cs):
1. UpdateDepartureAsync: bookedSeats = MaxSeats_cũ - AvailableSeats_cũ; không cho MaxSeats mới < bookedSeats (lỗi 400); AvailableSeats mới = MaxSeats mới - bookedSeats (bỏ qua req.AvailableSeats nếu có booking). Status chỉ nhận OPEN/CLOSED/CANCELLED (FULL do hệ thống tự tính). Áp dụng validate tương tự cho CreateDepartureAsync.
2. UpdateTourAsync: kiểm tra Code trùng với tour khác (409) và DestinationId tồn tại (400); Status chỉ nhận ACTIVE/INACTIVE.
3. GetTourDetailAsync: thêm tham số includeInactive (chỉ ADMIN); với khách trả 404 cho tour INACTIVE và chỉ trả lịch khởi hành có DepartureDate >= hôm nay.
4. Bỏ .svg khỏi AllowedImageExtensions; kiểm tra magic bytes (JPEG FF D8 FF, PNG 89 50 4E 47, WEBP "RIFF....WEBP"); kiểm tra PDF bắt đầu bằng "%PDF".
5. Thêm API: DELETE /api/tours/{id}/images/{imageId} (xóa file trên đĩa), PUT /api/tours/{id}/images/{imageId}/primary.
Frontend (frontend/src/pages/admin):
6. AdminToursPage.tsx: thêm modal Thêm/Sửa tour đầy đủ trường (summary, highlights, includedServices, excludedServices, policy, isFeatured, status, danh sách lịch trình từng ngày thêm/xóa dòng). Bỏ lịch trình giả. Hiển thị cột Trạng thái.
7. Trong khu vực lịch khởi hành: thêm nút Sửa (ngày, giá, số chỗ, trạng thái) và Đóng bán.
8. Quản lý ảnh: hiển thị danh sách ảnh của tour, nút xóa, nút đặt làm ảnh chính; ô upload có checkbox "Đặt làm ảnh chính"; reset input file sau khi upload.
9. Thêm trang AdminDestinationsPage.tsx (route /admin/destinations, thêm vào menu AdminLayout) với CRUD điểm đến.
```

---

## 5. Khuyến mãi

### Lỗi
- 🟡 **5.1 Không validate dữ liệu:** giảm % > 100, giá trị âm, ngày kết thúc < ngày bắt đầu, `UsageLimit` ≤ 0, `DiscountType` khác PERCENT/FIXED ([ApiDtos.cs:186](backend/TourBooking.Api/DTOs/ApiDtos.cs:186)). Sửa mã trùng → HTTP 500.
- 🟡 **5.2 Mã hết hạn sớm 1 ngày.** Ô ngày gửi `2027-01-31` → `00:00` ngày 31 → mã hết hiệu lực ngay đầu ngày cuối ([AdminPromotionsUsersPage.tsx:18](frontend/src/pages/admin/AdminPromotionsUsersPage.tsx:18), [BookingService.cs:97](backend/TourBooking.Api/Services/BookingService.cs:97)). Thêm lệch múi giờ UTC/VN.
- 🟡 **5.3 Xóa mã đã được dùng trong đơn** → lỗi khóa ngoại → HTTP 500; frontend không bắt lỗi ([AdminPromotionsUsersPage.tsx:44](frontend/src/pages/admin/AdminPromotionsUsersPage.tsx:44)).
- ➕ **5.4** Không có sửa mã, bật/tắt mã; form không có ô Giảm tối đa, Số lượt, Mô tả (đang gửi ngầm 500.000đ / 100 lượt).

### Prompt sửa
```text
Sửa chức năng Khuyến mãi:
Backend (BookingService.cs phần PROMOTIONS, DTOs/ApiDtos.cs):
1. Tạo hàm ValidatePromotionRequest dùng cho Create và Update: DiscountType ∈ {PERCENT, FIXED}; DiscountValue > 0; PERCENT thì <= 100; MaxDiscountAmount null hoặc > 0; MinOrderAmount >= 0; UsageLimit >= 1; EndDate >= StartDate. Lỗi trả 400 với thông báo tiếng Việt.
2. UpdatePromotionAsync: kiểm tra Code trùng với mã khác (409); không cho UsageLimit < UsedCount.
3. Ngày hiệu lực: lưu StartDate = đầu ngày, EndDate = cuối ngày (23:59:59) theo giờ Việt Nam (UTC+7) rồi quy đổi UTC; so sánh với DateTime.UtcNow.
4. DeletePromotionAsync: nếu đã có Booking dùng mã thì không xóa mà đặt IsActive = false và báo "Mã đã được sử dụng, hệ thống chuyển sang trạng thái ngừng áp dụng".
Frontend (AdminPromotionsUsersPage.tsx - AdminPromotionsPage):
5. Bổ sung ô nhập: Mô tả, Giảm tối đa (chỉ hiện khi PERCENT), Số lượt sử dụng, Kích hoạt.
6. Thêm nút Sửa (đổ dữ liệu vào form, gọi PUT) và công tắc Bật/Tắt; cột trạng thái (Đang chạy/Hết hạn/Hết lượt/Tạm tắt).
7. deletePromo bọc try/catch và hiển thị notice lỗi.
```

---

## 6. Tài khoản & Phân quyền

### Lỗi
- 🟠 **6.1 Khóa tài khoản / hạ quyền không có hiệu lực ngay.** JWT hạn 24h, không kiểm tra `IsActive`/`Role` mỗi request ([Program.cs:45](backend/TourBooking.Api/Program.cs:45)) → tài khoản bị khóa (hoặc admin bị hạ quyền) vẫn thao tác được đến khi token hết hạn.
- 🟡 **6.2 Admin có thể tự khóa / tự hạ quyền mình, hoặc hạ quyền admin cuối cùng** ([AuthService.cs:92](backend/TourBooking.Api/Services/AuthService.cs:92)) → mất quyền quản trị hệ thống.
- ⚪ **6.3 Bí mật nằm trong git:** `Jwt:Key`, `VnPay:HashSecret` trong [appsettings.json](backend/TourBooking.Api/appsettings.json); hiện có thay đổi **chưa commit** mật khẩu MySQL `123456` trong file này — đừng commit lên GitHub.
- ⚪ **6.4** Không giới hạn số lần đăng nhập sai (brute-force); SĐT không kiểm tra định dạng.
- ➕ **6.5** Thiếu: trang Hồ sơ cá nhân (sửa tên/SĐT/địa chỉ), Đổi mật khẩu, Quên mật khẩu.

### Prompt sửa
```text
Sửa chức năng Tài khoản & Phân quyền:
Backend:
1. Program.cs: trong AddJwtBearer thêm options.Events.OnTokenValidated: lấy userId từ claim, tra DB (AppDbContext) — nếu user không tồn tại hoặc IsActive=false hoặc Role trong DB khác claim Role thì context.Fail("..."). (Có thể cache 1 phút bằng IMemoryCache để giảm truy vấn.)
2. AuthService.UpdateUserRoleAsync: nhận thêm actorUserId; không cho admin tự khóa/tự hạ quyền mình; không cho hạ quyền/khóa nếu đó là ADMIN đang hoạt động cuối cùng.
3. Thêm API: PUT /api/auth/me (sửa FullName, Phone, Address), PUT /api/auth/me/password (mật khẩu cũ + mới, tối thiểu 8 ký tự có chữ và số), POST /api/auth/forgot-password và /api/auth/reset-password (token ngẫu nhiên lưu hash + hạn 30 phút, gửi qua NotificationService).
4. Thêm rate limiting (Microsoft.AspNetCore.RateLimiting) cho /api/auth/login và /api/auth/forgot-password: 5 lần/phút/IP.
5. Validate Phone bằng regex số điện thoại Việt Nam ^(0|\+84)\d{9}$.
6. Chuyển Jwt:Key, VnPay:HashSecret, mật khẩu DB sang User Secrets (dev) / biến môi trường (IIS); appsettings.json chỉ để giá trị rỗng/placeholder; cập nhật README và deploy/DEPLOYMENT_GUIDE.md.
Frontend:
7. Thêm trang /profile (thông tin + đổi mật khẩu), trang /forgot-password và /reset-password; link "Quên mật khẩu?" ở LoginPage; link Hồ sơ trên Navbar.
8. AdminUsersPage: ẩn nút Khóa/Đổi quyền ở dòng của chính admin đang đăng nhập.
```

---

## 7. Chatbot tư vấn

### Lỗi
- 🟠 **7.1 Nhận nhầm "tháng" (đã kiểm chứng).** Regex `(?:thang|t)\s*(\d)` ([ChatbotService.cs:517](backend/TourBooking.Api/Services/ChatbotService.cs:517)) bắt chữ "t" cuối từ bất kỳ:
  - "Tour Đà Lạt 3 ngày 2 đêm" → tháng **3** (đây chính là nút gợi ý của chatbot!)
  - "Sapa hết 2 chỗ" → tháng **2**; "Đà Nẵng đặt 4 người" → tháng **4**.
  Kết quả lọc sai, thường ra 0 tour rồi rơi vào chế độ "nới lỏng".
- 🟡 **7.2 `SessionId` không giới hạn độ dài** (cột 64 ký tự) → gửi chuỗi dài gây lỗi DB → HTTP 500; session không gắn với user (biết id là đọc/ghi ngữ cảnh người khác).
- ⚪ **7.3** Thời lượng chỉ nhận 1 chữ số ("10 ngày" không nhận); "còn 5 chỗ" bị hiểu là 5 khách; lịch sử chat mất khi tải lại trang (không có API lấy lịch sử); khung chat rộng cố định 370px tràn màn hình điện thoại nhỏ.

### Prompt sửa
```text
Sửa ChatbotService.cs (backend/TourBooking.Api/Services) và ChatbotWidget.tsx:
1. ExtractMonth: chỉ nhận "thang N", "thg N", hoặc "tN"/"t N" khi "t" là một từ độc lập: Regex @"(?:^|\s)(?:thang|thg|t)\s*(1[0-2]|0?[1-9])\b". Thêm unit test (hoặc thêm vào scripts/test-chatbot-30.mjs) các câu: "Tour Đà Lạt 3 ngày 2 đêm" -> month null, "Sapa hết 2 chỗ" -> month null, "Phú Quốc tháng 1" -> 1, "đi t12" -> 12.
2. ExtractDurationDays: nhận 1–2 chữ số ("10 ngày", "4n3đ").
3. ExtractGuests: không coi "con N cho"/"het N cho" là số khách (chỉ nhận "N người/khách/thành viên", "cho N người").
4. ProcessMessageAsync: SessionId chỉ chấp nhận chuỗi hex 32 ký tự, sai định dạng thì tạo session mới; nếu session có UserId khác user hiện tại thì tạo session mới; nếu session chưa có UserId mà user đã đăng nhập thì gán.
5. Thêm GET /api/chatbot/history/{sessionId} trả 50 tin nhắn gần nhất (kiểm tra quyền như mục 4); ChatbotWidget tải lịch sử khi mở lần đầu.
6. ChatbotWidget: width = min(410px, 100vw - 24px); render **đậm** thành <strong> thay vì xóa dấu **.
Chạy lại node scripts/test-chatbot-30.mjs và đảm bảo tất cả câu đều pass.
```

---

## 8. Báo cáo thống kê

### Lỗi
- 🟡 **8.1 File CSV vỡ cột trên máy chủ tiếng Việt.** Số tiền ghi bằng `decimal.ToString()` theo culture máy chủ ([ReportService.cs:114](backend/TourBooking.Api/Services/ReportService.cs:114)) → `1500000,00` có dấu phẩy làm lệch cột. Chưa chặn CSV formula injection (ô bắt đầu `=`, `+`, `-`, `@`).
- 🟡 **8.2 Doanh thu tính theo trạng thái đơn, không theo tiền thực thu** ([ReportService.cs:29](backend/TourBooking.Api/Services/ReportService.cs:29)): đơn admin "Xác nhận" chưa thu tiền vẫn tính doanh thu; đơn đã thu rồi hủy chờ hoàn không phản ánh.
- ⚪ **8.3** Lọc `toDate` lấy dư sang 00:00 ngày hôm sau (`<=` thay vì `<`); biểu đồ 6 tháng bị ảnh hưởng bởi bộ lọc ngày; dùng tháng UTC thay vì giờ VN.
- ➕ **8.4** Dashboard không có bộ lọc từ ngày/đến ngày (API đã hỗ trợ); lỗi tải → kẹt mãi "Đang tải..." ([AdminDashboardPage.tsx:11](frontend/src/pages/admin/AdminDashboardPage.tsx:11)); xuất CSV không bắt lỗi.

### Prompt sửa
```text
Sửa ReportService.cs và AdminDashboardPage.tsx:
1. CSV: format số bằng CultureInfo.InvariantCulture (ToString("0", CultureInfo.InvariantCulture)); CsvEscape thêm tiền tố ' nếu giá trị bắt đầu bằng = + - @ hoặc tab.
2. Doanh thu = tổng Payment.Amount có PaymentStatus = PAID (theo PaidAt) trừ các đơn RefundStatus = REFUNDED; thêm chỉ số "Đã xác nhận nhưng chưa thu tiền" và "Tiền chờ hoàn".
3. Lọc ngày: CreatedAt >= fromDate.Date và CreatedAt < toDate.Date.AddDays(1); quy đổi theo giờ Việt Nam (UTC+7). Biểu đồ 6 tháng luôn tính 6 tháng gần nhất độc lập với bộ lọc (truy vấn riêng).
4. Frontend: thêm 2 ô date (Từ ngày / Đến ngày) + nút Lọc, truyền fromDate/toDate cho cả dashboard và export-csv; xử lý lỗi (hiển thị thông báo + nút Thử lại thay vì kẹt "Đang tải"); bọc try/catch cho xuất CSV.
```

---

## 9. Giao diện chung (Frontend)

### Lỗi
- 🟠 **9.1 Trên điện thoại không có menu.** Thanh điều hướng `hidden md:flex` và không có nút hamburger ([Navbar.tsx:28](frontend/src/components/Navbar.tsx:28)) → trên mobile không vào được "Khám phá Tour", "Lịch sử đặt tour", "Quản trị".
- 🟡 **9.2 Không xử lý chưa đăng nhập / token hết hạn.** `/my-bookings` và `/checkout` không có route guard; chưa đăng nhập thì Lịch sử đặt tour hiện "Bạn chưa có đơn đặt tour nào" ([MyBookingsPage.tsx:32](frontend/src/pages/customer/MyBookingsPage.tsx:32)). Không có interceptor xử lý 401.
- 🟡 **9.3 Đặt trùng đơn khi lỗi tạo link thanh toán.** Đơn đã tạo nhưng bước tạo link VNPay lỗi → khách bấm lại tạo **đơn thứ 2** giữ thêm chỗ ([CheckoutPage.tsx:67](frontend/src/pages/customer/CheckoutPage.tsx:67)).
- ⚪ **9.4** Không có trang 404; ô tìm kiếm gọi API mỗi lần gõ phím (không debounce, có thể hiển thị kết quả cũ); bộ lọc không đồng bộ lên URL; không phân trang; trang Thanh toán/Lịch sử không có đồng hồ đếm ngược 15 phút giữ chỗ.

### Prompt sửa
```text
Sửa frontend (frontend/src):
1. Navbar.tsx: thêm nút hamburger (lucide Menu/X) hiển thị dưới md, mở menu dọc gồm Trang chủ, Khám phá Tour, Lịch sử đặt tour (khi đăng nhập), Quản trị (ADMIN), Đăng nhập/Đăng ký/Đăng xuất; tự đóng khi đổi route.
2. Tạo components/RequireAuth.tsx: khi AuthContext.loading thì hiện loading; chưa đăng nhập thì Navigate tới /login?redirect=<đường dẫn hiện tại kèm query>. Bọc route /checkout và /my-bookings trong App.tsx.
3. api/client.ts: thêm response interceptor — gặp 401 thì xóa vt_token, phát sự kiện window 'vt:logout'; AuthContext lắng nghe để setUser(null) và chuyển về /login. Với 401/403 trả về body rỗng, getErrorMessage hiển thị "Phiên đăng nhập đã hết hạn" / "Bạn không có quyền".
4. LoginPage: chỉ chấp nhận redirect bắt đầu bằng "/" và không bắt đầu bằng "//".
5. CheckoutPage.tsx: lưu bookingId sau khi tạo đơn thành công; nếu bước tạo link thanh toán lỗi thì không tạo đơn mới khi bấm lại mà gọi lại /payments/vnpay/create/{bookingId}, hoặc điều hướng sang /my-bookings với thông báo "Đơn đã được giữ chỗ, vui lòng thanh toán trong 15 phút".
6. MyBookingsPage.tsx: bắt lỗi khi tải danh sách; với đơn PENDING hiển thị đồng hồ đếm ngược tới expiresAt, hết giờ thì ẩn nút Thanh toán.
7. App.tsx: thêm route "*" -> trang NotFound.
8. ToursPage.tsx: debounce ô từ khóa 400ms, hủy request cũ bằng AbortController, đồng bộ bộ lọc lên URL (setSearchParams) và đọc lại khi URL thay đổi.
Chạy npm run build để kiểm tra.
```

---

## 10. Email & Dữ liệu mẫu

- ⚪ **10.1 Chèn HTML vào email.** Tên khách, lý do hủy đưa thẳng vào HTML ([NotificationService.cs:28](backend/TourBooking.Api/Services/NotificationService.cs:28), [NotificationService.cs:55](backend/TourBooking.Api/Services/NotificationService.cs:55)). Gửi email đồng bộ trong request làm chậm API khi SMTP chậm.
- ⚪ **10.2 Ảnh/PDF mẫu không được tạo lại.** Thư mục `uploads/` bị `.gitignore`; Seeder thoát sớm khi DB đã có user ([DbSeeder.cs:35](backend/TourBooking.Api/Data/DbSeeder.cs:35)) dù log ghi "Ensuring test files exist..." → clone mới + DB MySQL cũ thì toàn bộ ảnh tour và PDF bị 404.

### Prompt sửa
```text
1. NotificationService.cs: mã hóa mọi giá trị người dùng nhập (ContactName, CancelReason, tên tour) bằng System.Net.WebUtility.HtmlEncode trước khi chèn vào HTML. Đưa việc gửi email vào hàng đợi nền (Channel<EmailMessage> + BackgroundService) để API không phải chờ SMTP.
2. DbSeeder.cs: tách phần sinh file ảnh SVG/PDF mẫu thành hàm EnsureSampleFilesAsync() chạy MỖI lần khởi động (chỉ tạo file nào còn thiếu), kể cả khi DB đã có dữ liệu.
```

---

## Ghi chú
- Lỗi 1.1 nên sửa trước khi demo/bảo vệ: chỉ cần mở DevTools là có thể xác nhận thanh toán mà không qua cổng.
- Các prompt được viết để dùng độc lập; nên làm lần lượt **1 → 2 → 9 → 6**, rồi đến các phần còn lại. Sau mỗi phần chạy `dotnet build`, `npm run build` và các script trong `scripts/`.
