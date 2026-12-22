using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace TourBooking.Api.Models;

[Table("users")]
public class User
{
    [Column("id")]
    public int Id { get; set; }

    [Required, MaxLength(150)]
    [Column("full_name")]
    public string FullName { get; set; } = string.Empty;

    [Required, MaxLength(150)]
    [Column("email")]
    public string Email { get; set; } = string.Empty;

    [Required, MaxLength(255)]
    [Column("password_hash")]
    public string PasswordHash { get; set; } = string.Empty;

    [Required, MaxLength(20)]
    [Column("phone")]
    public string Phone { get; set; } = string.Empty;

    [MaxLength(255)]
    [Column("address")]
    public string? Address { get; set; }

    [Required, MaxLength(20)]
    [Column("role")]
    public string Role { get; set; } = "CUSTOMER"; // CUSTOMER, ADMIN

    [Column("is_active")]
    public bool IsActive { get; set; } = true;

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<Booking> Bookings { get; set; } = new List<Booking>();
    public ICollection<Review> Reviews { get; set; } = new List<Review>();
}

[Table("destinations")]
public class Destination
{
    [Column("id")]
    public int Id { get; set; }

    [Required, MaxLength(120)]
    [Column("name")]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(140)]
    [Column("slug")]
    public string Slug { get; set; } = string.Empty;

    [Required, MaxLength(50)]
    [Column("region")]
    public string Region { get; set; } = "Miền Bắc";

    [Column("description")]
    public string? Description { get; set; }

    [MaxLength(500)]
    [Column("image_url")]
    public string? ImageUrl { get; set; }

    [Column("is_active")]
    public bool IsActive { get; set; } = true;

    public ICollection<Tour> Tours { get; set; } = new List<Tour>();
}

[Table("tours")]
public class Tour
{
    [Column("id")]
    public int Id { get; set; }

    [Column("destination_id")]
    public int DestinationId { get; set; }
    public Destination Destination { get; set; } = null!;

    [Required, MaxLength(40)]
    [Column("code")]
    public string Code { get; set; } = string.Empty;

    [Required, MaxLength(255)]
    [Column("title")]
    public string Title { get; set; } = string.Empty;

    [Required, MaxLength(280)]
    [Column("slug")]
    public string Slug { get; set; } = string.Empty;

    [Column("duration_days")]
    public int DurationDays { get; set; }

    [Column("duration_nights")]
    public int DurationNights { get; set; }

    [Column("base_price", TypeName = "decimal(15,2)")]
    public decimal BasePrice { get; set; }

    [MaxLength(120)]
    [Column("departure_location")]
    public string DepartureLocation { get; set; } = "Hà Nội";

    [MaxLength(120)]
    [Column("transport")]
    public string Transport { get; set; } = "Máy bay / Xe du lịch";

    [Column("summary")]
    public string? Summary { get; set; }

    [Column("highlights")]
    public string? Highlights { get; set; }

    [Column("included_services")]
    public string? IncludedServices { get; set; }

    [Column("excluded_services")]
    public string? ExcludedServices { get; set; }

    [Column("policy")]
    public string? Policy { get; set; }

    [MaxLength(500)]
    [Column("itinerary_pdf_url")]
    public string? ItineraryPdfUrl { get; set; }

    [Column("average_rating", TypeName = "decimal(3,2)")]
    public decimal AverageRating { get; set; }

    [Column("review_count")]
    public int ReviewCount { get; set; }

    [Column("is_featured")]
    public bool IsFeatured { get; set; }

    [MaxLength(20)]
    [Column("status")]
    public string Status { get; set; } = "ACTIVE"; // ACTIVE, INACTIVE

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<TourImage> Images { get; set; } = new List<TourImage>();
    public ICollection<TourItinerary> Itineraries { get; set; } = new List<TourItinerary>();
    public ICollection<Departure> Departures { get; set; } = new List<Departure>();
    public ICollection<Review> Reviews { get; set; } = new List<Review>();
}

[Table("tour_images")]
public class TourImage
{
    [Column("id")]
    public int Id { get; set; }

    [Column("tour_id")]
    public int TourId { get; set; }
    public Tour Tour { get; set; } = null!;

    [Required, MaxLength(500)]
    [Column("image_url")]
    public string ImageUrl { get; set; } = string.Empty;

