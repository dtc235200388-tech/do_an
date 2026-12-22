using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using TourBooking.Api.Data;
using TourBooking.Api.DTOs;
using TourBooking.Api.Models;

namespace TourBooking.Api.Services;

public class BookingService
{
    private const string BookingCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private readonly AppDbContext _db;
    private readonly NotificationService _notifications;
    private readonly IConfiguration _config;
    private static readonly SemaphoreSlim SqliteFallbackLock = new(1, 1);

    public BookingService(AppDbContext db, NotificationService notifications, IConfiguration config)
    {
        _db = db;
        _notifications = notifications;
        _config = config;
    }

    private bool IsSqlite => _db.Database.ProviderName?.Contains("Sqlite", StringComparison.OrdinalIgnoreCase) == true;

    // ==================== PROMOTIONS ====================
    // Ngày hiệu lực khuyến mãi lưu theo giờ Việt Nam: StartDate = 00:00:00, EndDate = 23:59:59 của ngày kết thúc.
    public async Task<List<PromotionDto>> GetPromotionsAsync(bool activeOnly = false)
    {
        var now = TimeHelper.VnNow;
        var query = _db.Promotions.AsNoTracking().AsQueryable();
        if (activeOnly)
            query = query.Where(p => p.IsActive && p.StartDate <= now && p.EndDate >= now && p.UsedCount < p.UsageLimit);

        return await query.OrderByDescending(p => p.Id)
            .Select(p => ToPromotionDto(p))
            .ToListAsync();
    }

    public async Task<PromotionDto> CreatePromotionAsync(PromotionUpsertRequest req)
    {
        ValidatePromotionRequest(req);
        var code = req.Code.Trim().ToUpperInvariant();
        if (await _db.Promotions.AnyAsync(p => p.Code == code))
            throw new ApiException(409, "Mã khuyến mãi đã tồn tại.");

        var promo = new Promotion { Code = code };
        ApplyPromotionRequest(promo, req);

        _db.Promotions.Add(promo);
        await _db.SaveChangesAsync();
        return ToPromotionDto(promo);
    }

    public async Task<PromotionDto> UpdatePromotionAsync(int id, PromotionUpsertRequest req)
    {
        ValidatePromotionRequest(req);
        var promo = await _db.Promotions.FindAsync(id)
            ?? throw new ApiException(404, "Không tìm thấy khuyến mãi.");

        var code = req.Code.Trim().ToUpperInvariant();
        if (await _db.Promotions.AnyAsync(p => p.Code == code && p.Id != id))
            throw new ApiException(409, "Mã khuyến mãi đã tồn tại.");

        if (req.UsageLimit < promo.UsedCount)
            throw new ApiException(400, $"Số lượt sử dụng không được nhỏ hơn số lượt đã dùng ({promo.UsedCount}).");

        promo.Code = code;
        ApplyPromotionRequest(promo, req);

        await _db.SaveChangesAsync();
        return ToPromotionDto(promo);
    }

    /// <summary>Xóa mã khuyến mãi. Nếu mã đã được dùng trong đơn đặt tour thì chỉ chuyển sang ngừng áp dụng.</summary>
    public async Task<string> DeletePromotionAsync(int id)
    {
        var promo = await _db.Promotions.FindAsync(id)
            ?? throw new ApiException(404, "Không tìm thấy khuyến mãi.");

        if (await _db.Bookings.AnyAsync(b => b.PromotionId == id))
        {
            promo.IsActive = false;
            await _db.SaveChangesAsync();
            return "Mã đã được sử dụng trong đơn đặt tour nên hệ thống chuyển sang trạng thái ngừng áp dụng thay vì xóa.";
        }

        _db.Promotions.Remove(promo);
        await _db.SaveChangesAsync();
        return "Đã xóa mã khuyến mãi.";
    }

