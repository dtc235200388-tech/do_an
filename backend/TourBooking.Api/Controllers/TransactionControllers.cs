using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TourBooking.Api.DTOs;
using TourBooking.Api.Services;

namespace TourBooking.Api.Controllers;

[ApiController]
[Route("api/promotions")]
public class PromotionsController : ControllerBase
{
    private readonly BookingService _bookings;

    public PromotionsController(BookingService bookings) => _bookings = bookings;

    [HttpGet]
    public async Task<ActionResult<List<PromotionDto>>> GetAll([FromQuery] bool activeOnly = false)
    {
        var onlyActive = activeOnly || !User.IsInRole("ADMIN");
        return Ok(await _bookings.GetPromotionsAsync(onlyActive));
    }

    [HttpGet("validate")]
    public async Task<ActionResult<ValidatePromotionResponse>> Validate([FromQuery] string code, [FromQuery] decimal orderAmount)
        => Ok(await _bookings.ValidatePromotionAsync(code, orderAmount));

    [Authorize(Roles = "ADMIN")]
    [HttpPost]
    public async Task<ActionResult<PromotionDto>> Create([FromBody] PromotionUpsertRequest req)
        => Ok(await _bookings.CreatePromotionAsync(req));

    [Authorize(Roles = "ADMIN")]
    [HttpPut("{id:int}")]
    public async Task<ActionResult<PromotionDto>> Update(int id, [FromBody] PromotionUpsertRequest req)
        => Ok(await _bookings.UpdatePromotionAsync(id, req));

    [Authorize(Roles = "ADMIN")]
    [HttpDelete("{id:int}")]
    public async Task<ActionResult<object>> Delete(int id)
    {
        var message = await _bookings.DeletePromotionAsync(id);
        return Ok(new { message });
    }
}

[ApiController]
[Route("api/bookings")]
[Authorize]
public class BookingsController : ControllerBase
{
    private readonly BookingService _bookings;

    public BookingsController(BookingService bookings) => _bookings = bookings;

    [HttpPost]
    public async Task<ActionResult<BookingDto>> Create([FromBody] CreateBookingRequest req)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return Ok(await _bookings.CreateBookingAsync(userId, req));
    }

    [HttpGet("my")]
    public async Task<ActionResult<List<BookingDto>>> GetMyBookings()
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return Ok(await _bookings.GetMyBookingsAsync(userId));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<BookingDto>> GetById(int id)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return Ok(await _bookings.GetBookingByIdAsync(id, userId, User.IsInRole("ADMIN")));
    }

    [HttpPost("{id:int}/cancel")]
    public async Task<ActionResult<BookingDto>> Cancel(int id, [FromBody] CancelBookingRequest? req)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return Ok(await _bookings.CancelBookingAsync(id, userId, User.IsInRole("ADMIN"), req?.Reason));
    }

    [Authorize(Roles = "ADMIN")]
    [HttpGet]
    public async Task<ActionResult<List<BookingDto>>> GetAll([FromQuery] string? status, [FromQuery] string? refundStatus, [FromQuery] string? keyword)
        => Ok(await _bookings.GetAllBookingsAsync(status, refundStatus, keyword));

    [Authorize(Roles = "ADMIN")]
    [HttpPost("{id:int}/confirm")]
    public async Task<ActionResult<BookingDto>> Confirm(int id)
        => Ok(await _bookings.ConfirmBookingAsync(id));

    [Authorize(Roles = "ADMIN")]
    [HttpPut("{id:int}/refund-status")]
    public async Task<ActionResult<BookingDto>> UpdateRefundStatus(int id, [FromBody] UpdateRefundStatusRequest req)
        => Ok(await _bookings.UpdateRefundStatusAsync(id, req.RefundStatus));

    [Authorize(Roles = "ADMIN")]
    [HttpPut("{id:int}/payment-status")]
    public async Task<ActionResult<BookingDto>> UpdatePaymentStatus(int id, [FromBody] UpdatePaymentStatusRequest req)
        => Ok(await _bookings.UpdatePaymentStatusByAdminAsync(id, req.PaymentStatus));
}

[ApiController]
[Route("api/payments")]
public class PaymentsController : ControllerBase
{
    private readonly PaymentService _payments;

    public PaymentsController(PaymentService payments) => _payments = payments;

