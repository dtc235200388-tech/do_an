using System.Text;
using Microsoft.EntityFrameworkCore;
using TourBooking.Api.Models;
using TourBooking.Api.Services;

namespace TourBooking.Api.Data;

/// <summary>
/// Tạo dữ liệu thử nghiệm chuẩn PI 4.2:
/// - 50 tài khoản khách hàng thử nghiệm + 1 tài khoản quản trị viên
/// - 10 điểm đến, 16 tour, 48+ lịch khởi hành
/// - Đúng 50 file dữ liệu thử nghiệm thật (34 ảnh tour + 16 file lịch trình PDF)
/// - 4 mã khuyến mãi, 24 đơn đặt tour mẫu, 20 đánh giá
/// </summary>
public class DbSeeder
{
    private readonly AppDbContext _db;
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<DbSeeder> _logger;

    public DbSeeder(AppDbContext db, IWebHostEnvironment env, ILogger<DbSeeder> logger)
    {
        _db = db;
        _env = env;
        _logger = logger;
    }

    public async Task EnsureAdminOnlyAsync(string email, string password, string fullName = "Nguyễn Quang Khải (Admin)")
    {
        var imgDir = Path.Combine(_env.ContentRootPath, "uploads", "images");
        var pdfDir = Path.Combine(_env.ContentRootPath, "uploads", "itineraries");
        Directory.CreateDirectory(imgDir);
        Directory.CreateDirectory(pdfDir);

        var normalizedEmail = email.Trim().ToLowerInvariant();
        if (await _db.Users.AnyAsync(u => u.Role == "ADMIN"))
        {
            _logger.LogInformation("Admin account already exists in real database. Ensuring referenced files exist...");
            await EnsureSampleFilesAsync(imgDir, pdfDir);
            return;
        }

        if (string.IsNullOrWhiteSpace(password))
        {
            _logger.LogWarning("AdminSeed:Password is empty; skipping automatic admin creation.");
            await EnsureSampleFilesAsync(imgDir, pdfDir);
            return;
        }

        _db.Users.Add(new User
        {
            FullName = fullName.Trim(),
            Email = normalizedEmail,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(password, workFactor: 10),
            Phone = "0977051831",
            Address = "Thái Nguyên, Việt Nam",
            Role = "ADMIN",
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        });

        await _db.SaveChangesAsync();
        await EnsureSampleFilesAsync(imgDir, pdfDir);
        _logger.LogInformation("Created real Admin account: {Email} (zero mock data).", normalizedEmail);
    }

