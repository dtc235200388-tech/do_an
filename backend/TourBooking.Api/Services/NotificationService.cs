using System.Net;
using System.Net.Mail;
using System.Threading.Channels;
using TourBooking.Api.Models;

namespace TourBooking.Api.Services;

public record EmailMessage(string To, string Subject, string HtmlBody);

/// <summary>Hàng đợi email dùng chung (singleton): API chỉ đưa email vào hàng đợi, không phải chờ máy chủ SMTP.</summary>
public class EmailQueue
{
    private readonly Channel<EmailMessage> _channel = Channel.CreateBounded<EmailMessage>(new BoundedChannelOptions(1000)
    {
        FullMode = BoundedChannelFullMode.DropOldest
    });

    public bool TryEnqueue(EmailMessage message) => _channel.Writer.TryWrite(message);

    public IAsyncEnumerable<EmailMessage> ReadAllAsync(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
}

public class NotificationService
{
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<NotificationService> _logger;
    private readonly EmailQueue _queue;

    public NotificationService(IWebHostEnvironment env, ILogger<NotificationService> logger, EmailQueue queue)
    {
        _env = env;
        _logger = logger;
        _queue = queue;
    }

    private static string E(string? value) => WebUtility.HtmlEncode(value ?? string.Empty);

    public Task SendBookingConfirmationEmailAsync(Booking booking)
    {
        var tourTitle = booking.Departure?.Tour?.Title ?? $"Lịch khởi hành #{booking.DepartureId}";
        var depDate = booking.Departure?.DepartureDate.ToString("dd/MM/yyyy") ?? "";
        var subject = $"[VietTravel] Xác nhận đặt tour thành công - Mã đơn {booking.BookingCode}";
        var body = $@"
            <div style='font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #e5e7eb;border-radius:8px;padding:24px'>
                <h2 style='color:#0284c7'>Xác nhận đặt tour thành công</h2>
                <p>Xin chào <strong>{E(booking.ContactName)}</strong>,</p>
                <p>Đơn đặt tour của bạn đã được xác nhận với thông tin chi tiết:</p>
                <ul>
                    <li><strong>Mã đơn:</strong> {E(booking.BookingCode)}</li>
                    <li><strong>Tour:</strong> {E(tourTitle)}</li>
                    <li><strong>Ngày khởi hành:</strong> {depDate}</li>
                    <li><strong>Số lượng khách:</strong> {booking.NumGuests} người</li>
                    <li><strong>Tổng thanh toán:</strong> {booking.FinalAmount:N0} VNĐ</li>
                </ul>
                <p>Cảm ơn bạn đã tin tưởng dịch vụ của chúng tôi. Chúc bạn có chuyến đi thật nhiều niềm vui!</p>
            </div>";

        return QueueEmailAsync(booking.ContactEmail, subject, body);
    }

    public Task SendBookingCancellationEmailAsync(Booking booking)
    {
        var refundText = booking.RefundStatus switch
        {
            "PENDING_REFUND" => "Đơn đã thanh toán và đang ở trạng thái <strong>Chờ hoàn tiền</strong>. Quản trị viên sẽ liên hệ hoàn tiền cho bạn trong 3–5 ngày làm việc.",
            "REFUNDED" => "Khoản thanh toán của đơn đã được hoàn tiền.",
            _ => "Đơn chưa phát sinh thanh toán nên không cần xử lý hoàn tiền."
        };

        var subject = $"[VietTravel] Thông báo hủy đơn đặt tour - Mã đơn {booking.BookingCode}";
        var body = $@"
            <div style='font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #e5e7eb;border-radius:8px;padding:24px'>
                <h2 style='color:#dc2626'>Thông báo hủy đơn đặt tour</h2>
                <p>Xin chào <strong>{E(booking.ContactName)}</strong>,</p>
                <p>Đơn đặt tour <strong>{E(booking.BookingCode)}</strong> đã được hủy và hệ thống đã giải phóng {booking.NumGuests} chỗ.</p>
                <p><strong>Lý do:</strong> {E(booking.CancelReason)}</p>
                <p>{refundText}</p>
            </div>";

        return QueueEmailAsync(booking.ContactEmail, subject, body);
    }