    public async Task<ValidatePromotionResponse> ValidatePromotionAsync(string code, decimal orderAmount)
    {
        var normalized = (code ?? "").Trim().ToUpperInvariant();
        var promo = await _db.Promotions.AsNoTracking().FirstOrDefaultAsync(p => p.Code == normalized);
        var now = TimeHelper.VnNow;

        if (promo is null || !promo.IsActive)
            return new ValidatePromotionResponse(false, "Mã khuyến mãi không tồn tại hoặc đã ngừng áp dụng.", 0, orderAmount, null);

        if (now < promo.StartDate || now > promo.EndDate)
            return new ValidatePromotionResponse(false, "Mã khuyến mãi đã hết hạn hoặc chưa đến thời gian áp dụng.", 0, orderAmount, ToPromotionDto(promo));

        if (promo.UsedCount >= promo.UsageLimit)
            return new ValidatePromotionResponse(false, "Mã khuyến mãi đã hết lượt sử dụng.", 0, orderAmount, ToPromotionDto(promo));

        if (orderAmount < promo.MinOrderAmount)
            return new ValidatePromotionResponse(false, $"Đơn tối thiểu {promo.MinOrderAmount:N0} VNĐ mới áp dụng được mã này.", 0, orderAmount, ToPromotionDto(promo));

        var discount = CalculateDiscount(promo, orderAmount);
        return new ValidatePromotionResponse(true, "Áp dụng mã khuyến mãi thành công!", discount, Math.Max(0, orderAmount - discount), ToPromotionDto(promo));
    }