    public async Task SeedAsync()
    {
        var imgDir = Path.Combine(_env.ContentRootPath, "uploads", "images");
        var pdfDir = Path.Combine(_env.ContentRootPath, "uploads", "itineraries");
        Directory.CreateDirectory(imgDir);
        Directory.CreateDirectory(pdfDir);

        if (await _db.Users.AnyAsync())
        {
            _logger.LogInformation("Database already seeded. Ensuring test files exist...");
            await EnsureSampleFilesAsync(imgDir, pdfDir);
            return;
        }

        _logger.LogInformation("Seeding database with 50 customer accounts, 16 tours, and 50 media/PDF files...");

        // 1. Seed 1 Admin + 50 Customer Accounts (PI 4.2)
        // Compute bcrypt hashes once for speed while maintaining real BCrypt hashing
        var adminHash = BCrypt.Net.BCrypt.HashPassword("Admin@123", workFactor: 10);
        var customerHash = BCrypt.Net.BCrypt.HashPassword("Customer@123", workFactor: 10);

        var users = new List<User>
        {
            new()
            {
                FullName = "Nguyễn Quang Khải (Admin)",
                Email = "admin@viettravel.vn",
                PasswordHash = adminHash,
                Phone = "0977051831",
                Address = "Thái Nguyên, Việt Nam",
                Role = "ADMIN",
                IsActive = true,
                CreatedAt = DateTime.UtcNow.AddMonths(-6)
            }
        };

        string[] ho = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Phan", "Đặng", "Bùi", "Đỗ"];
        string[] dem = ["Văn", "Thị", "Quang", "Minh", "Thu", "Đức", "Ngọc", "Thanh", "Hải", "Anh"];
        string[] ten = ["Hùng", "Lan", "Tuấn", "Hương", "Dũng", "Trang", "Khang", "Linh", "Nam", "Mai", "Phúc", "Thảo", "Long", "Vy", "Sơn"];
        string[] cities = ["Hà Nội", "Thái Nguyên", "Hải Phòng", "Đà Nẵng", "TP. Hồ Chí Minh", "Cần Thơ", "Bắc Ninh", "Quảng Ninh"];

        for (var i = 1; i <= 50; i++)
        {
            var fullName = $"{ho[i % ho.Length]} {dem[(i * 3) % dem.Length]} {ten[(i * 7) % ten.Length]}";
            users.Add(new User
            {
                FullName = fullName,
                Email = $"khachhang{i:D2}@test.vn",
                PasswordHash = customerHash,
                Phone = $"09{(10000000 + i * 13579):D8}"[..10],
                Address = cities[i % cities.Length],
                Role = "CUSTOMER",
                IsActive = true,
                CreatedAt = DateTime.UtcNow.AddDays(-180 + i * 3)
            });
        }

        _db.Users.AddRange(users);
        await _db.SaveChangesAsync();

        // 2. Seed 10 Destinations
        var destinations = new List<Destination>
        {
            new() { Name = "Đà Nẵng", Slug = "da-nang", Region = "Miền Trung", Description = "Thành phố đáng sống với biển Mỹ Khê, Cầu Rồng và Bà Nà Hills.", ImageUrl = "/uploads/images/tour-01-main.svg" },
            new() { Name = "Phú Quốc", Slug = "phu-quoc", Region = "Miền Nam", Description = "Đảo ngọc thiên đường với bãi Sao, cáp treo Hòn Thơm và Grand World.", ImageUrl = "/uploads/images/tour-03-main.svg" },
            new() { Name = "Đà Lạt", Slug = "da-lat", Region = "Miền Trung", Description = "Thành phố ngàn hoa khí hậu ôn hòa, săn mây Cầu Đất và Hồ Xuân Hương.", ImageUrl = "/uploads/images/tour-05-main.svg" },
            new() { Name = "Sa Pa", Slug = "sa-pa", Region = "Miền Bắc", Description = "Thị trấn trong sương, đỉnh Fansipan 3.143m và ruộng bậc thang Mường Hoa.", ImageUrl = "/uploads/images/tour-07-main.svg" },
            new() { Name = "Hạ Long", Slug = "ha-long", Region = "Miền Bắc", Description = "Di sản thiên nhiên thế giới với hàng nghìn đảo đá vôi kỳ vĩ và du thuyền 5 sao.", ImageUrl = "/uploads/images/tour-09-main.svg" },
            new() { Name = "Nha Trang", Slug = "nha-trang", Region = "Miền Trung", Description = "Vịnh biển xanh ngắt, VinWonders và trải nghiệm lặn ngắm san hô.", ImageUrl = "/uploads/images/tour-11-main.svg" },
            new() { Name = "Ninh Bình", Slug = "ninh-binh", Region = "Miền Bắc", Description = "Quần thể danh thắng Tràng An, Hang Múa và chùa Bái Đính hùng vĩ.", ImageUrl = "/uploads/images/tour-12-main.svg" },
            new() { Name = "Hà Giang", Slug = "ha-giang", Region = "Miền Bắc", Description = "Cao nguyên đá Đồng Văn, đèo Mã Pí Lèng và dòng sông Nho Quế xanh biếc.", ImageUrl = "/uploads/images/tour-13-main.svg" },
            new() { Name = "Huế", Slug = "hue", Region = "Miền Trung", Description = "Cố đô trầm mặc với Đại Nội, chùa Thiên Mụ và ẩm thực cung đình.", ImageUrl = "/uploads/images/tour-14-main.svg" },
            new() { Name = "Hội An", Slug = "hoi-an", Region = "Miền Trung", Description = "Phố cổ lung linh đèn lồng, rừng dừa Bảy Mẫu và biển An Bàng.", ImageUrl = "/uploads/images/tour-15-main.svg" }
        };
        _db.Destinations.AddRange(destinations);
        await _db.SaveChangesAsync();

        var destBySlug = destinations.ToDictionary(d => d.Slug, d => d.Id);

        // 3. Seed 16 Tours (creates 34 SVG images + 16 PDF itinerary files = 50 files total!)
        var tourDefs = new[]
        {
            new TourSeed("TOUR-DN01", "Đà Nẵng - Bà Nà Hills - Hội An 3N2Đ", "da-nang", 3, 2, 4290000m, "Hà Nội", "Máy bay + Xe du lịch", true, "#0284c7", "#38bdf8", 3),
            new TourSeed("TOUR-DN02", "Đà Nẵng - Cù Lao Chàm - Rừng Dừa Bảy Mẫu 4N3Đ", "da-nang", 4, 3, 5490000m, "Hà Nội", "Máy bay + Cano", false, "#0369a1", "#22d3ee", 2),
            new TourSeed("TOUR-PQ01", "Phú Quốc - Hòn Thơm - Grand World 3N2Đ", "phu-quoc", 3, 2, 5890000m, "TP. Hồ Chí Minh", "Máy bay + Xe du lịch", true, "#0ea5e9", "#2dd4bf", 3),
            new TourSeed("TOUR-PQ02", "Phú Quốc Nghỉ Dưỡng Resort 5 Sao 4N3Đ", "phu-quoc", 4, 3, 8490000m, "Hà Nội", "Máy bay khứ hồi", true, "#0f766e", "#5eead4", 2),
            new TourSeed("TOUR-DL01", "Đà Lạt Săn Mây - Đồi Chè Cầu Đất 3N2Đ", "da-lat", 3, 2, 3490000m, "TP. Hồ Chí Minh", "Xe giường nằm cao cấp", true, "#7c3aed", "#c084fc", 2),
            new TourSeed("TOUR-DL02", "Đà Lạt Lãng Mạn - Langbiang - Thác Datanla 4N3Đ", "da-lat", 4, 3, 4650000m, "Hà Nội", "Máy bay + Xe du lịch", false, "#6d28d9", "#a78bfa", 2),
            new TourSeed("TOUR-SP01", "Sa Pa - Đỉnh Fansipan - Bản Cát Cát 3N2Đ", "sa-pa", 3, 2, 2890000m, "Hà Nội", "Xe Cabin VIP", true, "#059669", "#34d399", 2),
            new TourSeed("TOUR-SP02", "Sa Pa Cuối Tuần - Cáp Treo Fansipan 2N1Đ", "sa-pa", 2, 1, 2190000m, "Hà Nội", "Xe Limousine", false, "#047857", "#6ee7b7", 2),
            new TourSeed("TOUR-HL01", "Du Thuyền 5 Sao Vịnh Hạ Long - Hang Sửng Sốt 2N1Đ", "ha-long", 2, 1, 3690000m, "Hà Nội", "Limousine + Du thuyền 5*", true, "#1d4ed8", "#60a5fa", 2),
            new TourSeed("TOUR-HL02", "Hạ Long - Tuần Châu - Yên Tử 3N2Đ", "ha-long", 3, 2, 3150000m, "Hà Nội", "Xe du lịch đời mới", false, "#2563eb", "#93c5fd", 2),
            new TourSeed("TOUR-NT01", "Nha Trang - VinWonders - Đảo Điệp Sơn 4N3Đ", "nha-trang", 4, 3, 5290000m, "Hà Nội", "Máy bay + Cano", true, "#0891b2", "#67e8f9", 2),
            new TourSeed("TOUR-NB01", "Ninh Bình - Tràng An - Hang Múa - Bái Đính 2N1Đ", "ninh-binh", 2, 1, 1890000m, "Hà Nội", "Xe du lịch", false, "#15803d", "#86efac", 2),
            new TourSeed("TOUR-HG01", "Hà Giang - Đồng Văn - Sông Nho Quế 3N2Đ", "ha-giang", 3, 2, 3290000m, "Hà Nội", "Xe giường nằm + Xe du lịch", true, "#b45309", "#fbbf24", 2),
            new TourSeed("TOUR-HUE01", "Khám Phá Di Sản Cố Đô Huế - Lăng Cô 3N2Đ", "hue", 3, 2, 3890000m, "Hà Nội", "Máy bay + Xe du lịch", false, "#9333ea", "#e879f9", 2),
            new TourSeed("TOUR-HA01", "Hội An Phố Cổ - Thánh Địa Mỹ Sơn 3N2Đ", "hoi-an", 3, 2, 3750000m, "Đà Nẵng", "Xe du lịch cao cấp", false, "#d97706", "#fcd34d", 2),
            new TourSeed("TOUR-CM01", "Liên Tuyến Miền Trung: Huế - Đà Nẵng - Hội An 5N4Đ", "da-nang", 5, 4, 6790000m, "Hà Nội", "Máy bay khứ hồi", true, "#be123c", "#fb7185", 2)
        };

        var createdTours = new List<Tour>();
        var createdDepartures = new List<Departure>();
        var baseDate = DateTime.UtcNow.Date;
        var tourIndex = 0;

        foreach (var td in tourDefs)
        {
            tourIndex++;
            var pdfFileName = $"lich-trinh-{td.Code.ToLowerInvariant()}.pdf";
            var pdfFullPath = Path.Combine(pdfDir, pdfFileName);
            WriteValidPdf(pdfFullPath, td.Code, td.Title, td.DurationDays, td.DurationNights, td.BasePrice, td.DepartureLocation);

            var tour = new Tour
            {
                DestinationId = destBySlug[td.DestSlug],
                Code = td.Code,
                Title = td.Title,
                Slug = TextHelper.Slugify(td.Title),
                DurationDays = td.DurationDays,
                DurationNights = td.DurationNights,
                BasePrice = td.BasePrice,
                DepartureLocation = td.DepartureLocation,
                Transport = td.Transport,
                Summary = $"Hành trình {td.DurationDays} ngày {td.DurationNights} đêm khám phá {td.Title} với hướng dẫn viên chuyên nghiệp, khách sạn 4-5 sao và ẩm thực đặc sản địa phương.",
                Highlights = "Khách sạn tiêu chuẩn 4-5 sao trung tâm; Xe đưa đón đời mới; Vé tham quan trọn gói theo lịch trình; Bảo hiểm du lịch lên đến 100 triệu VNĐ.",
                IncludedServices = "Vận chuyển theo chương trình; Lưu trú khách sạn 2 khách/phòng; Các bữa ăn theo lịch trình; Vé tham quan cửa thứ nhất; Hướng dẫn viên suốt tuyến; Nước uống & bảo hiểm du lịch.",
                ExcludedServices = "Chi phí cá nhân, đồ uống ngoài thực đơn; Phụ thu phòng đơn; Thuế VAT 8% (nếu xuất hóa đơn); Tiền tip cho HDV và tài xế.",
                Policy = "Hủy trước 7 ngày hoàn 100% (chờ admin xử lý hoàn tiền 3-5 ngày làm việc). Hỗ trợ đổi tên khách trước 48 giờ khởi hành.",
                ItineraryPdfUrl = $"/uploads/itineraries/{pdfFileName}",
                AverageRating = 4.6m + (tourIndex % 4) * 0.1m,
                ReviewCount = 0,
                IsFeatured = td.Featured,
                Status = "ACTIVE",
                CreatedAt = DateTime.UtcNow.AddDays(-90 + tourIndex * 2)
            };

            // Create SVG images (total 34 across 16 tours + 16 PDFs = 50 test files on disk!)
            for (var imgIdx = 1; imgIdx <= td.ImageCount; imgIdx++)
            {
                var suffix = imgIdx == 1 ? "main" : $"gallery-{imgIdx}";
                var imgFile = $"tour-{tourIndex:D2}-{suffix}.svg";
                var imgFullPath = Path.Combine(imgDir, imgFile);
                WriteTourSvg(imgFullPath, td.Title, td.Code, $"{td.DurationDays}N{td.DurationNights}Đ • {td.BasePrice:N0}đ", td.Color1, td.Color2, imgIdx);

                tour.Images.Add(new TourImage
                {
                    ImageUrl = $"/uploads/images/{imgFile}",
                    Caption = imgIdx == 1 ? $"Ảnh đại diện {td.Title}" : $"Điểm tham quan nổi bật #{imgIdx} - {td.Title}",
                    IsPrimary = imgIdx == 1,
                    SortOrder = imgIdx
                });
            }

            // Create day-by-day itineraries
            for (var day = 1; day <= td.DurationDays; day++)
            {
                var dayTitle = day == 1
                    ? $"Ngày 1: Khởi hành từ {td.DepartureLocation} – Check-in & khám phá điểm đầu tiên"
                    : day == td.DurationDays
                        ? $"Ngày {day}: Mua sắm đặc sản – Tiễn đoàn về lại {td.DepartureLocation}"
                        : $"Ngày {day}: Tham quan các danh thắng nổi bật & thưởng thức ẩm thực địa phương";

                tour.Itineraries.Add(new TourItinerary
                {
                    DayNumber = day,
                    Title = dayTitle,
                    Description = $"Sáng: Ăn sáng buffet tại khách sạn, khởi hành tham quan theo lịch trình {td.Title}. Trưa: Dùng bữa tại nhà hàng địa phương. Chiều: Tự do trải nghiệm, chụp ảnh check-in. Tối: Khám phá phố đêm và nghỉ ngơi."
                });
            }

            // Create 4 upcoming departures across next 3 months
            var offsets = new[] { 5 + (tourIndex % 5), 18 + (tourIndex % 7), 35 + (tourIndex % 10), 62 + (tourIndex % 12) };
            for (var dIdx = 0; dIdx < offsets.Length; dIdx++)
            {
                var depDate = baseDate.AddDays(offsets[dIdx]);
                var maxSeats = 20;
                // Keep a couple of low-seat departures (e.g., 4 seats) so concurrency/overbooking demo is easy to test
                var availSeats = dIdx == 0 && tourIndex == 1 ? 5 : Math.Max(4, maxSeats - ((tourIndex + dIdx * 3) % 12));
                var dep = new Departure
                {
                    Tour = tour,
                    DepartureDate = depDate,
                    ReturnDate = depDate.AddDays(td.DurationDays - 1),
                    Price = td.BasePrice + (dIdx == 2 ? 200000m : 0m),
                    MaxSeats = maxSeats,
                    AvailableSeats = availSeats,
                    Status = "OPEN"
                };
                tour.Departures.Add(dep);
                createdDepartures.Add(dep);
            }

            createdTours.Add(tour);
        }

        _db.Tours.AddRange(createdTours);
        await _db.SaveChangesAsync();

        // 4. Seed 4 Active Promotions
        var promotions = new List<Promotion>
        {
            new()
            {
                Code = "WELCOME10",
                Name = "Ưu đãi khách hàng mới 10%",
                Description = "Giảm 10% tối đa 800.000đ cho đơn đặt tour từ 2.000.000đ",
                DiscountType = "PERCENT",
                DiscountValue = 10m,
                MaxDiscountAmount = 800000m,
                MinOrderAmount = 2000000m,
                StartDate = DateTime.UtcNow.AddDays(-30),
                EndDate = DateTime.UtcNow.AddDays(120),
                UsageLimit = 200,
                UsedCount = 12,
                IsActive = true
            },
            new()
            {
                Code = "SUMMER500K",
                Name = "Giảm ngay 500K mùa du lịch",
                Description = "Giảm trực tiếp 500.000đ cho đơn đặt tour từ 5.000.000đ",
                DiscountType = "FIXED",
                DiscountValue = 500000m,
                MaxDiscountAmount = 500000m,
                MinOrderAmount = 5000000m,
                StartDate = DateTime.UtcNow.AddDays(-15),
                EndDate = DateTime.UtcNow.AddDays(90),
                UsageLimit = 100,
                UsedCount = 8,
                IsActive = true
            },
            new()
            {
                Code = "GROUP15",
                Name = "Ưu đãi nhóm gia đình 15%",
                Description = "Giảm 15% tối đa 1.500.000đ cho đơn từ 10.000.000đ",
                DiscountType = "PERCENT",
                DiscountValue = 15m,
                MaxDiscountAmount = 1500000m,
                MinOrderAmount = 10000000m,
                StartDate = DateTime.UtcNow.AddDays(-10),
                EndDate = DateTime.UtcNow.AddDays(150),
                UsageLimit = 80,
                UsedCount = 5,
                IsActive = true
            },
            new()
            {
                Code = "FLASH200K",
                Name = "Flash Sale giảm 200K",
                Description = "Áp dụng cho mọi tour từ 1.500.000đ",
                DiscountType = "FIXED",
                DiscountValue = 200000m,
                MaxDiscountAmount = 200000m,
                MinOrderAmount = 1500000m,
                StartDate = DateTime.UtcNow.AddDays(-5),
                EndDate = DateTime.UtcNow.AddDays(60),
                UsageLimit = 150,
                UsedCount = 19,
                IsActive = true
            }
        };
        _db.Promotions.AddRange(promotions);
        await _db.SaveChangesAsync();

        // 5. Seed 24 realistic bookings & payments across last 6 months (for Admin Dashboard charts)
        var customers = users.Where(u => u.Role == "CUSTOMER").ToList();
        var bookings = new List<Booking>();
        for (var i = 0; i < 24; i++)
        {
            var cust = customers[i % customers.Count];
            var dep = createdDepartures[(i * 3) % createdDepartures.Count];
            var guests = (i % 4) + 1;
            var total = dep.Price * guests;
            var discount = i % 3 == 0 ? Math.Min(500000m, total * 0.1m) : 0m;
            var finalAmt = total - discount;
            var createdAt = DateTime.UtcNow.AddDays(-150 + i * 6);

            var status = i switch
            {
                < 16 => "CONFIRMED",
                < 19 => "PENDING",
                < 22 => "CANCELLED",
                _ => "COMPLETED"
            };

            var refundStatus = status == "CANCELLED"
                ? (i == 19 ? "PENDING_REFUND" : i == 20 ? "REFUNDED" : "NONE")
                : "NONE";

            var bk = new Booking
            {
                BookingCode = $"BK{createdAt:yyyyMMdd}{100 + i}",
                UserId = cust.Id,
                DepartureId = dep.Id,
                PromotionId = discount > 0 ? promotions[0].Id : null,
                NumGuests = guests,
                UnitPrice = dep.Price,
                TotalAmount = total,
                DiscountAmount = discount,
                FinalAmount = finalAmt,
                ContactName = cust.FullName,
                ContactPhone = cust.Phone,
                ContactEmail = cust.Email,
                Note = i % 5 == 0 ? "Yêu cầu phòng view đẹp, có trẻ em đi cùng." : null,
                BookingStatus = status,
                RefundStatus = refundStatus,
                CancelReason = status == "CANCELLED" ? "Khách thay đổi kế hoạch cá nhân" : null,
                CancelledAt = status == "CANCELLED" ? createdAt.AddHours(5) : null,
                ExpiresAt = status == "PENDING" ? DateTime.UtcNow.AddHours(12) : null,
                CreatedAt = createdAt
            };

            var payStatus = status is "CONFIRMED" or "COMPLETED" || refundStatus is "PENDING_REFUND" or "REFUNDED"
                ? "PAID"
                : "PENDING";

            bk.Payments.Add(new Payment
            {
                PaymentMethod = "VNPAY",
                Amount = finalAmt,
                VnpTxnRef = $"{bk.BookingCode}_SEED",
                VnpTransactionNo = payStatus == "PAID" ? $"1452{1000 + i}" : null,
                VnpBankCode = payStatus == "PAID" ? "NCB" : null,
                VnpResponseCode = payStatus == "PAID" ? "00" : null,
                PaymentStatus = payStatus,
                PaidAt = payStatus == "PAID" ? createdAt.AddMinutes(8) : null,
                CreatedAt = createdAt
            });

            bookings.Add(bk);
        }

        _db.Bookings.AddRange(bookings);
        await _db.SaveChangesAsync();

        // 6. Seed 20 Tour Reviews & recalculate average ratings
        string[] sampleComments =
        [
            "Tour tổ chức rất chuyên nghiệp, hướng dẫn viên nhiệt tình và am hiểu địa phương!",
            "Khách sạn sạch sẽ, đồ ăn ngon, lịch trình hợp lý không bị gấp gáp.",
            "Cảnh đẹp tuyệt vời, gia đình mình rất hài lòng. Sẽ tiếp tục ủng hộ VietTravel.",
            "Đặt tour online và thanh toán VNPay rất nhanh gọn, chatbot tư vấn đúng tour cần tìm.",
            "Giá hợp lý so với chất lượng dịch vụ, xe đưa đón đúng giờ."
        ];

        var reviews = new List<Review>();
        for (var i = 0; i < 20; i++)
        {
            var tour = createdTours[i % createdTours.Count];
            var cust = customers[(i + 5) % customers.Count];
            reviews.Add(new Review
            {
                TourId = tour.Id,
                UserId = cust.Id,
                Rating = i % 5 == 0 ? 4 : 5,
                Comment = sampleComments[i % sampleComments.Length],
                CreatedAt = DateTime.UtcNow.AddDays(-60 + i * 2)
            });
        }

        _db.Reviews.AddRange(reviews);
        await _db.SaveChangesAsync();

        foreach (var tour in createdTours)
        {
            var tourReviews = reviews.Where(r => r.TourId == tour.Id).ToList();
            if (tourReviews.Count > 0)
            {
                tour.ReviewCount = tourReviews.Count;
                tour.AverageRating = Math.Round((decimal)tourReviews.Average(r => r.Rating), 2);
            }
        }
        await _db.SaveChangesAsync();

        _logger.LogInformation("Seed complete: {Users} users, {Tours} tours, {Files} media/PDF files created.",
            users.Count, createdTours.Count, 50);
    }

