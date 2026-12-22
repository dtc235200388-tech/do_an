namespace TourBooking.Api.Services;

/// <summary>
/// Quy ước thời gian: các mốc kỹ thuật (CreatedAt, ExpiresAt, PaidAt...) lưu UTC;
/// các ngày nghiệp vụ theo lịch (ngày khởi hành, ngày hiệu lực khuyến mãi) dùng giờ Việt Nam (UTC+7).
/// </summary>
public static class TimeHelper
{
    public static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    /// <summary>Thời điểm hiện tại theo giờ Việt Nam.</summary>
    public static DateTime VnNow => DateTime.UtcNow + VietnamOffset;

    /// <summary>Ngày hôm nay theo giờ Việt Nam.</summary>
    public static DateTime VnToday => VnNow.Date;

    /// <summary>Quy đổi một mốc UTC sang giờ Việt Nam.</summary>
    public static DateTime ToVn(DateTime utc) => utc + VietnamOffset;

    /// <summary>Đầu ngày (00:00 giờ VN) của một ngày lịch, quy đổi ra UTC.</summary>
    public static DateTime VnDayStartUtc(DateTime vnDate) => vnDate.Date - VietnamOffset;
}
