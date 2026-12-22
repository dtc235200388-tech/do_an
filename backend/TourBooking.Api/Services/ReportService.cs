using System.Globalization;
using System.Text;
using Microsoft.EntityFrameworkCore;
using TourBooking.Api.Data;
using TourBooking.Api.DTOs;
using TourBooking.Api.Models;

namespace TourBooking.Api.Services;

/// <summary>
/// Báo cáo thống kê. Doanh thu = tiền thực thu (giao dịch PAID) của các đơn không bị hoàn tiền.
/// Bộ lọc ngày (fromDate/toDate) là ngày lịch theo giờ Việt Nam, áp dụng trên ngày đặt đơn.
/// </summary>
public class ReportService
{
    private readonly AppDbContext _db;

    public ReportService(AppDbContext db)
    {
        _db = db;
    }

    private IQueryable<Booking> FilteredBookings(DateTime? fromDate, DateTime? toDate)
    {
        var query = _db.Bookings
            .AsNoTracking()
            .Include(b => b.Payments)
            .Include(b => b.Departure).ThenInclude(d => d.Tour).ThenInclude(t => t.Destination)
            .AsQueryable();

        if (fromDate.HasValue)
        {
            var fromUtc = TimeHelper.VnDayStartUtc(fromDate.Value);
            query = query.Where(b => b.CreatedAt >= fromUtc);
        }
        if (toDate.HasValue)
        {
            var toUtcExclusive = TimeHelper.VnDayStartUtc(toDate.Value.Date.AddDays(1));
            query = query.Where(b => b.CreatedAt < toUtcExclusive);
        }
        return query;
    }

    private static bool IsPaid(Booking b) => b.Payments.Any(p => p.PaymentStatus == "PAID");

    /// <summary>Doanh thu ghi nhận của một đơn: đã thu tiền và chưa hoàn tiền.</summary>
    private static decimal RecognizedRevenue(Booking b)
    {
        if (!IsPaid(b) || b.RefundStatus == "REFUNDED") return 0m;
        if (b.BookingStatus == "CANCELLED" && b.RefundStatus == "PENDING_REFUND") return 0m;
        return b.Payments.Where(p => p.PaymentStatus == "PAID").Sum(p => p.Amount);
    }

    public async Task<DashboardReportDto> GetDashboardReportAsync(DateTime? fromDate, DateTime? toDate)
    {
        var bookings = await FilteredBookings(fromDate, toDate).ToListAsync();

        var totalRevenue = bookings.Sum(RecognizedRevenue);
        var totalBookings = bookings.Count;
        var confirmed = bookings.Count(b => b.BookingStatus is "CONFIRMED" or "COMPLETED");
        var pending = bookings.Count(b => b.BookingStatus == "PENDING");
        var cancelled = bookings.Count(b => b.BookingStatus == "CANCELLED");
        var pendingRefunds = bookings.Count(b => b.RefundStatus == "PENDING_REFUND");
        var confirmedUnpaid = bookings.Count(b => b.BookingStatus is "CONFIRMED" or "COMPLETED" && !IsPaid(b));
        var pendingRefundAmount = bookings
            .Where(b => b.RefundStatus == "PENDING_REFUND")
            .Sum(b => b.Payments.Where(p => p.PaymentStatus == "PAID").Sum(p => p.Amount));

        var totalCustomers = await _db.Users.CountAsync(u => u.Role == "CUSTOMER");
        var activeTours = await _db.Tours.CountAsync(t => t.Status == "ACTIVE");

        // Biểu đồ 6 tháng gần nhất (theo giờ VN), luôn tính độc lập với bộ lọc ngày
        var nowVn = TimeHelper.VnNow;
        var firstMonth = new DateTime(nowVn.Year, nowVn.Month, 1).AddMonths(-5);
        var sixMonthBookings = await FilteredBookings(firstMonth, null).ToListAsync();

        var monthlyStats = new List<MonthlyStatDto>();
        for (var i = 0; i < 6; i++)
        {
            var target = firstMonth.AddMonths(i);
            var label = $"T{target.Month:D2}/{target.Year}";
            var inMonth = sixMonthBookings.Where(b =>
            {
                var vn = TimeHelper.ToVn(b.CreatedAt);
                return vn.Year == target.Year && vn.Month == target.Month;
            }).ToList();
            monthlyStats.Add(new MonthlyStatDto(label, inMonth.Count, inMonth.Sum(RecognizedRevenue)));
        }

        var topTours = bookings
            .Where(b => RecognizedRevenue(b) > 0)
            .GroupBy(b => new
            {
                TourId = b.Departure.TourId,
                TourTitle = b.Departure.Tour.Title,
                DestinationName = b.Departure.Tour.Destination.Name
            })
            .Select(g => new TopTourStatDto(
                g.Key.TourId,
                g.Key.TourTitle,
                g.Key.DestinationName,
                g.Count(),
                g.Sum(x => x.NumGuests),
                g.Sum(RecognizedRevenue)))
            .OrderByDescending(x => x.Revenue)
            .Take(6)
            .ToList();

        return new DashboardReportDto(
            totalRevenue,
            totalBookings,
            confirmed,
            pending,
            cancelled,
            pendingRefunds,
            totalCustomers,
            activeTours,
            monthlyStats,
            topTours,
            confirmedUnpaid,
            pendingRefundAmount
        );
    }