    [MaxLength(255)]
    [Column("caption")]
    public string? Caption { get; set; }

    [Column("is_primary")]
    public bool IsPrimary { get; set; }

    [Column("sort_order")]
    public int SortOrder { get; set; }
}

[Table("tour_itineraries")]
public class TourItinerary
{
    [Column("id")]
    public int Id { get; set; }

    [Column("tour_id")]
    public int TourId { get; set; }
    public Tour Tour { get; set; } = null!;

    [Column("day_number")]
    public int DayNumber { get; set; }

    [Required, MaxLength(255)]
    [Column("title")]
    public string Title { get; set; } = string.Empty;

    [Required]
    [Column("description")]
    public string Description { get; set; } = string.Empty;
}

[Table("departures")]
public class Departure
{
    [Column("id")]
    public int Id { get; set; }

    [Column("tour_id")]
    public int TourId { get; set; }
    public Tour Tour { get; set; } = null!;

    [Column("departure_date")]
    public DateTime DepartureDate { get; set; }

    [Column("return_date")]
    public DateTime ReturnDate { get; set; }

    [Column("price", TypeName = "decimal(15,2)")]
    public decimal Price { get; set; }

    [Column("max_seats")]
    public int MaxSeats { get; set; }

    [Column("available_seats")]
    public int AvailableSeats { get; set; }

    [MaxLength(20)]
    [Column("status")]
    public string Status { get; set; } = "OPEN"; // OPEN, FULL, CLOSED, CANCELLED

    public ICollection<Booking> Bookings { get; set; } = new List<Booking>();
}

[Table("promotions")]
public class Promotion
{
    [Column("id")]
    public int Id { get; set; }

    [Required, MaxLength(50)]
    [Column("code")]
    public string Code { get; set; } = string.Empty;

    [Required, MaxLength(150)]
    [Column("name")]
    public string Name { get; set; } = string.Empty;

    [Column("description")]
    public string? Description { get; set; }

    [Required, MaxLength(20)]
    [Column("discount_type")]
    public string DiscountType { get; set; } = "PERCENT"; // PERCENT, FIXED

    [Column("discount_value", TypeName = "decimal(15,2)")]
    public decimal DiscountValue { get; set; }

    [Column("max_discount_amount", TypeName = "decimal(15,2)")]
    public decimal? MaxDiscountAmount { get; set; }

    [Column("min_order_amount", TypeName = "decimal(15,2)")]
    public decimal MinOrderAmount { get; set; }

    [Column("start_date")]
    public DateTime StartDate { get; set; }

    [Column("end_date")]
    public DateTime EndDate { get; set; }

    [Column("usage_limit")]
    public int UsageLimit { get; set; } = 100;

    [Column("used_count")]
    public int UsedCount { get; set; }

    [Column("is_active")]
    public bool IsActive { get; set; } = true;
}

[Table("bookings")]
public class Booking
{
    [Column("id")]
    public int Id { get; set; }

    [Required, MaxLength(40)]
    [Column("booking_code")]
    public string BookingCode { get; set; } = string.Empty;

    [Column("user_id")]
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    [Column("departure_id")]
    public int DepartureId { get; set; }
    public Departure Departure { get; set; } = null!;

    [Column("promotion_id")]
    public int? PromotionId { get; set; }
    public Promotion? Promotion { get; set; }

    [Column("num_guests")]
    public int NumGuests { get; set; }

    [Column("unit_price", TypeName = "decimal(15,2)")]
    public decimal UnitPrice { get; set; }

    [Column("total_amount", TypeName = "decimal(15,2)")]
    public decimal TotalAmount { get; set; }

    [Column("discount_amount", TypeName = "decimal(15,2)")]
    public decimal DiscountAmount { get; set; }

    [Column("final_amount", TypeName = "decimal(15,2)")]
    public decimal FinalAmount { get; set; }

    [Required, MaxLength(150)]
    [Column("contact_name")]
    public string ContactName { get; set; } = string.Empty;

    [Required, MaxLength(20)]
    [Column("contact_phone")]
    public string ContactPhone { get; set; } = string.Empty;

    [Required, MaxLength(150)]
    [Column("contact_email")]
    public string ContactEmail { get; set; } = string.Empty;

    [Column("note")]
    public string? Note { get; set; }