    [Authorize]
    [HttpPost("vnpay/create/{bookingId:int}")]
    public async Task<ActionResult<CreatePaymentUrlResponse>> CreateVnPayUrl(int bookingId, [FromQuery] string? frontendBaseUrl)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var clientIp = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1";
        var origin = string.IsNullOrWhiteSpace(frontendBaseUrl) ? Request.Headers.Origin.FirstOrDefault() : frontendBaseUrl;
        return Ok(await _payments.CreateVnPayUrlAsync(bookingId, userId, User.IsInRole("ADMIN"), clientIp, origin));
    }

    [HttpGet("vnpay/return")]
    public async Task<ActionResult<PaymentCallbackResultDto>> VnPayReturn()
    {
        var dict = Request.Query.ToDictionary(k => k.Key, v => v.Value.ToString());
        return Ok(await _payments.ProcessVnPayCallbackAsync(dict));
    }

    [HttpGet("vnpay/ipn")]
    public async Task<IActionResult> VnPayIpn()
    {
        try
        {
            var dict = Request.Query.ToDictionary(k => k.Key, v => v.Value.ToString());
            var result = await _payments.ProcessVnPayCallbackAsync(dict);
            var message = result.ResultCode switch
            {
                "00" => "Confirm Success",
                "01" => "Order not found",
                "02" => "Order already confirmed",
                "04" => "Invalid amount",
                "97" => "Invalid signature",
                _ => "Unknown error"
            };
            return IpnResponse(result.ResultCode, message);
        }
        catch (Exception)
        {
            return IpnResponse("99", "Unknown error");
        }
    }

    // VNPay yêu cầu đúng tên trường "RspCode"/"Message" (PascalCase), không theo camelCase mặc định của ASP.NET
    private static JsonResult IpnResponse(string rspCode, string message) =>
        new(new { RspCode = rspCode, Message = message }, new JsonSerializerOptions { PropertyNamingPolicy = null });

    /// <summary>
    /// Hoàn tất giao dịch trên trang giả lập VNPay Sandbox (chỉ bật khi chưa cấu hình TmnCode thật).
    /// Bắt buộc đăng nhập và là chủ đơn; số tiền lấy từ CSDL, không tin dữ liệu client.
    /// </summary>
    [Authorize]
    [HttpPost("vnpay/sandbox-complete")]
    public async Task<ActionResult<PaymentCallbackResultDto>> SandboxComplete([FromBody] SandboxCompleteRequest req)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return Ok(await _payments.CompleteSandboxPaymentAsync(req.VnpTxnRef, req.ResponseCode, req.BankCode, userId, User.IsInRole("ADMIN")));
    }
}

[ApiController]
[Route("api/reports")]
[Authorize(Roles = "ADMIN")]
public class ReportsController : ControllerBase
{
    private readonly ReportService _reports;

    public ReportsController(ReportService reports) => _reports = reports;

    [HttpGet("dashboard")]
    public async Task<ActionResult<DashboardReportDto>> GetDashboard([FromQuery] DateTime? fromDate, [FromQuery] DateTime? toDate)
        => Ok(await _reports.GetDashboardReportAsync(fromDate, toDate));

    [HttpGet("export-csv")]
    public async Task<IActionResult> ExportCsv([FromQuery] DateTime? fromDate, [FromQuery] DateTime? toDate)
    {
        var bytes = await _reports.ExportBookingsCsvAsync(fromDate, toDate);
        return File(bytes, "text/csv; charset=utf-8", $"bao-cao-dat-tour-{TimeHelper.VnNow:yyyyMMdd}.csv");
    }
}

[ApiController]
[Route("api/chatbot")]
public class ChatbotController : ControllerBase
{
    private readonly ChatbotService _chatbot;

    public ChatbotController(ChatbotService chatbot) => _chatbot = chatbot;

    [HttpPost("message")]
    public async Task<ActionResult<ChatResponse>> SendMessage([FromBody] ChatRequest req)
    {
        int? userId = null;
        var claim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (int.TryParse(claim, out var uid)) userId = uid;
        return Ok(await _chatbot.ProcessMessageAsync(req, userId));
    }

    [HttpGet("history/{sessionId}")]
    public async Task<ActionResult<List<ChatHistoryMessageDto>>> GetHistory(string sessionId)
    {
        int? userId = int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var uid) ? uid : null;
        return Ok(await _chatbot.GetHistoryAsync(sessionId, userId));
    }
}
