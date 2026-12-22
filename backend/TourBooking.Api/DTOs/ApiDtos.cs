using System.ComponentModel.DataAnnotations;

namespace TourBooking.Api.DTOs;

// ==================== AUTH ====================
public record RegisterRequest(
    [Required, MaxLength(150)] string FullName,
    [Required, EmailAddress, MaxLength(150)] string Email,
    [Required, MinLength(6, ErrorMessage = "Mật khẩu tối thiểu 6 ký tự."), MaxLength(100)] string Password,
    [Required, MaxLength(20), RegularExpression(@"^(0|\+84)\d{9}$", ErrorMessage = "Số điện thoại không hợp lệ (VD: 0912345678).")] string Phone,
    [MaxLength(255)] string? Address
);

public record UpdateProfileRequest(
    [Required, MaxLength(150)] string FullName,
    [Required, MaxLength(20), RegularExpression(@"^(0|\+84)\d{9}$", ErrorMessage = "Số điện thoại không hợp lệ (VD: 0912345678).")] string Phone,
    [MaxLength(255)] string? Address
);

public record ChangePasswordRequest(
    [Required] string CurrentPassword,
    [Required, MinLength(6, ErrorMessage = "Mật khẩu mới tối thiểu 6 ký tự."), MaxLength(100)] string NewPassword
);

public record ForgotPasswordRequest([Required, EmailAddress] string Email);

public record ResetPasswordRequest(
    [Required] string Token,
    [Required, MinLength(6, ErrorMessage = "Mật khẩu mới tối thiểu 6 ký tự."), MaxLength(100)] string NewPassword
);

public record LoginRequest(
    [Required, EmailAddress] string Email,
    [Required] string Password
);

public record AuthResponse(
    string Token,
    UserDto User
);

public record UserDto(
    int Id,
    string FullName,
    string Email,
    string Phone,
    string? Address,
    string Role,
    bool IsActive,
    DateTime CreatedAt
);

public record UpdateUserRoleRequest(
    [Required] string Role,
    bool IsActive
);

// ==================== DESTINATIONS ====================
public record DestinationDto(
    int Id,
    string Name,
    string Slug,
    string Region,
    string? Description,
    string? ImageUrl,
    bool IsActive,
    int TourCount
);

public record DestinationUpsertRequest(
    [Required, MaxLength(120)] string Name,
    [Required, MaxLength(50)] string Region,
    string? Description,
    string? ImageUrl,
    bool IsActive = true
);

// ==================== TOURS & DEPARTURES ====================
public record TourListItemDto(
    int Id,
    string Code,
    string Title,
    string Slug,
    int DestinationId,
    string DestinationName,
    string Region,
    int DurationDays,
    int DurationNights,
    decimal BasePrice,
    string DepartureLocation,
    string Transport,
    string? PrimaryImageUrl,
    string? ItineraryPdfUrl,
    decimal AverageRating,
    int ReviewCount,
    bool IsFeatured,
    string Status,
    DateTime? NextDepartureDate,
    DateTime? NextReturnDate,
    decimal? MinDeparturePrice,
    int TotalAvailableSeats,
    int TotalMaxSeats,
    int DepartureCount
);

public record TourImageDto(int Id, string ImageUrl, string? Caption, bool IsPrimary, int SortOrder);
public record TourItineraryDto(int Id, int DayNumber, string Title, string Description);
public record DepartureDto(
    int Id,
    int TourId,
    DateTime DepartureDate,
    DateTime ReturnDate,
    decimal Price,
    int MaxSeats,
    int AvailableSeats,
    string Status
);

public record ReviewDto(
    int Id,
    int TourId,
    int UserId,
    string UserName,
    int Rating,
    string? Comment,
    DateTime CreatedAt
);

