using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using TourBooking.Api.Data;
using TourBooking.Api.DTOs;
using TourBooking.Api.Models;

namespace TourBooking.Api.Services;

public class PaymentService
{
    public const string SimulatorTmnCode = "DEMO_TMN_CODE";

    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private readonly NotificationService _notifications;

    public PaymentService(AppDbContext db, IConfiguration config, NotificationService notifications)
    {
        _db = db;
        _config = config;
        _notifications = notifications;
    }

    private string HashSecret => _config["VnPay:HashSecret"] ?? "DEMO_VNPAY_SANDBOX_SECRET_KEY_2026";
    private string TmnCode => _config["VnPay:TmnCode"] ?? SimulatorTmnCode;

    public bool IsSimulatorMode => string.Equals(TmnCode, SimulatorTmnCode, StringComparison.OrdinalIgnoreCase);

    public async Task<CreatePaymentUrlResponse> CreateVnPayUrlAsync(int bookingId, int userId, bool isAdmin, string clientIp, string? frontendBaseUrl)
    {
        var booking = await _db.Bookings
            .Include(b => b.Departure).ThenInclude(d => d.Tour)
            .FirstOrDefaultAsync(b => b.Id == bookingId)
            ?? throw new ApiException(404, "Không tìm thấy đơn đặt tour.");

        if (!isAdmin && booking.UserId != userId)
            throw new ApiException(403, "Bạn không có quyền thanh toán đơn này.");

        if (booking.BookingStatus == "CANCELLED")
            throw new ApiException(400, "Đơn đặt tour đã bị hủy, không thể thanh toán.");

        if (booking.BookingStatus != "PENDING")
            throw new ApiException(400, "Chỉ có thể thanh toán đơn đang ở trạng thái chờ thanh toán.");

        if (booking.ExpiresAt.HasValue && booking.ExpiresAt.Value <= DateTime.UtcNow)
            throw new ApiException(400, "Đơn đặt tour đã quá thời hạn giữ chỗ 15 phút. Vui lòng đặt lại tour.");

        var alreadyPaid = await _db.Payments.AnyAsync(p => p.BookingId == bookingId && p.PaymentStatus == "PAID");
        if (alreadyPaid)
            throw new ApiException(400, "Đơn đặt tour này đã được thanh toán.");

        var txnRef = $"{booking.BookingCode}_{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        var payment = new Payment
        {
            BookingId = booking.Id,
            PaymentMethod = "VNPAY",
            Amount = booking.FinalAmount,
            VnpTxnRef = txnRef,
            PaymentStatus = "PENDING",
            CreatedAt = DateTime.UtcNow
        };
        _db.Payments.Add(payment);
        await _db.SaveChangesAsync();

        var vnpUrl = _config["VnPay:BaseUrl"] ?? "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
        var feUrl = ResolveFrontendBaseUrl(frontendBaseUrl);
        var returnUrl = _config["VnPay:ReturnUrl"];
        if (string.IsNullOrWhiteSpace(returnUrl))
            returnUrl = $"{feUrl}/payment/vnpay-return";

        var nowVn = DateTime.UtcNow.AddHours(7);
        var expireVn = (booking.ExpiresAt ?? DateTime.UtcNow.AddMinutes(15)).AddHours(7);

        var vnpParams = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["vnp_Version"] = "2.1.0",
            ["vnp_Command"] = "pay",
            ["vnp_TmnCode"] = TmnCode,
            ["vnp_Amount"] = ((long)(booking.FinalAmount * 100)).ToString(),
            ["vnp_CreateDate"] = nowVn.ToString("yyyyMMddHHmmss"),
            ["vnp_ExpireDate"] = expireVn.ToString("yyyyMMddHHmmss"),
            ["vnp_CurrCode"] = "VND",
            ["vnp_IpAddr"] = string.IsNullOrWhiteSpace(clientIp) ? "127.0.0.1" : clientIp,
            ["vnp_Locale"] = "vn",
            ["vnp_OrderInfo"] = $"Thanh toan tour {booking.BookingCode}",
            ["vnp_OrderType"] = "other",
            ["vnp_ReturnUrl"] = returnUrl,
            ["vnp_TxnRef"] = txnRef
        };

        var queryData = BuildQueryString(vnpParams);
        var secureHash = HmacSha512(HashSecret, queryData);

        var finalUrl = IsSimulatorMode
            ? $"{feUrl}/vnpay-sandbox?{queryData}&vnp_SecureHash={secureHash}"
            : $"{vnpUrl}?{queryData}&vnp_SecureHash={secureHash}";