    public Task SendDepartureReminderEmailAsync(Booking booking)
    {
        var tourTitle = booking.Departure?.Tour?.Title ?? "Tour du lịch";
        var depDate = booking.Departure?.DepartureDate.ToString("dd/MM/yyyy") ?? "";
        var subject = $"[VietTravel] Nhắc lịch khởi hành tour ngày {depDate} - Mã {booking.BookingCode}";
        var body = $@"
            <div style='font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #e5e7eb;border-radius:8px;padding:24px'>
                <h2 style='color:#059669'>Nhắc lịch khởi hành sắp tới</h2>
                <p>Xin chào <strong>{E(booking.ContactName)}</strong>,</p>
                <p>Chuyến du lịch <strong>{E(tourTitle)}</strong> của bạn (Mã đơn: <strong>{E(booking.BookingCode)}</strong>) sẽ khởi hành vào ngày <strong>{depDate}</strong>.</p>
                <p>Vui lòng chuẩn bị giấy tờ tùy thân (CCCD/Hộ chiếu) và có mặt trước giờ khởi hành 30 phút.</p>
            </div>";

        return QueueEmailAsync(booking.ContactEmail, subject, body);
    }

    public Task SendPasswordResetEmailAsync(string toEmail, string fullName, string resetLink)
    {
        var subject = "[VietTravel] Hướng dẫn đặt lại mật khẩu";
        var body = $@"
            <div style='font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #e5e7eb;border-radius:8px;padding:24px'>
                <h2 style='color:#0284c7'>Đặt lại mật khẩu</h2>
                <p>Xin chào <strong>{E(fullName)}</strong>,</p>
                <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Bấm vào liên kết dưới đây (hiệu lực 30 phút):</p>
                <p><a href='{E(resetLink)}' style='display:inline-block;padding:10px 18px;background:#0284c7;color:#fff;border-radius:8px;text-decoration:none'>Đặt lại mật khẩu</a></p>
                <p style='font-size:12px;color:#64748b'>Nếu bạn không yêu cầu, hãy bỏ qua email này. Liên kết: {E(resetLink)}</p>
            </div>";

        return QueueEmailAsync(toEmail, subject, body);
    }

    private async Task QueueEmailAsync(string toEmail, string subject, string htmlBody)
    {
        // Luôn ghi bản sao email ra thư mục logs/emails để demo & kiểm thử offline
        try
        {
            var logDir = Path.Combine(_env.ContentRootPath, "logs", "emails");
            Directory.CreateDirectory(logDir);
            var safeFile = $"{DateTime.UtcNow:yyyyMMdd_HHmmss}_{Guid.NewGuid():N}.html";
            await File.WriteAllTextAsync(Path.Combine(logDir, safeFile), $"<!-- To: {E(toEmail)} | Subject: {E(subject)} -->\n{htmlBody}");
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Unable to write local email audit log.");
        }

        if (!_queue.TryEnqueue(new EmailMessage(toEmail, subject, htmlBody)))
            _logger.LogWarning("Email queue is full, dropped email to {To}", toEmail);
    }
}

/// <summary>Worker nền đọc hàng đợi và gửi email qua SMTP (nếu đã cấu hình), không chặn request của người dùng.</summary>
public class EmailSenderWorker : BackgroundService
{
    private readonly EmailQueue _queue;
    private readonly IConfiguration _config;
    private readonly ILogger<EmailSenderWorker> _logger;

    public EmailSenderWorker(EmailQueue queue, IConfiguration config, ILogger<EmailSenderWorker> logger)
    {
        _queue = queue;
        _config = config;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var message in _queue.ReadAllAsync(stoppingToken))
        {
            var host = _config["Smtp:Host"];
            var user = _config["Smtp:Username"];
            var pass = _config["Smtp:Password"];
            var from = _config["Smtp:From"] ?? user ?? "noreply@viettravel.local";
            var port = int.TryParse(_config["Smtp:Port"], out var p) ? p : 587;

            if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(pass))
            {
                _logger.LogInformation("[Email Simulated] To={To} | Subject={Subject}", message.To, message.Subject);
                continue;
            }

            try
            {
                using var client = new SmtpClient(host, port)
                {
                    EnableSsl = true,
                    Credentials = new NetworkCredential(user, pass)
                };
                using var mail = new MailMessage(from, message.To, message.Subject, message.HtmlBody) { IsBodyHtml = true };
                await client.SendMailAsync(mail, stoppingToken);
                _logger.LogInformation("[Email Sent] To={To} | Subject={Subject}", message.To, message.Subject);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to send SMTP email to {To}", message.To);
            }
        }
    }
}