public record TourDetailDto(
    int Id,
    string Code,
    string Title,
    string Slug,
    int DestinationId,
    string DestinationName,
    string Region,
    int DurationDays,
    int DurationNights,
    decimal BasePrice,
    string DepartureLocation,
    string Transport,
    string? Summary,
    string? Highlights,
    string? IncludedServices,
    string? ExcludedServices,
    string? Policy,
    string? ItineraryPdfUrl,
    decimal AverageRating,
    int ReviewCount,
    bool IsFeatured,
    string Status,
    List<TourImageDto> Images,
    List<TourItineraryDto> Itineraries,
    List<DepartureDto> Departures,
    List<ReviewDto> Reviews
);

public record TourItineraryInput(
    [Range(1, 60)] int DayNumber,
    [Required, MaxLength(255)] string Title,
    [Required] string Description);

public record InitialDepartureInput(
    [Required] DateTime DepartureDate,
    [Required] DateTime ReturnDate,
    [Range(1, 1_000_000_000, ErrorMessage = "Giá lịch khởi hành phải lớn hơn 0.")] decimal Price,
    [Range(1, 500, ErrorMessage = "Tổng số chỗ phải từ 1 đến 500.")] int MaxSeats,
    int? AvailableSeats,
    string? Status = "OPEN"
);

public record TourUpsertRequest(
    [Required] int DestinationId,
    [Required, MaxLength(40)] string Code,
    [Required, MaxLength(255)] string Title,
    [Range(1, 60, ErrorMessage = "Số ngày phải từ 1 đến 60.")] int DurationDays,
    [Range(0, 60, ErrorMessage = "Số đêm phải từ 0 đến 60.")] int DurationNights,
    [Range(1, 1_000_000_000, ErrorMessage = "Giá cơ bản phải lớn hơn 0.")] decimal BasePrice,
    [MaxLength(120)] string? DepartureLocation,
    [MaxLength(120)] string? Transport,
    string? Summary,
    string? Highlights,
    string? IncludedServices,
    string? ExcludedServices,
    string? Policy,
    string? ItineraryPdfUrl,
    bool IsFeatured,
    string? Status,
    List<TourItineraryInput>? Itineraries,
    InitialDepartureInput? InitialDeparture = null
);

public record DepartureUpsertRequest(
    [Required] int TourId,
    [Required] DateTime DepartureDate,
    [Required] DateTime ReturnDate,
    [Range(1, 1_000_000_000, ErrorMessage = "Giá lịch khởi hành phải lớn hơn 0.")] decimal Price,
    [Range(1, 500, ErrorMessage = "Tổng số chỗ phải từ 1 đến 500.")] int MaxSeats,
    int? AvailableSeats,
    string? Status = "OPEN"
);

// ==================== PROMOTIONS ====================
public record PromotionDto(
    int Id,
    string Code,
    string Name,
    string? Description,
    string DiscountType,
    decimal DiscountValue,
    decimal? MaxDiscountAmount,
    decimal MinOrderAmount,
    DateTime StartDate,
    DateTime EndDate,
    int UsageLimit,
    int UsedCount,
    bool IsActive
);

public record PromotionUpsertRequest(
    [Required, MaxLength(50), RegularExpression("^[A-Za-z0-9_-]+$", ErrorMessage = "Mã khuyến mãi chỉ gồm chữ, số, dấu - hoặc _.")] string Code,
    [Required, MaxLength(150)] string Name,
    string? Description,
    [Required] string DiscountType,
    decimal DiscountValue,
    decimal? MaxDiscountAmount,
    decimal MinOrderAmount,
    [Required] DateTime StartDate,
    [Required] DateTime EndDate,
    int UsageLimit,
    bool IsActive = true
);

public record ValidatePromotionResponse(
    bool IsValid,
    string Message,
    decimal DiscountAmount,
    decimal FinalAmount,
    PromotionDto? Promotion
);

// ==================== BOOKINGS & PAYMENTS ====================
public record CreateBookingRequest(
    [Required] int DepartureId,
    [Range(1, 50)] int NumGuests,
    string? PromotionCode,
    [Required, MaxLength(150)] string ContactName,
    [Required, MaxLength(20), RegularExpression(@"^(0|\+84)\d{9}$", ErrorMessage = "Số điện thoại không hợp lệ (VD: 0912345678).")] string ContactPhone,
    [Required, EmailAddress, MaxLength(150)] string ContactEmail,
    [MaxLength(1000)] string? Note
);