    private static void ValidatePromotionRequest(PromotionUpsertRequest req)
    {
        var type = (req.DiscountType ?? "").Trim().ToUpperInvariant();
        if (type != "PERCENT" && type != "FIXED")
            throw new ApiException(400, "Loại giảm giá chỉ hỗ trợ PERCENT (theo %) hoặc FIXED (số tiền cố định).");
        if (req.DiscountValue <= 0)
            throw new ApiException(400, "Giá trị giảm phải lớn hơn 0.");
        if (type == "PERCENT" && req.DiscountValue > 100)
            throw new ApiException(400, "Mức giảm theo phần trăm không được vượt quá 100%.");
        if (req.MaxDiscountAmount.HasValue && req.MaxDiscountAmount.Value <= 0)
            throw new ApiException(400, "Mức giảm tối đa phải lớn hơn 0 (hoặc để trống nếu không giới hạn).");
        if (req.MinOrderAmount < 0)
            throw new ApiException(400, "Giá trị đơn tối thiểu không được âm.");
        if (req.UsageLimit < 1)
            throw new ApiException(400, "Số lượt sử dụng phải từ 1 trở lên.");
        if (req.EndDate.Date < req.StartDate.Date)
            throw new ApiException(400, "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
    }

    private static void ApplyPromotionRequest(Promotion promo, PromotionUpsertRequest req)
    {
        var type = req.DiscountType.Trim().ToUpperInvariant();
        promo.Name = req.Name.Trim();
        promo.Description = req.Description?.Trim();
        promo.DiscountType = type;
        promo.DiscountValue = req.DiscountValue;
        promo.MaxDiscountAmount = type == "PERCENT" ? req.MaxDiscountAmount : null;
        promo.MinOrderAmount = req.MinOrderAmount;
        promo.StartDate = req.StartDate.Date;
        promo.EndDate = req.EndDate.Date.AddDays(1).AddSeconds(-1);
        promo.UsageLimit = req.UsageLimit;
        promo.IsActive = req.IsActive;
    }

    // ==================== CREATE BOOKING (CONCURRENCY-SAFE OVERBOOKING PREVENTION - PI 3.4) ====================
    public async Task<BookingDto> CreateBookingAsync(int userId, CreateBookingRequest req)
    {
        if (req.NumGuests <= 0)
            throw new ApiException(400, "Số lượng khách phải lớn hơn 0.");

        var isSqlite = IsSqlite;
        if (isSqlite) await SqliteFallbackLock.WaitAsync();

        try
        {
            await using var tx = await _db.Database.BeginTransactionAsync();
            var today = TimeHelper.VnToday;

            // 1. Atomic conditional seat reservation:
            // MySQL InnoDB acquires an exclusive row lock on the departure row during UPDATE.
            // Multiple concurrent requests cannot reduce available_seats below 0.
            // Lưu ý: gán status TRƯỚC available_seats vì MySQL tính các phép gán SET từ trái sang phải
            // (nếu đặt sau, biểu thức CASE sẽ dùng giá trị available_seats đã bị trừ).
            var affected = await _db.Database.ExecuteSqlInterpolatedAsync($@"
                UPDATE departures
                SET status = CASE WHEN available_seats - {req.NumGuests} = 0 THEN 'FULL' ELSE status END,
                    available_seats = available_seats - {req.NumGuests}
                WHERE id = {req.DepartureId}
                  AND status = 'OPEN'
                  AND departure_date >= {today}
                  AND available_seats >= {req.NumGuests}");

            if (affected == 0)
            {
                await tx.RollbackAsync();
                var depCheck = await _db.Departures.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartureId);
                if (depCheck is null)
                    throw new ApiException(404, "Lịch khởi hành không tồn tại.");
                if (depCheck.DepartureDate.Date < today)
                    throw new ApiException(400, "Không thể đặt lịch khởi hành đã qua ngày.");
                if (depCheck.Status is "CLOSED" or "CANCELLED")
                    throw new ApiException(400, "Lịch khởi hành này đã ngừng nhận khách.");
                throw new ApiException(409, $"Rất tiếc, lịch khởi hành này chỉ còn {depCheck.AvailableSeats} chỗ trống (không đủ cho {req.NumGuests} khách).");
            }

            var departure = await _db.Departures
                .Include(d => d.Tour)
                .FirstAsync(d => d.Id == req.DepartureId);

            if (departure.Tour.Status != "ACTIVE")
            {
                await tx.RollbackAsync();
                throw new ApiException(400, "Tour này hiện đã ngừng kinh doanh.");
            }

            var totalAmount = departure.Price * req.NumGuests;
            decimal discountAmount = 0;
            int? promotionId = null;

            // 2. Atomic promotion claim if provided
            if (!string.IsNullOrWhiteSpace(req.PromotionCode))
            {
                var promoCode = req.PromotionCode.Trim().ToUpperInvariant();
                var now = TimeHelper.VnNow;
                var promo = await _db.Promotions.FirstOrDefaultAsync(p => p.Code == promoCode);
                if (promo is null || !promo.IsActive || now < promo.StartDate || now > promo.EndDate)
                {
                    await tx.RollbackAsync();
                    throw new ApiException(400, "Mã khuyến mãi không hợp lệ hoặc đã hết hạn.");
                }

                if (totalAmount < promo.MinOrderAmount)
                {
                    await tx.RollbackAsync();
                    throw new ApiException(400, $"Đơn hàng cần tối thiểu {promo.MinOrderAmount:N0} VNĐ để dùng mã {promo.Code}.");
                }

                var promoAffected = await _db.Database.ExecuteSqlInterpolatedAsync($@"
                    UPDATE promotions
                    SET used_count = used_count + 1
                    WHERE id = {promo.Id} AND used_count < usage_limit AND is_active = 1");

                if (promoAffected == 0)
                {
                    await tx.RollbackAsync();
                    throw new ApiException(409, "Mã khuyến mãi vừa hết lượt sử dụng.");
                }

                promotionId = promo.Id;
                discountAmount = CalculateDiscount(promo, totalAmount);
            }

            var finalAmount = Math.Max(0, totalAmount - discountAmount);
            var bookingCode = await GenerateBookingCodeAsync();

            var booking = new Booking
            {
                BookingCode = bookingCode,
                UserId = userId,
                DepartureId = req.DepartureId,
                PromotionId = promotionId,
                NumGuests = req.NumGuests,
                UnitPrice = departure.Price,
                TotalAmount = totalAmount,
                DiscountAmount = discountAmount,
                FinalAmount = finalAmount,
                ContactName = req.ContactName.Trim(),
                ContactPhone = req.ContactPhone.Trim(),
                ContactEmail = req.ContactEmail.Trim(),
                Note = req.Note?.Trim(),
                BookingStatus = "PENDING",
                RefundStatus = "NONE",
                ExpiresAt = DateTime.UtcNow.AddMinutes(15),
                CreatedAt = DateTime.UtcNow
            };

            _db.Bookings.Add(booking);
            await _db.SaveChangesAsync();
            await tx.CommitAsync();

            return await GetBookingByIdAsync(booking.Id, userId, isAdmin: true);
        }
        finally
        {
            if (isSqlite) SqliteFallbackLock.Release();
        }
    }

    /// <summary>Mã đơn dạng BK + yyMMdd + 6 ký tự ngẫu nhiên (an toàn khi nhiều người đặt cùng một giây).</summary>
    private async Task<string> GenerateBookingCodeAsync()
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var code = $"BK{TimeHelper.VnNow:yyMMdd}{RandomNumberGenerator.GetString(BookingCodeAlphabet, 6)}";
            if (!await _db.Bookings.AnyAsync(b => b.BookingCode == code))
                return code;
        }
        throw new ApiException(500, "Không thể tạo mã đơn đặt tour, vui lòng thử lại.");
    }