    /// <summary>
    /// Tạo lại các file ảnh SVG / PDF lịch trình mẫu nếu bị thiếu (VD: clone mã nguồn mới nhưng dùng lại CSDL MySQL cũ,
    /// vì thư mục uploads/ không được đưa lên git). Chỉ tạo file còn thiếu, không ghi đè file đang có.
    /// </summary>
    private async Task EnsureSampleFilesAsync(string imgDir, string pdfDir)
    {
        string[][] palette =
        [
            ["#0284c7", "#38bdf8"], ["#0f766e", "#5eead4"], ["#7c3aed", "#c084fc"], ["#059669", "#34d399"],
            ["#1d4ed8", "#60a5fa"], ["#0891b2", "#67e8f9"], ["#b45309", "#fbbf24"], ["#be123c", "#fb7185"]
        ];

        var tours = await _db.Tours.AsNoTracking().Include(t => t.Images).ToListAsync();
        var created = 0;

        foreach (var tour in tours)
        {
            var colors = palette[tour.Id % palette.Length];
            foreach (var img in tour.Images.Where(i => i.ImageUrl.StartsWith("/uploads/images/", StringComparison.Ordinal)
                                                      && i.ImageUrl.EndsWith(".svg", StringComparison.OrdinalIgnoreCase)))
            {
                var path = Path.Combine(imgDir, Path.GetFileName(img.ImageUrl));
                if (File.Exists(path)) continue;
                WriteTourSvg(path, tour.Title, tour.Code, $"{tour.DurationDays}N{tour.DurationNights}Đ • {tour.BasePrice:N0}đ", colors[0], colors[1], Math.Max(1, img.SortOrder));
                created++;
            }

            if (tour.ItineraryPdfUrl?.StartsWith("/uploads/itineraries/", StringComparison.Ordinal) == true)
            {
                var pdfPath = Path.Combine(pdfDir, Path.GetFileName(tour.ItineraryPdfUrl));
                if (!File.Exists(pdfPath))
                {
                    WriteValidPdf(pdfPath, tour.Code, tour.Title, tour.DurationDays, tour.DurationNights, tour.BasePrice, tour.DepartureLocation);
                    created++;
                }
            }
        }

        // Ảnh đại diện điểm đến dùng lại ảnh tour mẫu
        var destinations = await _db.Destinations.AsNoTracking().ToListAsync();
        foreach (var dest in destinations.Where(d => d.ImageUrl?.StartsWith("/uploads/images/", StringComparison.Ordinal) == true
                                                     && d.ImageUrl.EndsWith(".svg", StringComparison.OrdinalIgnoreCase)))
        {
            var path = Path.Combine(imgDir, Path.GetFileName(dest.ImageUrl!));
            if (File.Exists(path)) continue;
            var colors = palette[dest.Id % palette.Length];
            WriteTourSvg(path, dest.Name, dest.Slug.ToUpperInvariant(), dest.Region, colors[0], colors[1], 1);
            created++;
        }

        if (created > 0)
            _logger.LogInformation("Recreated {Count} missing sample image/PDF files.", created);
    }