        return new CreatePaymentUrlResponse(finalUrl, txnRef, IsSimulatorMode);
    }

    /// <summary>
    /// Xử lý kết quả trả về từ VNPay (Return URL & IPN). Idempotent: một giao dịch chỉ được chuyển trạng thái từ PENDING đúng 1 lần.
    /// ResultCode theo chuẩn IPN VNPay: 00 ghi nhận, 01 không tìm thấy đơn, 02 đã xử lý trước đó, 04 sai số tiền, 97 sai chữ ký, 99 lỗi khác.
    /// </summary>
    public async Task<PaymentCallbackResultDto> ProcessVnPayCallbackAsync(IDictionary<string, string> queryParams)
    {
        if (!queryParams.TryGetValue("vnp_SecureHash", out var receivedHash) || string.IsNullOrWhiteSpace(receivedHash))
            return Result(false, "Thiếu chữ ký bảo mật vnp_SecureHash.", null, null, null, null, 0, "97");

        var sorted = FilterVnpParams(queryParams);
        var signData = BuildQueryString(sorted);
        var expectedHash = HmacSha512(HashSecret, signData);

        if (!CryptographicOperations.FixedTimeEquals(
                Encoding.ASCII.GetBytes(expectedHash),
                Encoding.ASCII.GetBytes(receivedHash.Trim().ToLowerInvariant())))
            return Result(false, "Chữ ký giao dịch VNPay không hợp lệ (checksum mismatch).", null, null, null, null, 0, "97");

        var txnRef = sorted.GetValueOrDefault("vnp_TxnRef") ?? "";
        var responseCode = sorted.GetValueOrDefault("vnp_ResponseCode") ?? "99";
        var transactionStatus = sorted.GetValueOrDefault("vnp_TransactionStatus");
        var transactionNo = sorted.GetValueOrDefault("vnp_TransactionNo");
        var bankCode = sorted.GetValueOrDefault("vnp_BankCode");
        var vnpAmountRaw = sorted.GetValueOrDefault("vnp_Amount") ?? "0";
        var vnpAmount = decimal.TryParse(vnpAmountRaw, out var parsed) ? parsed / 100m : 0m;

        var payment = await _db.Payments
            .AsNoTracking()
            .Include(p => p.Booking)
            .FirstOrDefaultAsync(p => p.VnpTxnRef == txnRef);

        if (payment is null)
            return Result(false, "Không tìm thấy giao dịch tương ứng trong hệ thống.", null, null, responseCode, transactionNo, vnpAmount, "01");

        if (Math.Abs(payment.Amount - vnpAmount) > 1m)
            return Result(false, "Số tiền thanh toán không khớp với giá trị đơn hàng.", payment.Booking.BookingCode, payment.BookingId, responseCode, transactionNo, vnpAmount, "04");

        // Giao dịch đã được xử lý trước đó (F5 trang kết quả, IPN gửi lại...) -> không thay đổi gì nữa
        if (payment.PaymentStatus != "PENDING")
            return AlreadyProcessedResult(payment);

        var isSuccess = responseCode == "00" && (transactionStatus is null || transactionStatus == "00");
        DateTime? paidAt = isSuccess ? DateTime.UtcNow : null;

        await using var tx = await _db.Database.BeginTransactionAsync();

        // Chuyển trạng thái có điều kiện để chống xử lý trùng khi Return URL và IPN về cùng lúc
        var claimed = await _db.Payments
            .Where(p => p.Id == payment.Id && p.PaymentStatus == "PENDING")
            .ExecuteUpdateAsync(s => s
                .SetProperty(p => p.PaymentStatus, isSuccess ? "PAID" : "FAILED")
                .SetProperty(p => p.PaidAt, paidAt)
                .SetProperty(p => p.VnpResponseCode, responseCode)
                .SetProperty(p => p.VnpTransactionNo, transactionNo)
                .SetProperty(p => p.VnpBankCode, bankCode)
                .SetProperty(p => p.RawCallbackData, signData));

        if (claimed == 0)
        {
            await tx.RollbackAsync();
            var latest = await _db.Payments.AsNoTracking().Include(p => p.Booking).FirstAsync(p => p.Id == payment.Id);
            return AlreadyProcessedResult(latest);
        }

        if (!isSuccess)
        {
            await tx.CommitAsync();
            var errorMsg = responseCode switch
            {
                "24" => "Giao dịch bị hủy bởi khách hàng trên cổng VNPay Sandbox.",
                "51" => "Tài khoản không đủ số dư để thực hiện giao dịch.",
                "11" => "Đã hết hạn chờ thanh toán.",
                _ => $"Thanh toán không thành công (Mã lỗi VNPay: {responseCode})."
            };
            return Result(false, errorMsg, payment.Booking.BookingCode, payment.BookingId, responseCode, transactionNo, payment.Amount, "00");
        }

        // Thanh toán thành công: xác nhận đơn nếu đơn vẫn đang chờ thanh toán
        var confirmed = await _db.Bookings
            .Where(b => b.Id == payment.BookingId && b.BookingStatus == "PENDING")
            .ExecuteUpdateAsync(s => s
                .SetProperty(b => b.BookingStatus, "CONFIRMED")
                .SetProperty(b => b.ExpiresAt, (DateTime?)null));

        string message;
        var sendConfirmation = false;

        if (confirmed > 0)
        {
            message = "Thanh toán qua cổng VNPay Sandbox thành công! Đơn đặt tour của bạn đã được xác nhận.";
            sendConfirmation = true;
        }
        else
        {
            var booking = await _db.Bookings.AsNoTracking().Include(b => b.Departure).FirstAsync(b => b.Id == payment.BookingId);
            if (booking.BookingStatus == "CANCELLED")
            {
                // Tiền về sau khi đơn đã bị hủy (thường do quá hạn giữ chỗ 15 phút): thử giữ chỗ lại, nếu không được thì chuyển chờ hoàn tiền
                var reReserved = booking.Departure.DepartureDate.Date >= TimeHelper.VnToday
                                 && await ReReserveSeatsAsync(booking.DepartureId, booking.NumGuests);
                if (reReserved)
                {
                    if (booking.PromotionId.HasValue)
                    {
                        await _db.Database.ExecuteSqlInterpolatedAsync(
                            $"UPDATE promotions SET used_count = used_count + 1 WHERE id = {booking.PromotionId.Value}");
                    }

                    await _db.Bookings.Where(b => b.Id == booking.Id).ExecuteUpdateAsync(s => s
                        .SetProperty(b => b.BookingStatus, "CONFIRMED")
                        .SetProperty(b => b.RefundStatus, "NONE")
                        .SetProperty(b => b.CancelReason, (string?)null)
                        .SetProperty(b => b.CancelledAt, (DateTime?)null)
                        .SetProperty(b => b.ExpiresAt, (DateTime?)null));

                    message = "Thanh toán thành công! Đơn đã quá hạn giữ chỗ nhưng lịch khởi hành vẫn còn chỗ nên hệ thống đã giữ chỗ lại và xác nhận đơn của bạn.";
                    sendConfirmation = true;
                }
                else
                {
                    await _db.Bookings.Where(b => b.Id == booking.Id).ExecuteUpdateAsync(s => s
                        .SetProperty(b => b.RefundStatus, "PENDING_REFUND")
                        .SetProperty(b => b.CancelReason, b => (b.CancelReason ?? "") + " | Thanh toán về sau khi đơn đã bị hủy, chờ hoàn tiền."));

                    message = "Hệ thống đã nhận tiền nhưng đơn đặt tour đã bị hủy trước đó (quá hạn giữ chỗ) và lịch khởi hành không còn đủ chỗ. Đơn được chuyển sang trạng thái Chờ hoàn tiền, quản trị viên sẽ hoàn tiền cho bạn trong 3–5 ngày làm việc.";
                }
            }
            else
            {
                message = "Thanh toán thành công! Đơn đặt tour của bạn đã được xác nhận trước đó.";
            }
        }

        await tx.CommitAsync();

        if (sendConfirmation)
        {
            var bookingForEmail = await _db.Bookings.AsNoTracking()
                .Include(b => b.Departure).ThenInclude(d => d.Tour)
                .FirstAsync(b => b.Id == payment.BookingId);
            await _notifications.SendBookingConfirmationEmailAsync(bookingForEmail);
        }

        return Result(true, message, payment.Booking.BookingCode, payment.BookingId, responseCode, transactionNo, payment.Amount, "00");
    }

    /// <summary>
    /// Hoàn tất giao dịch trên trang giả lập VNPay (chỉ dùng khi chưa cấu hình TmnCode thật).
    /// Số tiền và mã giao dịch được lấy từ CSDL, không tin dữ liệu client gửi lên.
    /// </summary>
    public async Task<PaymentCallbackResultDto> CompleteSandboxPaymentAsync(string txnRef, string responseCode, string? bankCode, int userId, bool isAdmin)
    {
        if (!IsSimulatorMode)
            throw new ApiException(404, "Chức năng giả lập VNPay đã tắt vì hệ thống đang dùng cổng VNPay thật.");

        var payment = await _db.Payments.AsNoTracking().Include(p => p.Booking)
            .FirstOrDefaultAsync(p => p.VnpTxnRef == txnRef)
            ?? throw new ApiException(404, "Không tìm thấy giao dịch.");

        if (!isAdmin && payment.Booking.UserId != userId)
            throw new ApiException(403, "Bạn không có quyền hoàn tất giao dịch này.");

        var allowedCodes = new[] { "00", "24", "51", "11" };
        var code = allowedCodes.Contains(responseCode) ? responseCode : "99";

        var vnpParams = new Dictionary<string, string>
        {
            ["vnp_TxnRef"] = payment.VnpTxnRef,
            ["vnp_Amount"] = ((long)(payment.Amount * 100)).ToString(),
            ["vnp_ResponseCode"] = code,
            ["vnp_TransactionStatus"] = code == "00" ? "00" : "02",
            ["vnp_BankCode"] = string.IsNullOrWhiteSpace(bankCode) ? "NCB" : bankCode.Trim(),
            ["vnp_TransactionNo"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString()[^8..],
            ["vnp_PayDate"] = DateTime.UtcNow.AddHours(7).ToString("yyyyMMddHHmmss"),
            ["vnp_TmnCode"] = TmnCode
        };
        vnpParams["vnp_SecureHash"] = HmacSha512(HashSecret, BuildQueryString(FilterVnpParams(vnpParams)));

        return await ProcessVnPayCallbackAsync(vnpParams);
    }

    private async Task<bool> ReReserveSeatsAsync(int departureId, int numGuests)
    {
        // status được gán TRƯỚC available_seats: MySQL tính các phép gán SET từ trái sang phải
        var affected = await _db.Database.ExecuteSqlInterpolatedAsync($@"
            UPDATE departures
            SET status = CASE WHEN available_seats - {numGuests} = 0 THEN 'FULL' ELSE status END,
                available_seats = available_seats - {numGuests}
            WHERE id = {departureId}
              AND status = 'OPEN'
              AND available_seats >= {numGuests}");
        return affected > 0;
    }

    private static PaymentCallbackResultDto AlreadyProcessedResult(Payment payment)
    {
        var paid = payment.PaymentStatus == "PAID";
        var msg = paid
            ? "Giao dịch đã được ghi nhận thanh toán thành công trước đó."
            : "Giao dịch này đã được xử lý trước đó và không thành công.";
        return Result(paid, msg, payment.Booking.BookingCode, payment.BookingId, payment.VnpResponseCode, payment.VnpTransactionNo, payment.Amount, "02");
    }

    private static PaymentCallbackResultDto Result(bool success, string message, string? bookingCode, int? bookingId,
        string? responseCode, string? transactionNo, decimal amount, string resultCode) =>
        new(success, message, bookingCode, bookingId, responseCode, transactionNo, amount, resultCode);

    private string ResolveFrontendBaseUrl(string? requested)
    {
        var fallback = (_config["Frontend:BaseUrl"] ?? "http://localhost:5173").TrimEnd('/');
        if (string.IsNullOrWhiteSpace(requested)) return fallback;

        var allowed = _config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        var normalized = requested.Trim().TrimEnd('/');
        return allowed.Any(o => string.Equals(o.TrimEnd('/'), normalized, StringComparison.OrdinalIgnoreCase)) || string.Equals(normalized, fallback, StringComparison.OrdinalIgnoreCase)
            ? normalized
            : fallback;
    }

    private static SortedDictionary<string, string> FilterVnpParams(IDictionary<string, string> parameters)
    {
        var sorted = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var kv in parameters)
        {
            if (kv.Key.StartsWith("vnp_", StringComparison.OrdinalIgnoreCase) &&
                !kv.Key.Equals("vnp_SecureHash", StringComparison.OrdinalIgnoreCase) &&
                !kv.Key.Equals("vnp_SecureHashType", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(kv.Value))
            {
                sorted[kv.Key] = kv.Value;
            }
        }
        return sorted;
    }

    private static string BuildQueryString(SortedDictionary<string, string> parameters)
    {
        var sb = new StringBuilder();
        foreach (var kv in parameters)
        {
            if (sb.Length > 0) sb.Append('&');
            sb.Append(WebUtility.UrlEncode(kv.Key));
            sb.Append('=');
            sb.Append(WebUtility.UrlEncode(kv.Value));
        }
        return sb.ToString();
    }

    private static string HmacSha512(string key, string inputData)
    {
        var keyBytes = Encoding.UTF8.GetBytes(key);
        var inputBytes = Encoding.UTF8.GetBytes(inputData);
        using var hmac = new HMACSHA512(keyBytes);
        var hashBytes = hmac.ComputeHash(inputBytes);
        return Convert.ToHexString(hashBytes).ToLowerInvariant();
    }
}
