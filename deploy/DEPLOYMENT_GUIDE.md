# Hướng Dẫn Triển Khai Hệ Thống (IIS + MySQL + Vercel) — Chuẩn PI 4.1

## 1. Chuẩn bị Cơ sở dữ liệu MySQL 8.0 (PI 3.1)
1. Cài đặt **MySQL Server 8.0** (hoặc XAMPP/Laragon/MySQL trên VPS/Azure).
2. Chạy script tạo cấu trúc bảng:
   ```bash
   mysql -u root -p < database/schema.sql
   ```
3. Mở file `backend/TourBooking.Api/appsettings.json` và cập nhật:
   ```json
   "Database": {
     "Provider": "MySQL",
     "MySqlVersion": "8.0.36"
   },
   "ConnectionStrings": {
     "DefaultConnection": "Server=localhost;Port=3306;Database=tour_booking_db;User=tour_app;Password=MatKhauManh@2026;"
   }
   ```
   > **Mẹo giới hạn quyền DB (PI 4.1):** Tạo user MySQL riêng chỉ có quyền `SELECT, INSERT, UPDATE, DELETE` trên `tour_booking_db` thay vì dùng `root`:
   > ```sql
   > CREATE USER 'tour_app'@'localhost' IDENTIFIED BY 'MatKhauManh@2026';
   > GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX ON tour_booking_db.* TO 'tour_app'@'localhost';
   > FLUSH PRIVILEGES;
   > ```

---

## 2. Triển khai Backend ASP.NET Core trên IIS (PI 4.1)

### Bước 1: Cài đặt .NET 9 Hosting Bundle
- Tải và cài **ASP.NET Core 9.0 Runtime – Windows Hosting Bundle** trên máy chủ Windows có IIS.
- Khởi động lại IIS bằng PowerShell (Run as Administrator):
  ```powershell
  iisreset
  ```

### Bước 2: Publish mã nguồn Backend
```powershell
dotnet publish backend/TourBooking.Api/TourBooking.Api.csproj -c Release -o C:\inetpub\wwwroot\TourBookingApi
```
File `web.config` trong dự án đã được cấu hình sẵn để đáp ứng **3 yêu cầu bảo mật cơ bản của PI 4.1**:
1. **Ẩn thông tin máy chủ**: `removeServerHeader="true"` và `<remove name="X-Powered-By" />` + `Kestrel AddServerHeader = false`.
2. **Giới hạn quyền truy cập**: `<directoryBrowse enabled="false" />`, giới hạn kích thước upload (`maxAllowedContentLength="12582912"`), chặn thực thi script trong thư mục `uploads`.
3. **HTTPS & Security Headers**: Sẵn header `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` và rule Redirect HTTP → HTTPS.

### Bước 3: Tạo Website & Bật HTTPS trên IIS Manager
1. Mở **IIS Manager** → chuột phải **Sites** → **Add Website**:
   - Site name: `TourBookingApi`
   - Physical path: `C:\inetpub\wwwroot\TourBookingApi`
   - Application Pool: chỉnh **.NET CLR Version** thành **No Managed Code**.
2. **Cấp quyền tối thiểu cho thư mục**:
   - Thư mục `C:\inetpub\wwwroot\TourBookingApi`: chỉ cấp quyền **Read & Execute** cho `IIS AppPool\TourBookingApi`.
   - Riêng thư mục `uploads` và `logs`: cấp thêm quyền **Modify/Write** cho `IIS AppPool\TourBookingApi`.
3. **Bật HTTPS**:
   - Dùng **win-acme (Let's Encrypt)** trên Windows Server nếu có tên miền thật, hoặc tạo chứng chỉ SSL trong **Server Certificates** rồi thêm **Binding HTTPS (port 443)**.
   - Bỏ comment đoạn `<rewrite>` Force HTTPS trong `web.config`.
4. Kiểm tra lại bằng DevTools hoặc `curl -I https://api.ten-mien.com/api/health` để chụp ảnh minh chứng không còn header `Server` và `X-Powered-By` đưa vào **Chương 4 báo cáo**.

---

## 3. Triển khai Frontend React lên Vercel (PI 4.1)
1. Đẩy mã nguồn lên GitHub.
2. Đăng nhập [vercel.com](https://vercel.com) → **Add New Project** → chọn repo GitHub.
3. Cấu hình dự án:
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Thêm **Environment Variable**:
   - `VITE_API_URL` = `https://api.ten-mien-cua-ban.com` (trỏ về Backend trên IIS).
5. Bấm **Deploy** → nhận link `https://viettravel-xxx.vercel.app`.
6. Quay lại `appsettings.json` trên IIS, thêm link Vercel vào `Cors:AllowedOrigins` và `Frontend:BaseUrl` rồi khởi động lại App Pool.

---

## 4. Cấu hình VNPay Sandbox thật (tùy chọn)
Mặc định khi `VnPay:TmnCode` là `"DEMO_TMN_CODE"`, hệ thống chạy **VNPay Sandbox Simulator** có ký & xác thực `HMAC-SHA512` giống hệt VNPay v2.1.0 để demo ngay không cần mạng ngoài.
Khi đã có tài khoản Sandbox từ [sandbox.vnpayment.vn](https://sandbox.vnpayment.vn/devreg/), chỉ cần điền vào `appsettings.json`:
```json
"VnPay": {
  "TmnCode": "<MA_TMN_CUA_BAN>",
  "HashSecret": "<HASH_SECRET_CUA_BAN>",
  "BaseUrl": "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
  "ReturnUrl": "https://viettravel-xxx.vercel.app/payment/vnpay-return"
}
```