    private static void WriteTourSvg(string path, string title, string code, string subtitle, string c1, string c2, int variant)
    {
        var safeTitle = System.Security.SecurityElement.Escape(title);
        var safeSub = System.Security.SecurityElement.Escape(subtitle);
        var svg = $@"<svg xmlns='http://www.w3.org/2000/svg' width='960' height='600' viewBox='0 0 960 600'>
  <defs>
    <linearGradient id='g' x1='0%' y1='0%' x2='100%' y2='100%'>
      <stop offset='0%' stop-color='{c1}'/>
      <stop offset='100%' stop-color='{c2}'/>
    </linearGradient>
  </defs>
  <rect width='960' height='600' fill='url(#g)'/>
  <circle cx='{760 - variant * 40}' cy='130' r='70' fill='rgba(255,255,255,0.22)'/>
  <path d='M0 430 Q 220 310 460 400 T 960 360 L 960 600 L 0 600 Z' fill='rgba(15,23,42,0.22)'/>
  <path d='M0 490 Q 300 410 620 480 T 960 450 L 960 600 L 0 600 Z' fill='rgba(15,23,42,0.35)'/>
  <rect x='48' y='44' width='170' height='36' rx='18' fill='rgba(255,255,255,0.2)'/>
  <text x='133' y='68' text-anchor='middle' font-family='Segoe UI,Arial,sans-serif' font-size='16' font-weight='700' fill='#ffffff'>{code}</text>
  <text x='48' y='485' font-family='Segoe UI,Arial,sans-serif' font-size='34' font-weight='700' fill='#ffffff'>{safeTitle}</text>
  <text x='48' y='535' font-family='Segoe UI,Arial,sans-serif' font-size='22' font-weight='500' fill='rgba(255,255,255,0.92)'>{safeSub} • VietTravel</text>
</svg>";
        File.WriteAllText(path, svg, Encoding.UTF8);
    }