    // ==================== CANCEL BOOKING + RELEASE SEATS + REFUND STATUS ====================
    public Task<BookingDto> CancelBookingAsync(int bookingId, int actorUserId, bool isAdmin, string? reason)
        => CancelBookingCoreAsync(bookingId, actorUserId, isAdmin, reason, onlyExpiredPending: false);

    private async Task<BookingDto> CancelBookingCoreAsync(int bookingId, int actorUserId, bool isAdmin, string? reason, bool onlyExpiredPending)
    {
        var isSqlite = IsSqlite;
        if (isSqlite) await SqliteFallbackLock.WaitAsync();

        Booking? cancelled;
        try
        {
            await using var tx = await _db.Database.BeginTransactionAsync();

            var booking = await _db.Bookings
                .AsNoTracking()
                .Include(b => b.Payments)
                .Include(b => b.Departure)
                .FirstOrDefaultAsync(b => b.Id == bookingId)
                ?? throw new ApiException(404, "Không tìm thấy đơn đặt tour.");

            if (!isAdmin && booking.UserId != actorUserId)
                throw new ApiException(403, "Bạn không có quyền hủy đơn đặt tour này.");

            if (booking.BookingStatus == "CANCELLED")
                throw new ApiException(400, "Đơn đặt tour này đã được hủy trước đó.");

            if (booking.BookingStatus == "COMPLETED")
                throw new ApiException(400, "Không thể hủy tour đã hoàn thành.");

            var today = TimeHelper.VnToday;
            var daysBeforeDeparture = (booking.Departure.DepartureDate.Date - today).Days;

            if (!isAdmin && daysBeforeDeparture <= 0)
                throw new ApiException(400, "Không thể tự hủy đơn khi tour đã đến ngày khởi hành. Vui lòng liên hệ hotline để được hỗ trợ.");

            var hasPaidPayment = booking.Payments.Any(p => p.PaymentStatus == "PAID");

            // Chính sách hoàn tiền: hủy trước >= FreeCancelDays ngày hoàn 100%, muộn hơn hoàn theo LateCancelRefundPercent
            var freeCancelDays = _config.GetValue("Booking:FreeCancelDays", 7);
            var lateRefundPercent = Math.Clamp(_config.GetValue("Booking:LateCancelRefundPercent", 50), 0, 100);
            var refundPercent = isAdmin || daysBeforeDeparture >= freeCancelDays ? 100 : lateRefundPercent;

            var cancelReason = string.IsNullOrWhiteSpace(reason)
                ? (isAdmin ? "Quản trị viên hủy đơn" : "Khách hàng yêu cầu hủy")
                : reason.Trim();
            if (hasPaidPayment)
            {
                var refundAmount = Math.Round(booking.FinalAmount * refundPercent / 100m, 0);
                cancelReason += $" | Hoàn dự kiến {refundPercent}%: {refundAmount:N0} VNĐ";
            }
            if (cancelReason.Length > 500) cancelReason = cancelReason[..500];

            var now = DateTime.UtcNow;
            var refundStatus = hasPaidPayment && refundPercent > 0 ? "PENDING_REFUND" : "NONE";

            // Chuyển trạng thái có điều kiện: chỉ 1 yêu cầu hủy được thực hiện (chống nhả chỗ 2 lần khi hủy đồng thời
            // hoặc khi worker tự hủy đúng lúc callback thanh toán về)
            var statusQuery = _db.Bookings.Where(b => b.Id == bookingId);
            statusQuery = onlyExpiredPending
                ? statusQuery.Where(b => b.BookingStatus == "PENDING" && b.ExpiresAt != null && b.ExpiresAt < now)
                : statusQuery.Where(b => b.BookingStatus == "PENDING" || b.BookingStatus == "CONFIRMED");

            var claimed = await statusQuery.ExecuteUpdateAsync(s => s
                .SetProperty(b => b.BookingStatus, "CANCELLED")
                .SetProperty(b => b.RefundStatus, refundStatus)
                .SetProperty(b => b.CancelReason, cancelReason)
                .SetProperty(b => b.CancelledAt, now));

            if (claimed == 0)
            {
                await tx.RollbackAsync();
                throw new ApiException(409, "Đơn đặt tour đã được xử lý trước đó (đã hủy hoặc vừa thanh toán). Vui lòng tải lại trang.");
            }

            // Nhả chỗ: chỉ mở bán lại khi lịch đang FULL, giữ nguyên lịch đã bị đóng (CLOSED/CANCELLED)
            await _db.Database.ExecuteSqlInterpolatedAsync($@"
                UPDATE departures
                SET status = CASE WHEN status = 'FULL' THEN 'OPEN' ELSE status END,
                    available_seats = CASE
                        WHEN available_seats + {booking.NumGuests} > max_seats THEN max_seats
                        ELSE available_seats + {booking.NumGuests}
                    END
                WHERE id = {booking.DepartureId}");

            // Trả lại lượt sử dụng mã khuyến mãi
            if (booking.PromotionId.HasValue)
            {
                await _db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE promotions SET used_count = CASE WHEN used_count > 0 THEN used_count - 1 ELSE 0 END WHERE id = {booking.PromotionId.Value}");
            }

            await tx.CommitAsync();

            cancelled = await _db.Bookings.AsNoTracking()
                .Include(b => b.Departure).ThenInclude(d => d.Tour)
                .FirstAsync(b => b.Id == bookingId);
        }
        finally
        {
            if (isSqlite) SqliteFallbackLock.Release();
        }

        await _notifications.SendBookingCancellationEmailAsync(cancelled);
        return await GetBookingByIdAsync(bookingId, actorUserId, isAdmin: true);
    }

    public async Task<BookingDto> ConfirmBookingAsync(int bookingId)
    {
        var booking = await _db.Bookings
            .Include(b => b.Departure).ThenInclude(d => d.Tour)
            .FirstOrDefaultAsync(b => b.Id == bookingId)
            ?? throw new ApiException(404, "Không tìm thấy đơn đặt tour.");

        if (booking.BookingStatus != "PENDING")
            throw new ApiException(400, "Chỉ xác nhận được đơn đang ở trạng thái chờ thanh toán.");

        var claimed = await _db.Bookings
            .Where(b => b.Id == bookingId && b.BookingStatus == "PENDING")
            .ExecuteUpdateAsync(s => s
                .SetProperty(b => b.BookingStatus, "CONFIRMED")
                .SetProperty(b => b.ExpiresAt, (DateTime?)null));
        if (claimed == 0)
            throw new ApiException(409, "Đơn đặt tour vừa được xử lý (hủy hoặc thanh toán). Vui lòng tải lại trang.");

        booking.BookingStatus = "CONFIRMED";
        await _notifications.SendBookingConfirmationEmailAsync(booking);
        return await GetBookingByIdAsync(booking.Id, booking.UserId, isAdmin: true);
    }

    public async Task<BookingDto> UpdateRefundStatusAsync(int bookingId, string refundStatus)
    {
        var booking = await _db.Bookings.FindAsync(bookingId)
            ?? throw new ApiException(404, "Không tìm thấy đơn đặt tour.");

        var normalized = refundStatus.Trim().ToUpperInvariant();
        if (normalized != "NONE" && normalized != "PENDING_REFUND" && normalized != "REFUNDED")
            throw new ApiException(400, "Trạng thái hoàn tiền chỉ hỗ trợ: NONE, PENDING_REFUND, REFUNDED.");

        if (booking.BookingStatus != "CANCELLED")
            throw new ApiException(400, "Chỉ cập nhật trạng thái hoàn tiền cho đơn đã hủy.");

        booking.RefundStatus = normalized;
        await _db.SaveChangesAsync();

        return await GetBookingByIdAsync(booking.Id, booking.UserId, isAdmin: true);
    }

    public async Task<BookingDto> UpdatePaymentStatusByAdminAsync(int bookingId, string paymentStatus)
    {
        var booking = await _db.Bookings
            .Include(b => b.Payments)
            .Include(b => b.Departure).ThenInclude(d => d.Tour)
            .FirstOrDefaultAsync(b => b.Id == bookingId)
            ?? throw new ApiException(404, "Không tìm thấy đơn đặt tour.");

        var normalized = paymentStatus.Trim().ToUpperInvariant();
        if (normalized != "PENDING" && normalized != "PAID" && normalized != "FAILED")
            throw new ApiException(400, "Trạng thái thanh toán không hợp lệ.");

        if (booking.BookingStatus == "CANCELLED")
            throw new ApiException(400, "Không thể cập nhật thanh toán cho đơn đã hủy.");

        if (booking.Payments.Any(p => p.PaymentStatus == "PAID"))
            throw new ApiException(400, "Đơn đặt tour đã được ghi nhận thanh toán, không thể thay đổi trạng thái thanh toán.");

        var payment = booking.Payments.OrderByDescending(p => p.CreatedAt).FirstOrDefault();
        if (payment is null || normalized == "PAID")
        {
            // Ghi nhận khoản thu thủ công (tiền mặt / chuyển khoản) thành một giao dịch riêng
            payment = new Payment
            {
                BookingId = booking.Id,
                PaymentMethod = "MANUAL",
                Amount = booking.FinalAmount,
                VnpTxnRef = $"ADM{DateTime.UtcNow:yyyyMMddHHmmssfff}{booking.Id}",
                PaymentStatus = normalized,
                PaidAt = normalized == "PAID" ? DateTime.UtcNow : null,
                CreatedAt = DateTime.UtcNow
            };
            _db.Payments.Add(payment);
        }
        else
        {
            payment.PaymentStatus = normalized;
        }

        var shouldSendConfirmation = false;
        if (normalized == "PAID" && booking.BookingStatus == "PENDING")
        {
            booking.BookingStatus = "CONFIRMED";
            booking.ExpiresAt = null;
            shouldSendConfirmation = true;
        }

        await _db.SaveChangesAsync();

        if (shouldSendConfirmation)
            await _notifications.SendBookingConfirmationEmailAsync(booking);

        return await GetBookingByIdAsync(booking.Id, booking.UserId, isAdmin: true);
    }

    // ==================== QUERIES ====================
    public async Task<BookingDto> GetBookingByIdAsync(int bookingId, int actorUserId, bool isAdmin)
    {
        var booking = await BaseBookingQuery().FirstOrDefaultAsync(b => b.Id == bookingId)
            ?? throw new ApiException(404, "Không tìm thấy đơn đặt tour.");

        if (!isAdmin && booking.UserId != actorUserId)
            throw new ApiException(403, "Bạn không có quyền xem đơn đặt tour này.");

        var reviewed = await _db.Reviews.AnyAsync(r => r.BookingId == bookingId);
        return ToBookingDto(booking, reviewed);
    }

    public async Task<List<BookingDto>> GetMyBookingsAsync(int userId)
    {
        var list = await BaseBookingQuery()
            .Where(b => b.UserId == userId)
            .OrderByDescending(b => b.CreatedAt)
            .ToListAsync();

        var reviewedIds = (await _db.Reviews
                .Where(r => r.UserId == userId && r.BookingId != null)
                .Select(r => r.BookingId!.Value)
                .ToListAsync())
            .ToHashSet();

        return list.Select(b => ToBookingDto(b, reviewedIds.Contains(b.Id))).ToList();
    }

    public async Task<List<BookingDto>> GetAllBookingsAsync(string? status, string? refundStatus, string? keyword)
    {
        var query = BaseBookingQuery();

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim().ToUpperInvariant();
            query = query.Where(b => b.BookingStatus == s);
        }

        if (!string.IsNullOrWhiteSpace(refundStatus))
        {
            var r = refundStatus.Trim().ToUpperInvariant();
            query = query.Where(b => b.RefundStatus == r);
        }

        var list = await query.OrderByDescending(b => b.CreatedAt).ToListAsync();

        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var kw = TextHelper.NormalizeSearch(keyword);
            list = list.Where(b =>
                b.BookingCode.ToLowerInvariant().Contains(kw) ||
                TextHelper.NormalizeSearch(b.ContactName).Contains(kw) ||
                b.ContactPhone.Contains(kw) ||
                b.ContactEmail.ToLowerInvariant().Contains(kw) ||
                TextHelper.NormalizeSearch(b.Departure.Tour.Title).Contains(kw)).ToList();
        }