public record PaymentSummaryDto(
    int Id,
    string PaymentMethod,
    decimal Amount,
    string VnpTxnRef,
    string? VnpTransactionNo,
    string? VnpBankCode,
    string? VnpResponseCode,
    string PaymentStatus,
    DateTime? PaidAt
);

public record BookingDto(
    int Id,
    string BookingCode,
    int UserId,
    string UserName,
    int DepartureId,
    int TourId,
    string TourTitle,
    string TourSlug,
    string DestinationName,
    string? TourImageUrl,
    string? ItineraryPdfUrl,
    DateTime DepartureDate,
    DateTime ReturnDate,
    int NumGuests,
    decimal UnitPrice,
    decimal TotalAmount,
    decimal DiscountAmount,
    decimal FinalAmount,
    string ContactName,
    string ContactPhone,
    string ContactEmail,
    string? Note,
    string BookingStatus,
    string RefundStatus,
    string? CancelReason,
    DateTime? CancelledAt,
    DateTime? ExpiresAt,
    DateTime CreatedAt,
    PaymentSummaryDto? LatestPayment,
    bool IsPaid = false,
    bool CanReview = false
);

public record CancelBookingRequest([MaxLength(300)] string? Reason);
public record UpdateRefundStatusRequest([Required] string RefundStatus);
public record UpdatePaymentStatusRequest([Required] string PaymentStatus);

public record CreatePaymentUrlResponse(
    string PaymentUrl,
    string VnpTxnRef,
    bool IsLocalSandboxSimulator
);

public record PaymentCallbackResultDto(
    bool Success,
    string Message,
    string? BookingCode,
    int? BookingId,
    string? VnpResponseCode,
    string? VnpTransactionNo,
    decimal Amount,
    string ResultCode = "00"
);

public record SandboxCompleteRequest(
    [Required, MaxLength(60)] string VnpTxnRef,
    [Required, MaxLength(5)] string ResponseCode,
    [MaxLength(30)] string? BankCode
);

// ==================== REVIEWS ====================
public record CreateReviewRequest(
    int TourId,
    int? BookingId,
    [Range(1, 5)] int Rating,
    [MaxLength(1000)] string? Comment
);

// ==================== REPORTS ====================
public record MonthlyStatDto(string Month, int BookingsCount, decimal Revenue);
public record TopTourStatDto(int TourId, string TourTitle, string DestinationName, int BookingsCount, int TotalGuests, decimal Revenue);

public record DashboardReportDto(
    decimal TotalRevenue,
    int TotalBookings,
    int ConfirmedBookings,
    int PendingBookings,
    int CancelledBookings,
    int PendingRefunds,
    int TotalCustomers,
    int ActiveTours,
    List<MonthlyStatDto> MonthlyStats,
    List<TopTourStatDto> TopTours,
    int ConfirmedUnpaidBookings = 0,
    decimal PendingRefundAmount = 0
);

// ==================== CHATBOT ====================
public record ChatHistoryMessageDto(int Id, string Sender, string Message, string? DetectedIntent, DateTime CreatedAt);

public record ChatRequest(
    [MaxLength(64)] string? SessionId,
    [Required, MaxLength(500)] string Message,
    bool ResetContext = false
);

public record ChatbotTourCardDto(
    int TourId,
    string Title,
    string Slug,
    string DestinationName,
    int DurationDays,
    int DurationNights,
    string? ImageUrl,
    int? NextDepartureId,
    DateTime? NextDepartureDate,
    decimal Price,
    int AvailableSeats,
    decimal AverageRating
);

public record ChatbotEntitiesDto(
    string? Destination,
    decimal? MinBudget,
    decimal? MaxBudget,
    int? Month,
    int? DurationDays,
    int? Guests
);

public record ChatResponse(
    string SessionId,
    string Reply,
    string DetectedIntent,
    ChatbotEntitiesDto ExtractedEntities,
    List<ChatbotTourCardDto> RecommendedTours,
    List<string> QuickReplies
);