    public async Task<byte[]> ExportBookingsCsvAsync(DateTime? fromDate, DateTime? toDate)
    {
        var bookings = await FilteredBookings(fromDate, toDate).OrderByDescending(b => b.CreatedAt).ToListAsync();
        var inv = CultureInfo.InvariantCulture;

        var sb = new StringBuilder();
        sb.AppendLine("MaDon,NgayDat,KhachHang,SoDienThoai,Email,Tour,DiemDen,NgayKhoiHanh,SoKhach,TongTien,GiamGia,ThanhTien,DoanhThuGhiNhan,TrangThaiDon,TrangThaiHoanTien,ThanhToan");

        foreach (var b in bookings)
        {
            var payStatus = IsPaid(b)
                ? "PAID"
                : b.Payments.OrderByDescending(p => p.CreatedAt).FirstOrDefault()?.PaymentStatus ?? "CHUA_THANH_TOAN";
            sb.AppendLine(string.Join(",",
                CsvEscape(b.BookingCode),
                CsvEscape(TimeHelper.ToVn(b.CreatedAt).ToString("yyyy-MM-dd HH:mm", inv)),
                CsvEscape(b.ContactName),
                CsvEscape(b.ContactPhone),
                CsvEscape(b.ContactEmail),
                CsvEscape(b.Departure.Tour.Title),
                CsvEscape(b.Departure.Tour.Destination.Name),
                CsvEscape(b.Departure.DepartureDate.ToString("yyyy-MM-dd", inv)),
                b.NumGuests.ToString(inv),
                b.TotalAmount.ToString("0", inv),
                b.DiscountAmount.ToString("0", inv),
                b.FinalAmount.ToString("0", inv),
                RecognizedRevenue(b).ToString("0", inv),
                CsvEscape(b.BookingStatus),
                CsvEscape(b.RefundStatus),
                CsvEscape(payStatus)));
        }

        // UTF-8 with BOM for clean Excel Vietnamese rendering
        var bom = Encoding.UTF8.GetPreamble();
        var bytes = Encoding.UTF8.GetBytes(sb.ToString());
        return bom.Concat(bytes).ToArray();
    }

    /// <summary>Bọc giá trị trong dấu nháy và chặn CSV formula injection (ô bắt đầu bằng = + - @ bị Excel hiểu là công thức).</summary>
    private static string CsvEscape(string? val)
    {
        if (string.IsNullOrEmpty(val)) return "\"\"";
        if (val[0] is '=' or '+' or '-' or '@' or '\t' or '\r') val = "'" + val;
        return $"\"{val.Replace("\"", "\"\"")}\"";
    }
}