    [Required, MaxLength(20)]
    [Column("booking_status")]
    public string BookingStatus { get; set; } = "PENDING"; // PENDING, CONFIRMED, CANCELLED, COMPLETED

    [Required, MaxLength(25)]
    [Column("refund_status")]
    public string RefundStatus { get; set; } = "NONE"; // NONE, PENDING_REFUND, REFUNDED

    [MaxLength(500)]
    [Column("cancel_reason")]
    public string? CancelReason { get; set; }

    [Column("cancelled_at")]
    public DateTime? CancelledAt { get; set; }

    [Column("reminder_sent")]
    public bool ReminderSent { get; set; }

    [Column("expires_at")]
    public DateTime? ExpiresAt { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<Payment> Payments { get; set; } = new List<Payment>();
}

[Table("payments")]
public class Payment
{
    [Column("id")]
    public int Id { get; set; }

    [Column("booking_id")]
    public int BookingId { get; set; }
    public Booking Booking { get; set; } = null!;

    [Required, MaxLength(30)]
    [Column("payment_method")]
    public string PaymentMethod { get; set; } = "VNPAY";

    [Column("amount", TypeName = "decimal(15,2)")]
    public decimal Amount { get; set; }

    [Required, MaxLength(60)]
    [Column("vnp_txn_ref")]
    public string VnpTxnRef { get; set; } = string.Empty;

    [MaxLength(60)]
    [Column("vnp_transaction_no")]
    public string? VnpTransactionNo { get; set; }

    [MaxLength(30)]
    [Column("vnp_bank_code")]
    public string? VnpBankCode { get; set; }

    [MaxLength(20)]
    [Column("vnp_response_code")]
    public string? VnpResponseCode { get; set; }

    [Required, MaxLength(20)]
    [Column("payment_status")]
    public string PaymentStatus { get; set; } = "PENDING"; // PENDING, PAID, FAILED

    [Column("paid_at")]
    public DateTime? PaidAt { get; set; }

    [Column("raw_callback_data")]
    public string? RawCallbackData { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[Table("reviews")]
public class Review
{
    [Column("id")]
    public int Id { get; set; }

    [Column("tour_id")]
    public int TourId { get; set; }
    public Tour Tour { get; set; } = null!;

    [Column("user_id")]
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    [Column("booking_id")]
    public int? BookingId { get; set; }
    public Booking? Booking { get; set; }

    [Column("rating")]
    public int Rating { get; set; }

    [Column("comment")]
    public string? Comment { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[Table("chat_sessions")]
public class ChatSession
{
    [Key, MaxLength(64)]
    [Column("id")]
    public string Id { get; set; } = Guid.NewGuid().ToString("N");

    [Column("user_id")]
    public int? UserId { get; set; }

    [MaxLength(120)]
    [Column("destination_slot")]
    public string? DestinationSlot { get; set; }

    [Column("min_budget_slot", TypeName = "decimal(15,2)")]
    public decimal? MinBudgetSlot { get; set; }

    [Column("max_budget_slot", TypeName = "decimal(15,2)")]
    public decimal? MaxBudgetSlot { get; set; }

    [Column("month_slot")]
    public int? MonthSlot { get; set; }

    [Column("duration_days_slot")]
    public int? DurationDaysSlot { get; set; }

    [Column("guests_slot")]
    public int? GuestsSlot { get; set; }

    [MaxLength(50)]
    [Column("last_intent")]
    public string? LastIntent { get; set; }

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<ChatMessage> Messages { get; set; } = new List<ChatMessage>();
}

[Table("chat_messages")]
public class ChatMessage
{
    [Column("id")]
    public int Id { get; set; }

    [Required, MaxLength(64)]
    [Column("session_id")]
    public string SessionId { get; set; } = string.Empty;
    public ChatSession Session { get; set; } = null!;

    [Required, MaxLength(10)]
    [Column("sender")]
    public string Sender { get; set; } = "USER"; // USER, BOT

    [Required]
    [Column("message")]
    public string Message { get; set; } = string.Empty;

    [MaxLength(50)]
    [Column("detected_intent")]
    public string? DetectedIntent { get; set; }

    [Column("extracted_entities_json")]
    public string? ExtractedEntitiesJson { get; set; }

    [MaxLength(500)]
    [Column("recommended_tour_ids_json")]
    public string? RecommendedTourIdsJson { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
