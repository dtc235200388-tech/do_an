using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using TourBooking.Api.Data;
using TourBooking.Api.DTOs;
using TourBooking.Api.Models;

namespace TourBooking.Api.Services;

/// <summary>
/// Dịch vụ Chatbot tư vấn tour tích hợp trực tiếp trong Web API (PI 2.2, 3.3, 4.2).
/// Không phụ thuộc dịch vụ AI bên ngoài: nhận diện ý định + trích xuất thông số theo từ khóa/regex/kịch bản
/// và truy vấn dữ liệu tour thật (lịch khởi hành, số chỗ còn lại, giá) trong MySQL.
/// </summary>
public class ChatbotService
{
    private readonly AppDbContext _db;

    private static readonly Dictionary<string, string[]> DestinationAliases = new(StringComparer.OrdinalIgnoreCase)
    {
        ["da nang"] = ["da nang", "danang", "dn", "ba na", "banahill", "ngu hanh son"],
        ["phu quoc"] = ["phu quoc", "phuquoc", "pq", "dao ngoc"],
        ["da lat"] = ["da lat", "dalat", "dl", "lam dong"],
        ["sa pa"] = ["sa pa", "sapa", "sp", "fansipan", "lao cai"],
        ["ha long"] = ["ha long", "halong", "hl", "quang ninh", "vinh ha long"],
        ["nha trang"] = ["nha trang", "nhatrang", "nt", "khanh hoa", "vinwonders"],
        ["ninh binh"] = ["ninh binh", "ninhbinh", "trang an", "bai dinh", "tam coc"],
        ["ha giang"] = ["ha giang", "hagiang", "dong van", "ma pi leng"],
        ["hue"] = ["hue", "co do hue", "thua thien hue"],
        ["hoi an"] = ["hoi an", "hoian", "pho co hoi an", "quang nam"]
    };

    public ChatbotService(AppDbContext db)
    {
        _db = db;
    }

    private static readonly Regex SessionIdPattern = new("^[a-f0-9]{32}$", RegexOptions.Compiled);

    /// <summary>
    /// Lấy phiên chat hợp lệ: id phải đúng định dạng (32 ký tự hex) và không thuộc về người dùng khác.
    /// Phiên ẩn danh sẽ được gắn với tài khoản khi người dùng đăng nhập.
    /// </summary>
    private async Task<ChatSession?> FindAccessibleSessionAsync(string? requestedId, int? userId)
    {
        var id = requestedId?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(id) || !SessionIdPattern.IsMatch(id)) return null;