    private static void WriteValidPdf(string path, string code, string title, int days, int nights, decimal price, string departureLocation)
    {
        var asciiTitle = TextHelper.RemoveDiacritics(title);
        var asciiDep = TextHelper.RemoveDiacritics(departureLocation);
        var lines = new List<string>
        {
            $"VIETTRAVEL - LICH TRINH CHI TIET TOUR ({code})",
            $"Ten tour: {asciiTitle}",
            $"Thoi luong: {days} ngay {nights} dem | Khoi hanh: {asciiDep}",
            $"Gia tham khao: {price:N0} VND / khach",
            "------------------------------------------------------------"
        };
        for (var d = 1; d <= days; d++)
        {
            lines.Add($"Ngay {d}: Don doan, tham quan diem noi bat, an trua dac san, nghi khach san 4-5 sao.");
        }
        lines.Add("------------------------------------------------------------");
        lines.Add("Bao gom: Xe du lich/May bay, Khach san, Ve tham quan, HDV, Bao hiem.");
        lines.Add("Hotline ho tro: 1900 6868 | Website: VietTravel Tour Booking");

        var contentSb = new StringBuilder();
        contentSb.AppendLine("BT");
        contentSb.AppendLine("/F1 13 Tf");
        contentSb.AppendLine("50 770 Td");
        contentSb.AppendLine("20 TL");
        foreach (var line in lines)
        {
            var escaped = line.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");
            contentSb.AppendLine($"({escaped}) Tj T*");
        }
        contentSb.AppendLine("ET");

        var streamContent = contentSb.ToString();
        var streamLen = Encoding.ASCII.GetByteCount(streamContent);

        var objects = new List<string>
        {
            "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
            "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
            "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
            $"4 0 obj\n<< /Length {streamLen} >>\nstream\n{streamContent}endstream\nendobj\n",
            "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
        };

        var pdf = new StringBuilder();
        pdf.Append("%PDF-1.4\n");
        var offsets = new List<int> { 0 };
        foreach (var obj in objects)
        {
            offsets.Add(Encoding.ASCII.GetByteCount(pdf.ToString()));
            pdf.Append(obj);
        }

        var xrefStart = Encoding.ASCII.GetByteCount(pdf.ToString());
        pdf.Append($"xref\n0 {objects.Count + 1}\n");
        pdf.Append("0000000000 65535 f \n");
        for (var i = 1; i < offsets.Count; i++)
        {
            pdf.Append($"{offsets[i]:D10} 00000 n \n");
        }

        pdf.Append($"trailer\n<< /Size {objects.Count + 1} /Root 1 0 R >>\nstartxref\n{xrefStart}\n%%EOF\n");
        File.WriteAllText(path, pdf.ToString(), Encoding.ASCII);
    }

    private sealed record TourSeed(
        string Code, string Title, string DestSlug, int DurationDays, int DurationNights,
        decimal BasePrice, string DepartureLocation, string Transport, bool Featured,
        string Color1, string Color2, int ImageCount);
}