        return list.Select(b => ToBookingDto(b, reviewed: true)).ToList();
    }

    public async Task<int> ReleaseExpiredPendingBookingsAsync()
    {
        var now = DateTime.UtcNow;
        var expiredIds = await _db.Bookings
            .Where(b => b.BookingStatus == "PENDING" && b.ExpiresAt != null && b.ExpiresAt < now)
            .Select(b => b.Id)
            .ToListAsync();

        var count = 0;
        foreach (var id in expiredIds)
        {
            try
            {
                await CancelBookingCoreAsync(id, 0, isAdmin: true, "Tự động hủy do quá thời hạn thanh toán (15 phút)", onlyExpiredPending: true);
                count++;
            }
            catch (ApiException)
            {
                // Đơn vừa được thanh toán/xác nhận ngay trước khi worker xử lý -> bỏ qua
            }
        }
        return count;
    }

    /// <summary>Chuyển các đơn đã xác nhận sang COMPLETED khi chuyến đi đã kết thúc (sau ngày về).</summary>
    public async Task<int> CompleteFinishedBookingsAsync()
    {
        var today = TimeHelper.VnToday;
        return await _db.Bookings
            .Where(b => b.BookingStatus == "CONFIRMED" && b.Departure.ReturnDate < today)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.BookingStatus, "COMPLETED"));
    }

    private IQueryable<Booking> BaseBookingQuery() =>
        _db.Bookings
            .AsNoTracking()
            .Include(b => b.User)
            .Include(b => b.Payments)
            .Include(b => b.Departure)
                .ThenInclude(d => d.Tour)
                    .ThenInclude(t => t.Destination)
            .Include(b => b.Departure)
                .ThenInclude(d => d.Tour)
                    .ThenInclude(t => t.Images);

    private static decimal CalculateDiscount(Promotion promo, decimal orderAmount)
    {
        decimal discount = promo.DiscountType == "PERCENT"
            ? Math.Round(orderAmount * promo.DiscountValue / 100m, 0)
            : promo.DiscountValue;

        if (promo.MaxDiscountAmount.HasValue && discount > promo.MaxDiscountAmount.Value)
            discount = promo.MaxDiscountAmount.Value;

        return Math.Min(discount, orderAmount);
    }

    private static PromotionDto ToPromotionDto(Promotion p) =>
        new(p.Id, p.Code, p.Name, p.Description, p.DiscountType, p.DiscountValue,
            p.MaxDiscountAmount, p.MinOrderAmount, p.StartDate, p.EndDate, p.UsageLimit, p.UsedCount, p.IsActive);

    public static BookingDto ToBookingDto(Booking b, bool reviewed)
    {
        var latestPayment = b.Payments.OrderByDescending(p => p.CreatedAt).FirstOrDefault();
        var paidPayment = b.Payments.Where(p => p.PaymentStatus == "PAID").OrderByDescending(p => p.PaidAt).FirstOrDefault();
        var displayPayment = paidPayment ?? latestPayment;
        var tour = b.Departure.Tour;
        var primaryImage = tour.Images.OrderByDescending(i => i.IsPrimary).ThenBy(i => i.SortOrder).FirstOrDefault()?.ImageUrl;
        var tripFinished = b.BookingStatus == "COMPLETED" ||
                           (b.BookingStatus == "CONFIRMED" && b.Departure.ReturnDate.Date < TimeHelper.VnToday);

        return new BookingDto(
            b.Id,
            b.BookingCode,
            b.UserId,
            b.User?.FullName ?? b.ContactName,
            b.DepartureId,
            tour.Id,
            tour.Title,
            tour.Slug,
            tour.Destination?.Name ?? "",
            primaryImage,
            tour.ItineraryPdfUrl,
            b.Departure.DepartureDate,
            b.Departure.ReturnDate,
            b.NumGuests,
            b.UnitPrice,
            b.TotalAmount,
            b.DiscountAmount,
            b.FinalAmount,
            b.ContactName,
            b.ContactPhone,
            b.ContactEmail,
            b.Note,
            b.BookingStatus,
            b.RefundStatus,
            b.CancelReason,
            b.CancelledAt,
            b.ExpiresAt,
            b.CreatedAt,
            displayPayment is null
                ? null
                : new PaymentSummaryDto(
                    displayPayment.Id,
                    displayPayment.PaymentMethod,
                    displayPayment.Amount,
                    displayPayment.VnpTxnRef,
                    displayPayment.VnpTransactionNo,
                    displayPayment.VnpBankCode,
                    displayPayment.VnpResponseCode,
                    displayPayment.PaymentStatus,
                    displayPayment.PaidAt),
            IsPaid: paidPayment is not null,
            CanReview: tripFinished && !reviewed
        );
    }
}