        var session = await _db.ChatSessions.FirstOrDefaultAsync(s => s.Id == id);
        if (session is null) return null;
        if (session.UserId.HasValue && session.UserId != userId) return null;
        return session;
    }

    public async Task<List<ChatHistoryMessageDto>> GetHistoryAsync(string sessionId, int? userId)
    {
        var session = await FindAccessibleSessionAsync(sessionId, userId);
        if (session is null) return [];

        var messages = await _db.ChatMessages.AsNoTracking()
            .Where(m => m.SessionId == session.Id)
            .OrderByDescending(m => m.Id)
            .Take(50)
            .ToListAsync();
        messages.Reverse();
        return messages.Select(m => new ChatHistoryMessageDto(m.Id, m.Sender, m.Message, m.DetectedIntent, m.CreatedAt)).ToList();
    }

    public async Task<ChatResponse> ProcessMessageAsync(ChatRequest req, int? userId)
    {
        var session = await FindAccessibleSessionAsync(req.SessionId, userId);
        if (session is null)
        {
            session = new ChatSession { Id = Guid.NewGuid().ToString("N"), UserId = userId, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow };
            _db.ChatSessions.Add(session);
        }
        else if (!session.UserId.HasValue && userId.HasValue)
        {
            session.UserId = userId;
        }

        var rawText = req.Message.Trim();
        var norm = TextHelper.NormalizeSearch(rawText);

        // 1. Check context reset
        if (req.ResetContext || ContainsAny(norm, "xoa bo loc", "tim lai tu dau", "bat dau lai", "reset", "lam moi"))
        {
            ClearSlots(session);
            session.LastIntent = "RESET";
            session.UpdatedAt = DateTime.UtcNow;
            var resetReply = "Mình đã làm mới bộ lọc tư vấn. Bạn muốn đi điểm đến nào, ngân sách khoảng bao nhiêu, vào tháng mấy và đi mấy người?";
            return await SaveAndBuildResponseAsync(session, rawText, resetReply, "RESET", new(), new()
            {
                "Tour Đà Nẵng dưới 5 triệu",
                "Tour Phú Quốc tháng 1 cho 2 người",
                "Tour Sa Pa 3 ngày 2 đêm",
                "Xem mã khuyến mãi đang có"
            });
        }

        // 2. Extract entities from current message
        var destinations = await _db.Destinations.AsNoTracking().Where(d => d.IsActive).ToListAsync();
        var extractedDest = ExtractDestination(norm, destinations);
        var (extractedMinBudget, extractedMaxBudget) = ExtractBudget(norm);
        var extractedMonth = ExtractMonth(norm);
        var extractedDays = ExtractDurationDays(norm);
        var extractedGuests = ExtractGuests(norm);
        var extractedRegion = ExtractRegion(norm);

        var hasNewCriteria = extractedDest is not null || extractedMinBudget.HasValue || extractedMaxBudget.HasValue ||
                             extractedMonth.HasValue || extractedDays.HasValue || extractedGuests.HasValue || extractedRegion is not null;

        // 3. Detect intent
        var intent = DetectIntent(norm, hasNewCriteria);

        // Handle non-search informational intents first
        if (intent == "GREETING")
        {
            var reply = "Xin chào! Mình là Trợ lý Tư vấn Tour của VietTravel. Mình có thể tìm tour theo điểm đến, ngân sách, thời gian khởi hành và kiểm tra số chỗ trống thực tế. Bạn đang muốn đi đâu?";
            return await SaveAndBuildResponseAsync(session, rawText, reply, intent, new(), new()
            {
                "Gợi ý tour nổi bật",
                "Tour Đà Nẵng dưới 5 triệu",
                "Tour Sa Pa còn chỗ không?",
                "Chính sách hủy và hoàn tiền"
            });
        }

        if (intent == "POLICY_CANCEL_REFUND")
        {
            var reply = "📌 Chính sách hủy đơn & hoàn tiền:\n" +
                        "• Bạn có thể hủy trực tiếp đơn đặt tour trong mục \"Lịch sử đặt tour\" trước ngày khởi hành.\n" +
                        "• Khi hủy đơn, hệ thống lập tức giải phóng số chỗ về lại lịch khởi hành.\n" +
                        "• Nếu đơn đã thanh toán qua VNPay, trạng thái đơn chuyển sang \"Chờ hoàn tiền\" để quản trị viên xử lý và cập nhật \"Đã hoàn tiền\" trong 3–5 ngày làm việc.";
            return await SaveAndBuildResponseAsync(session, rawText, reply, intent, new(), new()
            {
                "Hướng dẫn thanh toán VNPay",
                "Gợi ý tour nổi bật",
                "Xem mã khuyến mãi"
            });
        }

        if (intent == "POLICY_PAYMENT")
        {
            var reply = "💳 Hình thức thanh toán:\n" +
                        "• Hệ thống hỗ trợ thanh toán trực tuyến an toàn qua cổng VNPay Sandbox (ATM nội địa / QR / thẻ quốc tế).\n" +
                        "• Khi bạn tạo đơn, hệ thống giữ chỗ tối đa 15 phút để hoàn tất thanh toán. Sau khi thanh toán thành công, bạn nhận ngay email xác nhận và email nhắc lịch trước ngày khởi hành.";
            return await SaveAndBuildResponseAsync(session, rawText, reply, intent, new(), new()
            {
                "Chính sách hủy & hoàn tiền",
                "Xem mã khuyến mãi",
                "Tìm tour dưới 4 triệu"
            });
        }

        if (intent == "PROMOTION")
        {
            var now = TimeHelper.VnNow;
            var promos = (await _db.Promotions.AsNoTracking()
                .Where(p => p.IsActive && p.StartDate <= now && p.EndDate >= now && p.UsedCount < p.UsageLimit)
                .ToListAsync())
                .OrderByDescending(p => p.DiscountValue)
                .Take(4)
                .ToList();

            var reply = promos.Count == 0
                ? "Hiện tại chưa có chương trình khuyến mãi nào đang mở. Bạn có thể xem các tour giá tốt bên dưới nhé!"
                : "🎁 Các mã khuyến mãi đang áp dụng:\n" + string.Join("\n", promos.Select(p =>
                    $"• Mã **{p.Code}** ({p.Name}): Giảm {(p.DiscountType == "PERCENT" ? $"{p.DiscountValue:0}%" : $"{p.DiscountValue:N0} VNĐ")} cho đơn từ {p.MinOrderAmount:N0} VNĐ (HSD: {p.EndDate:dd/MM/yyyy})."));

            return await SaveAndBuildResponseAsync(session, rawText, reply, intent, new(), new()
            {
                "Tour Đà Nẵng dưới 5 triệu",
                "Tour Phú Quốc còn chỗ",
                "Gợi ý tour nổi bật"
            });
        }

        // 4. Merge slots into multi-turn session
        if (extractedDest is not null)
        {
            // If user switches to a brand-new destination while only asking about it, update destination slot
            session.DestinationSlot = extractedDest.Name;
        }
        else if (extractedRegion is not null)
        {
            session.DestinationSlot = extractedRegion;
        }

        if (extractedMinBudget.HasValue || extractedMaxBudget.HasValue)
        {
            session.MinBudgetSlot = extractedMinBudget;
            session.MaxBudgetSlot = extractedMaxBudget;
        }

        if (extractedMonth.HasValue) session.MonthSlot = extractedMonth;
        if (extractedDays.HasValue) session.DurationDaysSlot = extractedDays;
        if (extractedGuests.HasValue) session.GuestsSlot = extractedGuests;

        // If user asks for featured/cheapest without specifying filters, don't trap them in stale slots
        var useFreshFeatured = intent == "RECOMMEND_FEATURED" && !hasNewCriteria;
        var askCheapest = ContainsAny(norm, "re nhat", "gia re", "tiet kiem", "thap nhat");

        if (intent == "FALLBACK" && !hasNewCriteria && string.IsNullOrEmpty(session.DestinationSlot) && !session.MaxBudgetSlot.HasValue)
        {
            var fallbackReply = "Mình chưa hiểu rõ nhu cầu của bạn lắm 😅 Bạn có thể hỏi theo mẫu như: \"Tour Đà Nẵng dưới 5 triệu\", \"Phú Quốc tháng 1 cho 4 người\", hoặc \"Tour Sa Pa còn bao nhiêu chỗ?\" nhé!";
            return await SaveAndBuildResponseAsync(session, rawText, fallbackReply, "FALLBACK", new(), new()
            {
                "Gợi ý tour nổi bật",
                "Tour giá rẻ dưới 4 triệu",
                "Tour Đà Lạt 3 ngày 2 đêm",
                "Chính sách hủy tour"
            });
        }

        // 5. Query real tour & departure data from MySQL
        var today = TimeHelper.VnToday;
        var tours = await _db.Tours
            .AsNoTracking()
            .Include(t => t.Destination)
            .Include(t => t.Images)
            .Include(t => t.Departures)
            .Where(t => t.Status == "ACTIVE")
            .ToListAsync();

        var effectiveDest = useFreshFeatured ? null : session.DestinationSlot;
        var effectiveMinBudget = useFreshFeatured ? null : session.MinBudgetSlot;
        var effectiveMaxBudget = useFreshFeatured ? null : session.MaxBudgetSlot;
        var effectiveMonth = useFreshFeatured ? null : session.MonthSlot;
        var effectiveDays = useFreshFeatured ? null : session.DurationDaysSlot;
        var effectiveGuests = useFreshFeatured ? 1 : (session.GuestsSlot ?? 1);

        var matched = FilterTours(tours, today, effectiveDest, effectiveMinBudget, effectiveMaxBudget, effectiveMonth, effectiveDays, effectiveGuests, askCheapest);
        var relaxedNote = string.Empty;

        // Fallback relaxation if strict filter yields 0 results
        if (matched.Count == 0 && !string.IsNullOrEmpty(effectiveDest))
        {
            matched = FilterTours(tours, today, effectiveDest, null, null, null, null, 1, askCheapest);
            if (matched.Count > 0)
            {
                relaxedNote = $"Hiện chưa có lịch khởi hành tại **{effectiveDest}** khớp chính xác toàn bộ điều kiện (ngân sách/tháng/số chỗ). Mình gợi ý các tour **{effectiveDest}** gần nhất đang mở bán:\n\n";
            }
        }

        if (matched.Count == 0 && effectiveMaxBudget.HasValue)
        {
            matched = FilterTours(tours, today, null, null, effectiveMaxBudget, null, null, effectiveGuests, true);
            if (matched.Count > 0)
            {
                relaxedNote = $"Chưa có tour khớp hoàn toàn điểm đến/thời gian bạn chọn, nhưng đây là các tour **trong ngân sách dưới {effectiveMaxBudget.Value:N0} VNĐ** đang còn chỗ:\n\n";
            }
        }

        var cards = matched.Take(4).ToList();
        var summaryParts = new List<string>();
        if (!string.IsNullOrEmpty(effectiveDest)) summaryParts.Add($"điểm đến **{effectiveDest}**");
        if (effectiveMinBudget.HasValue && effectiveMaxBudget.HasValue)
            summaryParts.Add($"ngân sách **{effectiveMinBudget.Value:N0} – {effectiveMaxBudget.Value:N0} VNĐ**");
        else if (effectiveMaxBudget.HasValue)
            summaryParts.Add($"ngân sách **≤ {effectiveMaxBudget.Value:N0} VNĐ**");
        else if (effectiveMinBudget.HasValue)
            summaryParts.Add($"ngân sách **≥ {effectiveMinBudget.Value:N0} VNĐ**");
        if (effectiveMonth.HasValue) summaryParts.Add($"khởi hành **tháng {effectiveMonth.Value}**");
        if (effectiveDays.HasValue) summaryParts.Add($"thời lượng **{effectiveDays.Value} ngày**");
        if (session.GuestsSlot.HasValue && !useFreshFeatured) summaryParts.Add($"cho **{session.GuestsSlot.Value} khách**");

        string botReply;
        if (cards.Count == 0)
        {
            botReply = "Hiện chưa tìm thấy lịch khởi hành còn chỗ nào khớp yêu cầu của bạn. Bạn thử thay đổi ngân sách, chọn tháng khởi hành khác hoặc bấm \"Làm mới tìm kiếm\" để xem các tour đang mở nhé!";
        }
        else if (intent == "CHECK_SEATS")
        {
            var lines = cards.Select(c =>
                $"• **{c.Title}** – Khởi hành {c.NextDepartureDate?.ToString("dd/MM/yyyy") ?? "linh hoạt"}: còn **{c.AvailableSeats} chỗ trống**, giá **{c.Price:N0} VNĐ/khách**.");
            botReply = relaxedNote + "📊 Thông tin số chỗ trống thực tế từ hệ thống:\n" + string.Join("\n", lines) + "\n\nBạn có thể bấm trực tiếp vào thẻ tour bên dưới để giữ chỗ ngay!";
        }
        else if (intent == "CHECK_PRICE")
        {
            var lines = cards.Select(c =>
                $"• **{c.Title}** ({c.DurationDays}N{c.DurationNights}Đ): **{c.Price:N0} VNĐ/khách** (ngày đi gần nhất {c.NextDepartureDate?.ToString("dd/MM/yyyy")}, còn {c.AvailableSeats} chỗ).");
            botReply = relaxedNote + "💰 Bảng giá tour cập nhật từ dữ liệu hệ thống:\n" + string.Join("\n", lines);
        }
        else
        {
            var criteriaText = summaryParts.Count > 0 ? $" phù hợp với {string.Join(", ", summaryParts)}" : " nổi bật đang mở bán";
            botReply = relaxedNote +
                       $"Mình tìm thấy **{matched.Count} tour**{criteriaText}. Dưới đây là các lựa chọn tốt nhất (kèm lịch khởi hành, giá và số chỗ trống thực tế):";

            if (string.IsNullOrEmpty(effectiveDest))
                botReply += "\n👉 Bạn muốn lọc thêm theo điểm đến hoặc ngân sách cụ thể không?";
            else if (!effectiveMaxBudget.HasValue)
                botReply += "\n👉 Bạn muốn lọc thêm theo ngân sách (VD: dưới 5 triệu) hoặc số người đi không?";
        }

        var quickReplies = BuildQuickReplies(effectiveDest, effectiveMaxBudget, effectiveMonth);
        session.LastIntent = intent;
        session.UpdatedAt = DateTime.UtcNow;

        return await SaveAndBuildResponseAsync(session, rawText, botReply, intent, cards, quickReplies);
    }

    private async Task<ChatResponse> SaveAndBuildResponseAsync(
        ChatSession session,
        string userMessage,
        string botReply,
        string intent,
        List<ChatbotTourCardDto> cards,
        List<string> quickReplies)
    {
        var entities = new ChatbotEntitiesDto(
            session.DestinationSlot,
            session.MinBudgetSlot,
            session.MaxBudgetSlot,
            session.MonthSlot,
            session.DurationDaysSlot,
            session.GuestsSlot);

        _db.ChatMessages.Add(new ChatMessage
        {
            SessionId = session.Id,
            Sender = "USER",
            Message = userMessage,
            DetectedIntent = intent,
            ExtractedEntitiesJson = JsonSerializer.Serialize(entities),
            CreatedAt = DateTime.UtcNow
        });

        _db.ChatMessages.Add(new ChatMessage
        {
            SessionId = session.Id,
            Sender = "BOT",
            Message = botReply,
            DetectedIntent = intent,
            RecommendedTourIdsJson = JsonSerializer.Serialize(cards.Select(c => c.TourId).ToList()),
            CreatedAt = DateTime.UtcNow
        });

        await _db.SaveChangesAsync();

        return new ChatResponse(session.Id, botReply, intent, entities, cards, quickReplies);
    }

    private static List<ChatbotTourCardDto> FilterTours(
        List<Tour> tours,
        DateTime today,
        string? destination,
        decimal? minBudget,
        decimal? maxBudget,
        int? month,
        int? durationDays,
        int guests,
        bool sortCheapest)
    {
        var cards = new List<ChatbotTourCardDto>();
        var normDest = destination is not null ? TextHelper.NormalizeSearch(destination) : null;

        foreach (var t in tours)
        {
            if (normDest is not null)
            {
                var destMatch = TextHelper.NormalizeSearch(t.Destination.Name).Contains(normDest) ||
                                TextHelper.NormalizeSearch(t.Destination.Region).Contains(normDest) ||
                                TextHelper.NormalizeSearch(t.Title).Contains(normDest);
                if (!destMatch) continue;
            }

            if (durationDays.HasValue && t.DurationDays != durationDays.Value)
                continue;

            var validDeps = t.Departures
                .Where(d => d.DepartureDate.Date >= today && d.Status == "OPEN" && d.AvailableSeats >= guests)
                .OrderBy(d => d.DepartureDate)
                .ToList();

            if (month.HasValue)
                validDeps = validDeps.Where(d => d.DepartureDate.Month == month.Value).ToList();

            if (minBudget.HasValue)
                validDeps = validDeps.Where(d => d.Price >= minBudget.Value).ToList();

            if (maxBudget.HasValue)
                validDeps = validDeps.Where(d => d.Price <= maxBudget.Value).ToList();

            if (validDeps.Count == 0) continue;

            var bestDep = sortCheapest
                ? validDeps.OrderBy(d => d.Price).ThenBy(d => d.DepartureDate).First()
                : validDeps.First();

            var img = t.Images.OrderByDescending(i => i.IsPrimary).ThenBy(i => i.SortOrder).FirstOrDefault()?.ImageUrl;

            cards.Add(new ChatbotTourCardDto(
                t.Id,
                t.Title,
                t.Slug,
                t.Destination.Name,
                t.DurationDays,
                t.DurationNights,
                img,
                bestDep.Id,
                bestDep.DepartureDate,
                bestDep.Price,
                bestDep.AvailableSeats,
                t.AverageRating
            ));
        }

        return sortCheapest
            ? cards.OrderBy(c => c.Price).ThenBy(c => c.NextDepartureDate).ToList()
            : cards.OrderByDescending(c => c.AverageRating).ThenBy(c => c.NextDepartureDate).ToList();
    }

    private static string DetectIntent(string norm, bool hasNewCriteria)
    {
        if (ContainsAny(norm, "huy tour", "huy don", "hoan tien", "chinh sach huy", "tra lai tien"))
            return "POLICY_CANCEL_REFUND";

        if (ContainsAny(norm, "thanh toan", "vnpay", "chuyen khoan", "tra tien", "cach dat"))
            return "POLICY_PAYMENT";

        if (ContainsAny(norm, "khuyen mai", "giam gia", "voucher", "ma giam", "uu dai", "coupon"))
            return "PROMOTION";

        if (ContainsAny(norm, "con cho", "bao nhieu cho", "so cho", "cho trong", "het cho", "con ve")
            || Regex.IsMatch(norm, @"\b(?:con|het)\s*\d{1,3}\s*(?:cho|ve)\b"))
            return "CHECK_SEATS";

        if (ContainsAny(norm, "gia bao nhieu", "bao nhieu tien", "gia tour", "chi phi", "re nhat", "gia re"))
            return "CHECK_PRICE";

        if (!hasNewCriteria && ContainsAny(norm, "xin chao", "chao ban", "chao shop", "hello", "hi ", "alo", "hey") && norm.Length <= 35)
            return "GREETING";
        if (norm is "hi" or "hello" or "chao" or "xin chao" or "alo")
            return "GREETING";

        if (ContainsAny(norm, "noi bat", "hot nhat", "goi y tour", "de xuat", "tour nao hay", "di dau choi", "pho bien", "tat ca tour"))
            return "RECOMMEND_FEATURED";

        if (hasNewCriteria || ContainsAny(norm, "tour", "du lich", "khoi hanh", "lich trinh", "tim", "di choi", "nghi duong", "bien", "nui"))
            return "SEARCH_TOUR";

        return "FALLBACK";
    }

    private static Destination? ExtractDestination(string norm, List<Destination> destinations)
    {
        // Direct match against DB destination names
        foreach (var d in destinations)
        {
            var dNorm = TextHelper.NormalizeSearch(d.Name);
            if (norm.Contains(dNorm)) return d;
        }

        // Alias match
        foreach (var (canonical, aliases) in DestinationAliases)
        {
            if (aliases.Any(a => Regex.IsMatch(norm, $@"(^|\s){Regex.Escape(a)}($|\s|[,.?!])")))
            {
                var found = destinations.FirstOrDefault(d => TextHelper.NormalizeSearch(d.Name).Contains(canonical));
                if (found is not null) return found;
            }
        }

        return null;
    }

    private static string? ExtractRegion(string norm)
    {
        if (ContainsAny(norm, "mien bac", "phia bac", "tay bac", "dong bac")) return "Miền Bắc";
        if (ContainsAny(norm, "mien trung", "tay nguyen")) return "Miền Trung";
        if (ContainsAny(norm, "mien nam", "phia nam", "mien tay")) return "Miền Nam";
        return null;
    }

    private static (decimal? Min, decimal? Max) ExtractBudget(string norm)
    {
        // Range: "tu 3 den 5 trieu", "3 - 5tr", "3tr den 6tr"
        var rangeMatch = Regex.Match(norm, @"(?:tu\s*)?(\d+(?:[.,]\d+)?)\s*(tr|trieu|cu|m)?\s*(?:den|toi|-|~)\s*(\d+(?:[.,]\d+)?)\s*(tr|trieu|cu|m|k|nghin|ngan)");
        if (rangeMatch.Success)
        {
            var unit2 = rangeMatch.Groups[4].Value;
            var unit1 = string.IsNullOrEmpty(rangeMatch.Groups[2].Value) ? unit2 : rangeMatch.Groups[2].Value;
            var minVal = ParseMoney(rangeMatch.Groups[1].Value, unit1);
            var maxVal = ParseMoney(rangeMatch.Groups[3].Value, unit2);
            if (minVal.HasValue && maxVal.HasValue)
                return (Math.Min(minVal.Value, maxVal.Value), Math.Max(minVal.Value, maxVal.Value));
        }

        // Max: "duoi 5 trieu", "khong qua 4tr", "toi da 6 trieu", "<= 5tr"
        var maxMatch = Regex.Match(norm, @"(?:duoi|khong qua|toi da|it hon|nho hon|<=|<|tam|khoang|ngan sach|co)\s*(\d+(?:[.,]\d+)?)\s*(tr|trieu|cu|m|k|nghin|ngan)");
        if (maxMatch.Success)
        {
            var val = ParseMoney(maxMatch.Groups[1].Value, maxMatch.Groups[2].Value);
            if (val.HasValue)
            {
                // If "tam" or "khoang", allow +15% margin for better UX
                if (norm.Contains("tam ") || norm.Contains("khoang "))
                    return (null, Math.Round(val.Value * 1.15m, 0));
                return (null, val.Value);
            }
        }

        // Min: "tren 5 trieu", "tu 6 trieu"
        var minMatch = Regex.Match(norm, @"(?:tren|tu|lon hon|>=|>)\s*(\d+(?:[.,]\d+)?)\s*(tr|trieu|cu|m|k|nghin|ngan)");
        if (minMatch.Success)
        {
            var val = ParseMoney(minMatch.Groups[1].Value, minMatch.Groups[2].Value);
            if (val.HasValue) return (val.Value, null);
        }

        // Standalone amount: "5 trieu", "3.5tr", "4000k"
        var singleMatch = Regex.Match(norm, @"\b(\d+(?:[.,]\d+)?)\s*(tr|trieu|cu|m|k|nghin|ngan)\b");
        if (singleMatch.Success)
        {
            var val = ParseMoney(singleMatch.Groups[1].Value, singleMatch.Groups[2].Value);
            if (val.HasValue) return (null, val.Value);
        }

        // Numeric VND like "5000000" or "5.000.000"
        var vndMatch = Regex.Match(norm, @"\b(\d{1,2}[.,]\d{3}[.,]\d{3}|\d{7,8})\s*(d|vnd|dong)?\b");
        if (vndMatch.Success)
        {
            var clean = vndMatch.Groups[1].Value.Replace(".", "").Replace(",", "");
            if (decimal.TryParse(clean, out var vnd))
                return (null, vnd);
        }

        if (ContainsAny(norm, "gia re", "tiet kiem", "sinh vien"))
            return (null, 4_000_000m);

        return (null, null);
    }

    private static decimal? ParseMoney(string numStr, string unit)
    {
        if (!decimal.TryParse(numStr.Replace(',', '.'), NumberStyles.Any, CultureInfo.InvariantCulture, out var num))
            return null;

        return unit switch
        {
            "tr" or "trieu" or "cu" or "m" => num * 1_000_000m,
            "k" or "nghin" or "ngan" => num * 1_000m,
            _ => num
        };
    }

    // "t"/"thg" chỉ được hiểu là "tháng" khi đứng thành một từ riêng (tránh nhận nhầm "Đà Lạt 3 ngày" -> tháng 3, "hết 2 chỗ" -> tháng 2)
    private static readonly Regex MonthPattern = new(@"(?:^|\s)(?:thang|thg|t)\s*(1[0-2]|0?[1-9])(?!\d)", RegexOptions.Compiled);

    public static int? ExtractMonth(string norm)
    {
        var m = MonthPattern.Match(norm);
        if (m.Success && int.TryParse(m.Groups[1].Value, out var month) && month is >= 1 and <= 12)
            return month;

        if (ContainsAny(norm, "thang nay")) return TimeHelper.VnNow.Month;
        if (ContainsAny(norm, "thang sau", "thang toi")) return TimeHelper.VnNow.AddMonths(1).Month;
        if (ContainsAny(norm, "dip tet", "tet duong", "nam moi")) return 1;
        return null;
    }

    public static int? ExtractDurationDays(string norm)
    {
        var m1 = Regex.Match(norm, @"\b(\d{1,2})\s*n\s*\d{0,2}\s*d\b");
        if (m1.Success && int.TryParse(m1.Groups[1].Value, out var d1) && d1 is >= 1 and <= 30) return d1;

        var m2 = Regex.Match(norm, @"\b(\d{1,2})\s*ngay\b");
        if (m2.Success && int.TryParse(m2.Groups[1].Value, out var d2) && d2 is >= 1 and <= 30) return d2;

        if (ContainsAny(norm, "cuoi tuan", "2 ngay")) return 2;
        return null;
    }

    public static int? ExtractGuests(string norm)
    {
        // "N người/khách" hoặc "đặt/giữ/cần N chỗ/vé". Không coi "còn N chỗ", "hết N chỗ" là số khách.
        var m = Regex.Match(norm, @"\b(\d{1,2})\s*(?:nguoi|khach|thanh vien)\b");
        if (!m.Success)
            m = Regex.Match(norm, @"\b(?:dat|giu|can|mua|lay)\s*(\d{1,2})\s*(?:cho|ve|suat)\b");
        if (m.Success && int.TryParse(m.Groups[1].Value, out var g) && g is >= 1 and <= 50)
            return g;

        if (ContainsAny(norm, "cap doi", "2 vo chong", "hai nguoi")) return 2;
        if (ContainsAny(norm, "1 minh", "mot minh")) return 1;
        return null;
    }

    private static bool ContainsAny(string source, params string[] keywords) =>
        keywords.Any(k => source.Contains(k, StringComparison.OrdinalIgnoreCase));

    private static void ClearSlots(ChatSession session)
    {
        session.DestinationSlot = null;
        session.MinBudgetSlot = null;
        session.MaxBudgetSlot = null;
        session.MonthSlot = null;
        session.DurationDaysSlot = null;
        session.GuestsSlot = null;
    }

    private static List<string> BuildQuickReplies(string? dest, decimal? maxBudget, int? month)
    {
        var list = new List<string>();
        if (string.IsNullOrEmpty(dest))
        {
            list.Add("Tour Đà Nẵng");
            list.Add("Tour Phú Quốc");
            list.Add("Tour Sa Pa");
        }
        if (!maxBudget.HasValue) list.Add("Ngân sách dưới 5 triệu");
        if (!month.HasValue) list.Add($"Khởi hành tháng {TimeHelper.VnNow.AddMonths(1).Month}");
        list.Add("Kiểm tra số chỗ trống");
        list.Add("Làm mới tìm kiếm");
        return list.Take(4).ToList();
    }
}
