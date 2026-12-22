# VietTravel — Website Đặt Tour Du Lịch Tích Hợp Chatbot Tư Vấn

Đồ án tốt nghiệp — Khoa CNTT, Trường ĐH Công nghệ Thông tin và Truyền thông (ICTU).
- **Sinh viên:** Nguyễn Quang Khải (`DTC235200388` – CNTT-K22B)
- **Kiến trúc:** Server – Client theo mô hình SOA
  - **Backend (Web API):** ASP.NET Core 9.0 + EF Core (MySQL 8.0) + JWT + BCrypt + VNPay Sandbox + Chatbot rule-based (không dùng AI ngoài) + Background Worker (nhả chỗ quá hạn 15 phút & gửi email nhắc lịch khởi hành).
  - **Frontend (Web Khách hàng & Web Quản trị):** React 18 + Vite + TypeScript + Tailwind CSS + Recharts (sẵn sàng deploy **Vercel**).
  - **Deploy Server:** Sẵn cấu hình **IIS** bảo mật cơ bản (`web.config` ẩn `Server`/`X-Powered-By`, tắt duyệt thư mục, HTTPS).

---

## 1. Tài khoản thử nghiệm (được tự động tạo bởi Seeder — PI 4.2)
- **Quản trị viên:** `admin@viettravel.vn` / `Admin@123`
- **50 tài khoản khách hàng:** `khachhang01@test.vn` → `khachhang50@test.vn` / `Customer@123`
- **50 file thử nghiệm thật:** 34 ảnh tour (`uploads/images/*.svg`) + 16 file lịch trình PDF (`uploads/itineraries/*.pdf`).

---

## 2. Chạy nhanh trên máy local

### Cách A: Chạy với MySQL 8.0 (Chuẩn PI 3.1)
1. Import schema (tùy chọn, app cũng tự `EnsureCreated` khi khởi động):
   ```bash
   mysql -u root -p < database/schema.sql
   ```
2. Chỉnh chuỗi kết nối MySQL trong `backend/TourBooking.Api/appsettings.json`.
3. Chạy Backend API (port `5000`, Swagger tại `http://localhost:5000/swagger`):
   ```powershell
   dotnet run --project backend/TourBooking.Api/TourBooking.Api.csproj
   ```
4. Chạy Frontend (port `5173`):
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

### Cách B: Chạy thử ngay không cần cài MySQL (SQLite fallback)
```powershell
$env:Database__Provider="Sqlite"
dotnet run --project backend/TourBooking.Api/TourBooking.Api.csproj
```

---

## 3. Chạy bộ kiểm thử tự động (PI 3.4 & PI 4.2)
Khi Backend đang chạy tại `http://localhost:5000`:
```powershell
# Kiểm thử chống đặt vượt chỗ khi 10 người đặt đồng thời vào lịch còn 5 chỗ
node scripts/test-concurrency.mjs

# Kiểm thử 35 câu hỏi mẫu Chatbot + đo thời gian phản hồi (< 2s)
node scripts/test-chatbot-30.mjs
```

---

## 4. Hướng dẫn triển khai IIS + Vercel (PI 4.1)
Xem chi tiết từng bước cấu hình IIS bảo mật và deploy Vercel tại [deploy/DEPLOYMENT_GUIDE.md](deploy/DEPLOYMENT_GUIDE.md).
