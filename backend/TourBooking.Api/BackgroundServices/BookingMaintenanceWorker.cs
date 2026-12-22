using Microsoft.EntityFrameworkCore;
using TourBooking.Api.Data;
using TourBooking.Api.Services;

namespace TourBooking.Api.BackgroundServices;

/// <summary>
/// Background Worker chạy định kỳ:
/// 1) Tự động hủy đơn PENDING quá hạn 15 phút và giải phóng chỗ trống.
/// 2) Gửi email nhắc lịch khởi hành trước 1–2 ngày cho khách đã xác nhận.
/// 3) Chuyển đơn đã xác nhận sang COMPLETED khi chuyến đi đã kết thúc.
/// </summary>
public class BookingMaintenanceWorker : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly ILogger<BookingMaintenanceWorker> _logger;

    public BookingMaintenanceWorker(IServiceProvider services, ILogger<BookingMaintenanceWorker> logger)
    {
        _services = services;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _services.CreateScope();
                var bookingService = scope.ServiceProvider.GetRequiredService<BookingService>();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var notificationService = scope.ServiceProvider.GetRequiredService<NotificationService>();

                // 1. Release expired PENDING bookings
                var released = await bookingService.ReleaseExpiredPendingBookingsAsync();
                if (released > 0)
                    _logger.LogInformation("Released {Count} expired pending bookings.", released);

                // 2. Send departure reminders for CONFIRMED bookings departing within 48 hours
                var today = TimeHelper.VnToday;
                var threshold = today.AddDays(2);
                var upcoming = await db.Bookings
                    .Include(b => b.Departure).ThenInclude(d => d.Tour)
                    .Where(b => b.BookingStatus == "CONFIRMED"
                                && !b.ReminderSent
                                && b.Departure.DepartureDate.Date >= today
                                && b.Departure.DepartureDate.Date <= threshold)
                    .ToListAsync(stoppingToken);

                foreach (var booking in upcoming)
                {
                    await notificationService.SendDepartureReminderEmailAsync(booking);
                    booking.ReminderSent = true;
                }

                if (upcoming.Count > 0)
                {
                    await db.SaveChangesAsync(stoppingToken);
                    _logger.LogInformation("Sent departure reminders for {Count} bookings.", upcoming.Count);
                }

                // 3. Mark finished trips as COMPLETED (cho phép khách đánh giá tour)
                var completed = await bookingService.CompleteFinishedBookingsAsync();
                if (completed > 0)
                    _logger.LogInformation("Marked {Count} bookings as COMPLETED.", completed);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during BookingMaintenanceWorker cycle.");
            }

            await Task.Delay(TimeSpan.FromMinutes(5), stoppingToken);
        }
    }
}
