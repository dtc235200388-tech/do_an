using Microsoft.EntityFrameworkCore;
using TourBooking.Api.Data;
using TourBooking.Api.DTOs;
using TourBooking.Api.Models;

namespace TourBooking.Api.Services;

public class TourService
{
    private readonly AppDbContext _db;
    private readonly IWebHostEnvironment _env;

    // Không cho phép tải lên .svg: SVG có thể chứa JavaScript (stored XSS) khi được phục vụ từ máy chủ API.
    private static readonly HashSet<string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
        { ".jpg", ".jpeg", ".png", ".webp" };

    private static readonly HashSet<string> AllowedDepartureStatuses = new(StringComparer.OrdinalIgnoreCase)
        { "OPEN", "CLOSED", "CANCELLED", "FULL" };

    public TourService(AppDbContext db, IWebHostEnvironment env)
    {
        _db = db;
        _env = env;
    }

    // ==================== DESTINATIONS ====================
    public async Task<List<DestinationDto>> GetDestinationsAsync(bool activeOnly = true)
    {
        var query = _db.Destinations.AsNoTracking().Include(d => d.Tours).AsQueryable();
        if (activeOnly) query = query.Where(d => d.IsActive);

        return await query
            .OrderBy(d => d.Name)
            .Select(d => new DestinationDto(
                d.Id, d.Name, d.Slug, d.Region, d.Description, d.ImageUrl, d.IsActive,
                d.Tours.Count(t => t.Status == "ACTIVE")))
            .ToListAsync();
    }

    public async Task<DestinationDto> CreateDestinationAsync(DestinationUpsertRequest req)
    {
        var slug = TextHelper.Slugify(req.Name);
        if (await _db.Destinations.AnyAsync(d => d.Slug == slug))
            slug = $"{slug}-{DateTimeOffset.UtcNow.ToUnixTimeSeconds() % 10000}";

        var dest = new Destination
        {
            Name = req.Name.Trim(),
            Slug = slug,
            Region = req.Region.Trim(),
            Description = req.Description?.Trim(),
            ImageUrl = req.ImageUrl?.Trim(),
            IsActive = req.IsActive
        };
        _db.Destinations.Add(dest);
        await _db.SaveChangesAsync();

        return new DestinationDto(dest.Id, dest.Name, dest.Slug, dest.Region, dest.Description, dest.ImageUrl, dest.IsActive, 0);
    }

    public async Task<DestinationDto> UpdateDestinationAsync(int id, DestinationUpsertRequest req)
    {
        var dest = await _db.Destinations.Include(d => d.Tours).FirstOrDefaultAsync(d => d.Id == id)
            ?? throw new ApiException(404, "Không tìm thấy điểm đến.");

        dest.Name = req.Name.Trim();
        dest.Region = req.Region.Trim();
        dest.Description = req.Description?.Trim();
        if (!string.IsNullOrWhiteSpace(req.ImageUrl))
            dest.ImageUrl = req.ImageUrl.Trim();
        dest.IsActive = req.IsActive;

        await _db.SaveChangesAsync();
        return new DestinationDto(dest.Id, dest.Name, dest.Slug, dest.Region, dest.Description, dest.ImageUrl, dest.IsActive, dest.Tours.Count);
    }

    public async Task DeleteDestinationAsync(int id)
    {
        var dest = await _db.Destinations.Include(d => d.Tours).FirstOrDefaultAsync(d => d.Id == id)
            ?? throw new ApiException(404, "Không tìm thấy điểm đến.");

        if (dest.Tours.Any())
            throw new ApiException(400, "Không thể xóa điểm đến đang có tour liên kết.");

        _db.Destinations.Remove(dest);
        await _db.SaveChangesAsync();
    }

    // ==================== TOURS ====================
    public async Task<List<TourListItemDto>> SearchToursAsync(
        string? keyword,
        int? destinationId,
        string? region,
        decimal? minPrice,
        decimal? maxPrice,
        int? month,
        int? durationDays,
        int? minSeats,
        bool? featuredOnly,
        string? sortBy,
        bool includeInactive = false)
    {
        var today = TimeHelper.VnToday;
        var query = _db.Tours
            .AsNoTracking()
            .Include(t => t.Destination)
            .Include(t => t.Images)
            .Include(t => t.Departures)
            .AsQueryable();

        if (!includeInactive)
            query = query.Where(t => t.Status == "ACTIVE");

        if (destinationId.HasValue)
            query = query.Where(t => t.DestinationId == destinationId.Value);

        if (featuredOnly == true)
            query = query.Where(t => t.IsFeatured);

        if (durationDays.HasValue)
            query = query.Where(t => t.DurationDays == durationDays.Value);

        var tours = await query.ToListAsync();

        if (!string.IsNullOrWhiteSpace(region))
        {
            var r = TextHelper.NormalizeSearch(region);
            tours = tours.Where(t => TextHelper.NormalizeSearch(t.Destination.Region).Contains(r)).ToList();
        }

        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var kw = TextHelper.NormalizeSearch(keyword);
            tours = tours.Where(t =>
                TextHelper.NormalizeSearch(t.Title).Contains(kw) ||
                TextHelper.NormalizeSearch(t.Destination.Name).Contains(kw) ||
                TextHelper.NormalizeSearch(t.Code).Contains(kw) ||
                TextHelper.NormalizeSearch(t.Summary ?? "").Contains(kw)).ToList();
        }

        var result = new List<TourListItemDto>();
        foreach (var t in tours)
        {
            var openDeps = t.Departures
                .Where(d => d.DepartureDate.Date >= today && d.Status == "OPEN" && d.AvailableSeats > 0)
                .OrderBy(d => d.DepartureDate)
                .ToList();

            if (month.HasValue)
                openDeps = openDeps.Where(d => d.DepartureDate.Month == month.Value).ToList();

            if (minSeats.HasValue)
                openDeps = openDeps.Where(d => d.AvailableSeats >= minSeats.Value).ToList();

            if ((month.HasValue || minSeats.HasValue) && openDeps.Count == 0 && !includeInactive)
                continue;

            var effectivePrice = openDeps.Any() ? openDeps.Min(d => d.Price) : t.BasePrice;
            if (minPrice.HasValue && effectivePrice < minPrice.Value) continue;
            if (maxPrice.HasValue && effectivePrice > maxPrice.Value) continue;

            var nextDep = openDeps.FirstOrDefault();
            var primaryImage = t.Images.OrderByDescending(i => i.IsPrimary).ThenBy(i => i.SortOrder).FirstOrDefault()?.ImageUrl;
            result.Add(new TourListItemDto(
                t.Id,
                t.Code,
                t.Title,
                t.Slug,
                t.DestinationId,
                t.Destination.Name,
                t.Destination.Region,
                t.DurationDays,
                t.DurationNights,
                t.BasePrice,
                t.DepartureLocation,
                t.Transport,
                primaryImage,
                t.ItineraryPdfUrl,
                t.AverageRating,
                t.ReviewCount,
                t.IsFeatured,
                t.Status,
                nextDep?.DepartureDate,
                nextDep?.ReturnDate,
                openDeps.Any() ? openDeps.Min(d => d.Price) : t.BasePrice,
                openDeps.Sum(d => d.AvailableSeats),
                openDeps.Sum(d => d.MaxSeats),
                t.Departures.Count(d => d.Status != "CANCELLED")
            ));
        }

        return sortBy?.ToLowerInvariant() switch
        {
            "price_asc" => result.OrderBy(x => x.MinDeparturePrice ?? x.BasePrice).ToList(),
            "price_desc" => result.OrderByDescending(x => x.MinDeparturePrice ?? x.BasePrice).ToList(),
            "rating" => result.OrderByDescending(x => x.AverageRating).ThenByDescending(x => x.ReviewCount).ToList(),
            "soonest" => result.OrderBy(x => x.NextDepartureDate ?? DateTime.MaxValue).ToList(),
            _ => result.OrderByDescending(x => x.IsFeatured).ThenByDescending(x => x.AverageRating).ToList()
        };
    }

    /// <param name="adminView">true: trả cả tour ngừng hoạt động và toàn bộ lịch khởi hành (kể cả đã qua) cho trang quản trị.</param>
    public async Task<TourDetailDto> GetTourDetailAsync(string idOrSlug, bool adminView = false)
    {
        IQueryable<Tour> query = _db.Tours
            .AsNoTracking()
            .Include(t => t.Destination)
            .Include(t => t.Images)
            .Include(t => t.Itineraries)
            .Include(t => t.Departures)
            .Include(t => t.Reviews).ThenInclude(r => r.User);

        Tour? tour = int.TryParse(idOrSlug, out var id)
            ? await query.FirstOrDefaultAsync(t => t.Id == id)
            : await query.FirstOrDefaultAsync(t => t.Slug == idOrSlug);

        if (tour is null || (!adminView && tour.Status != "ACTIVE"))
            throw new ApiException(404, "Không tìm thấy tour du lịch.");

        var today = TimeHelper.VnToday;
        var departures = adminView
            ? tour.Departures
            : tour.Departures.Where(d => d.DepartureDate.Date >= today && d.Status != "CANCELLED");

        return new TourDetailDto(
            tour.Id,
            tour.Code,
            tour.Title,
            tour.Slug,
            tour.DestinationId,
            tour.Destination.Name,
            tour.Destination.Region,
            tour.DurationDays,
            tour.DurationNights,
            tour.BasePrice,
            tour.DepartureLocation,
            tour.Transport,
            tour.Summary,
            tour.Highlights,
            tour.IncludedServices,
            tour.ExcludedServices,
            tour.Policy,
            tour.ItineraryPdfUrl,
            tour.AverageRating,
            tour.ReviewCount,
            tour.IsFeatured,
            tour.Status,
            tour.Images.OrderByDescending(i => i.IsPrimary).ThenBy(i => i.SortOrder)
                .Select(i => new TourImageDto(i.Id, i.ImageUrl, i.Caption, i.IsPrimary, i.SortOrder)).ToList(),
            tour.Itineraries.OrderBy(i => i.DayNumber)
                .Select(i => new TourItineraryDto(i.Id, i.DayNumber, i.Title, i.Description)).ToList(),
            departures.OrderBy(d => d.DepartureDate)
                .Select(d => new DepartureDto(d.Id, d.TourId, d.DepartureDate, d.ReturnDate, d.Price, d.MaxSeats, d.AvailableSeats, d.Status)).ToList(),
            tour.Reviews.OrderByDescending(r => r.CreatedAt)
                .Select(r => new ReviewDto(r.Id, r.TourId, r.UserId, r.User.FullName, r.Rating, r.Comment, r.CreatedAt)).ToList()
        );
    }

    private async Task ValidateTourRequestAsync(TourUpsertRequest req, int? currentTourId)
    {
        if (string.IsNullOrWhiteSpace(req.Code))
            throw new ApiException(400, "Mã tour không được để trống.");

        if (string.IsNullOrWhiteSpace(req.Title))
            throw new ApiException(400, "Tên tour không được để trống.");

        if (!await _db.Destinations.AnyAsync(d => d.Id == req.DestinationId))
            throw new ApiException(400, "Điểm đến không tồn tại.");

        var code = req.Code.Trim().ToUpperInvariant();
        if (await _db.Tours.AnyAsync(t => t.Code == code && (currentTourId == null || t.Id != currentTourId)))
            throw new ApiException(409, "Mã tour đã tồn tại.");

        var status = string.IsNullOrWhiteSpace(req.Status) ? "ACTIVE" : req.Status.Trim().ToUpperInvariant();
        if (status != "ACTIVE" && status != "INACTIVE")
            throw new ApiException(400, "Trạng thái tour chỉ hỗ trợ ACTIVE hoặc INACTIVE.");

        if (req.BasePrice <= 0)
            throw new ApiException(400, "Giá cơ bản phải lớn hơn 0.");

        if (req.DurationDays < 1 || req.DurationDays > 60)
            throw new ApiException(400, "Số ngày phải nằm trong khoảng 1 - 60.");

        if (req.DurationNights < 0 || req.DurationNights > req.DurationDays)
            throw new ApiException(400, "Số đêm phải từ 0 trở lên và không được lớn hơn số ngày.");

        if (req.Itineraries is not null)
        {
            if (req.Itineraries.Any(i => string.IsNullOrWhiteSpace(i.Title) || string.IsNullOrWhiteSpace(i.Description) || i.DayNumber < 1 || i.DayNumber > req.DurationDays))
                throw new ApiException(400, $"Mỗi ngày trong lịch trình cần có số ngày trong khoảng 1 - {req.DurationDays}, tiêu đề và mô tả.");

            var distinctDays = req.Itineraries.Select(i => i.DayNumber).Distinct().Count();
            if (distinctDays != req.Itineraries.Count)
                throw new ApiException(400, "Lịch trình có ngày bị trùng số thứ tự.");
        }

        if (currentTourId is null && req.InitialDeparture is not null)
        {
            ValidateDepartureValues(
                req.InitialDeparture.DepartureDate,
                req.InitialDeparture.ReturnDate,
                req.InitialDeparture.Price,
                req.InitialDeparture.MaxSeats,
                req.InitialDeparture.AvailableSeats,
                checkNotPast: true);
            NormalizeDepartureStatus(req.InitialDeparture.Status);
        }
    }

    public async Task<TourDetailDto> CreateTourAsync(TourUpsertRequest req)
    {
        await ValidateTourRequestAsync(req, null);

        var slug = TextHelper.Slugify(req.Title);
        if (await _db.Tours.AnyAsync(t => t.Slug == slug))
            slug = $"{slug}-{DateTimeOffset.UtcNow.ToUnixTimeSeconds() % 10000}";

        var tour = new Tour
        {
            DestinationId = req.DestinationId,
            Code = req.Code.Trim().ToUpperInvariant(),
            Title = req.Title.Trim(),
            Slug = slug,
            DurationDays = Math.Max(1, req.DurationDays),
            DurationNights = Math.Max(0, req.DurationNights),
            BasePrice = req.BasePrice,
            DepartureLocation = string.IsNullOrWhiteSpace(req.DepartureLocation) ? "Hà Nội" : req.DepartureLocation.Trim(),
            Transport = string.IsNullOrWhiteSpace(req.Transport) ? "Máy bay / Xe du lịch" : req.Transport.Trim(),
            Summary = req.Summary?.Trim(),
            Highlights = req.Highlights?.Trim(),
            IncludedServices = req.IncludedServices?.Trim(),
            ExcludedServices = req.ExcludedServices?.Trim(),
            Policy = req.Policy?.Trim(),
            ItineraryPdfUrl = req.ItineraryPdfUrl?.Trim(),
            IsFeatured = req.IsFeatured,
            Status = string.IsNullOrWhiteSpace(req.Status) ? "ACTIVE" : req.Status.Trim().ToUpperInvariant(),
            CreatedAt = DateTime.UtcNow
        };

        if (req.Itineraries is not null)
        {
            foreach (var item in req.Itineraries)
            {
                tour.Itineraries.Add(new TourItinerary
                {
                    DayNumber = item.DayNumber,
                    Title = item.Title.Trim(),
                    Description = item.Description.Trim()
                });
            }
        }

        if (req.InitialDeparture is not null)
        {
            var d = req.InitialDeparture;
            var available = d.AvailableSeats ?? d.MaxSeats;
            var depStatus = NormalizeDepartureStatus(d.Status);
            tour.Departures.Add(new Departure
            {
                DepartureDate = d.DepartureDate.Date,
                ReturnDate = d.ReturnDate.Date,
                Price = d.Price,
                MaxSeats = d.MaxSeats,
                AvailableSeats = available,
                Status = available == 0 && depStatus == "OPEN" ? "FULL" : depStatus
            });
        }

        _db.Tours.Add(tour);
        await _db.SaveChangesAsync();
        return await GetTourDetailAsync(tour.Id.ToString(), adminView: true);
    }

    public async Task<TourDetailDto> UpdateTourAsync(int id, TourUpsertRequest req)
    {
        var tour = await _db.Tours
            .Include(t => t.Itineraries)
            .FirstOrDefaultAsync(t => t.Id == id)
            ?? throw new ApiException(404, "Không tìm thấy tour.");

        await ValidateTourRequestAsync(req, id);

        tour.DestinationId = req.DestinationId;
        tour.Code = req.Code.Trim().ToUpperInvariant();
        tour.Title = req.Title.Trim();
        tour.DurationDays = Math.Max(1, req.DurationDays);
        tour.DurationNights = Math.Max(0, req.DurationNights);
        tour.BasePrice = req.BasePrice;
        tour.DepartureLocation = string.IsNullOrWhiteSpace(req.DepartureLocation) ? tour.DepartureLocation : req.DepartureLocation.Trim();
        tour.Transport = string.IsNullOrWhiteSpace(req.Transport) ? tour.Transport : req.Transport.Trim();
        tour.Summary = req.Summary?.Trim();
        tour.Highlights = req.Highlights?.Trim();
        tour.IncludedServices = req.IncludedServices?.Trim();
        tour.ExcludedServices = req.ExcludedServices?.Trim();
        tour.Policy = req.Policy?.Trim();
        if (!string.IsNullOrWhiteSpace(req.ItineraryPdfUrl))
            tour.ItineraryPdfUrl = req.ItineraryPdfUrl.Trim();
        tour.IsFeatured = req.IsFeatured;
        tour.Status = string.IsNullOrWhiteSpace(req.Status) ? tour.Status : req.Status.Trim().ToUpperInvariant();

        if (req.Itineraries is not null)
        {
            _db.TourItineraries.RemoveRange(tour.Itineraries);
            foreach (var item in req.Itineraries)
            {
                tour.Itineraries.Add(new TourItinerary
                {
                    TourId = tour.Id,
                    DayNumber = item.DayNumber,
                    Title = item.Title.Trim(),
                    Description = item.Description.Trim()
                });
            }
        }

        await _db.SaveChangesAsync();
        return await GetTourDetailAsync(tour.Id.ToString(), adminView: true);
    }

    public async Task DeleteTourAsync(int id)
    {
        var tour = await _db.Tours.Include(t => t.Departures).ThenInclude(d => d.Bookings)
            .FirstOrDefaultAsync(t => t.Id == id)
            ?? throw new ApiException(404, "Không tìm thấy tour.");

        if (tour.Departures.Any(d => d.Bookings.Any()))
        {
            tour.Status = "INACTIVE";
            await _db.SaveChangesAsync();
            return;
        }

        _db.Tours.Remove(tour);
        await _db.SaveChangesAsync();
    }

    // ==================== FILE UPLOADS (IMAGES & PDF) ====================
    public async Task<TourImageDto> UploadTourImageAsync(int tourId, IFormFile file, string? caption, bool isPrimary)
    {
        var tour = await _db.Tours.Include(t => t.Images).FirstOrDefaultAsync(t => t.Id == tourId)
            ?? throw new ApiException(404, "Không tìm thấy tour.");

        if (file is null || file.Length == 0 || file.Length > 5 * 1024 * 1024)
            throw new ApiException(400, "Ảnh tải lên phải từ 1 byte đến tối đa 5MB.");

        var ext = Path.GetExtension(file.FileName);
        if (!AllowedImageExtensions.Contains(ext))
            throw new ApiException(400, "Chỉ hỗ trợ định dạng ảnh: .jpg, .jpeg, .png, .webp");

        if (!await HasValidImageSignatureAsync(file))
            throw new ApiException(400, "Nội dung file không phải ảnh JPG/PNG/WEBP hợp lệ.");

        var uploadsDir = Path.Combine(_env.ContentRootPath, "uploads", "images");
        Directory.CreateDirectory(uploadsDir);

        var fileName = $"tour-{tourId}-{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var fullPath = Path.Combine(uploadsDir, fileName);
        await using (var stream = new FileStream(fullPath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        if (isPrimary)
        {
            foreach (var img in tour.Images) img.IsPrimary = false;
        }

        var image = new TourImage
        {
            TourId = tourId,
            ImageUrl = $"/uploads/images/{fileName}",
            Caption = string.IsNullOrWhiteSpace(caption) ? tour.Title : caption.Trim(),
            IsPrimary = isPrimary || !tour.Images.Any(),
            SortOrder = tour.Images.Count == 0 ? 1 : tour.Images.Max(i => i.SortOrder) + 1
        };

        _db.TourImages.Add(image);
        await _db.SaveChangesAsync();
        return new TourImageDto(image.Id, image.ImageUrl, image.Caption, image.IsPrimary, image.SortOrder);
    }

    public async Task DeleteTourImageAsync(int tourId, int imageId)
    {
        var tour = await _db.Tours.Include(t => t.Images).FirstOrDefaultAsync(t => t.Id == tourId)
            ?? throw new ApiException(404, "Không tìm thấy tour.");
        var image = tour.Images.FirstOrDefault(i => i.Id == imageId)
            ?? throw new ApiException(404, "Không tìm thấy ảnh.");

        _db.TourImages.Remove(image);
        if (image.IsPrimary)
        {
            var next = tour.Images.Where(i => i.Id != imageId).OrderBy(i => i.SortOrder).FirstOrDefault();
            if (next is not null) next.IsPrimary = true;
        }
        await _db.SaveChangesAsync();

        // Chỉ xóa file do admin tải lên (giữ nguyên ảnh mẫu do Seeder tạo vì có thể dùng chung cho điểm đến)
        if (image.ImageUrl.StartsWith($"/uploads/images/tour-{tourId}-", StringComparison.Ordinal))
            TryDeleteUploadedFile(image.ImageUrl);
    }

    public async Task<TourImageDto> SetPrimaryImageAsync(int tourId, int imageId)
    {
        var images = await _db.TourImages.Where(i => i.TourId == tourId).ToListAsync();
        var target = images.FirstOrDefault(i => i.Id == imageId)
            ?? throw new ApiException(404, "Không tìm thấy ảnh.");

        foreach (var img in images) img.IsPrimary = img.Id == imageId;
        await _db.SaveChangesAsync();
        return new TourImageDto(target.Id, target.ImageUrl, target.Caption, target.IsPrimary, target.SortOrder);
    }

    public async Task<string> UploadTourItineraryPdfAsync(int tourId, IFormFile file)
    {
        var tour = await _db.Tours.FindAsync(tourId)
            ?? throw new ApiException(404, "Không tìm thấy tour.");

        if (file is null || file.Length == 0 || file.Length > 10 * 1024 * 1024)
            throw new ApiException(400, "File PDF lịch trình tối đa 10MB.");

        var ext = Path.GetExtension(file.FileName);
        if (!string.Equals(ext, ".pdf", StringComparison.OrdinalIgnoreCase))
            throw new ApiException(400, "Chỉ hỗ trợ định dạng file .pdf cho lịch trình.");

        var header = await ReadHeaderAsync(file, 5);
        if (header.Length < 5 || header[0] != '%' || header[1] != 'P' || header[2] != 'D' || header[3] != 'F' || header[4] != '-')
            throw new ApiException(400, "Nội dung file không phải PDF hợp lệ.");

        var uploadsDir = Path.Combine(_env.ContentRootPath, "uploads", "itineraries");
        Directory.CreateDirectory(uploadsDir);

        var fileName = $"itinerary-tour-{tourId}-{Guid.NewGuid():N}.pdf";
        var fullPath = Path.Combine(uploadsDir, fileName);
        await using (var stream = new FileStream(fullPath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        var oldUrl = tour.ItineraryPdfUrl;
        tour.ItineraryPdfUrl = $"/uploads/itineraries/{fileName}";
        await _db.SaveChangesAsync();

        if (oldUrl is not null && oldUrl.StartsWith($"/uploads/itineraries/itinerary-tour-{tourId}-", StringComparison.Ordinal))
            TryDeleteUploadedFile(oldUrl);

        return tour.ItineraryPdfUrl;
    }

    private static async Task<byte[]> ReadHeaderAsync(IFormFile file, int count)
    {
        await using var stream = file.OpenReadStream();
        var buffer = new byte[count];
        var read = await stream.ReadAsync(buffer.AsMemory(0, count));
        return buffer[..read];
    }

    private static async Task<bool> HasValidImageSignatureAsync(IFormFile file)
    {
        var h = await ReadHeaderAsync(file, 12);
        if (h.Length >= 3 && h[0] == 0xFF && h[1] == 0xD8 && h[2] == 0xFF) return true; // JPEG
        if (h.Length >= 8 && h[0] == 0x89 && h[1] == 0x50 && h[2] == 0x4E && h[3] == 0x47) return true; // PNG
        if (h.Length >= 12 && h[0] == 'R' && h[1] == 'I' && h[2] == 'F' && h[3] == 'F'
            && h[8] == 'W' && h[9] == 'E' && h[10] == 'B' && h[11] == 'P') return true; // WEBP
        return false;
    }

    private void TryDeleteUploadedFile(string url)
    {
        try
        {
            var relative = url.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
            var fullPath = Path.GetFullPath(Path.Combine(_env.ContentRootPath, relative));
            var uploadsRoot = Path.GetFullPath(Path.Combine(_env.ContentRootPath, "uploads"));
            if (fullPath.StartsWith(uploadsRoot, StringComparison.OrdinalIgnoreCase) && File.Exists(fullPath))
                File.Delete(fullPath);
        }
        catch (IOException)
        {
            // File đang được sử dụng: bỏ qua, không ảnh hưởng dữ liệu
        }
    }

    // ==================== DEPARTURES ====================
    public async Task<List<DepartureDto>> GetDeparturesAsync(int? tourId)
    {
        var query = _db.Departures.AsNoTracking().AsQueryable();
        if (tourId.HasValue) query = query.Where(d => d.TourId == tourId.Value);

        return await query.OrderBy(d => d.DepartureDate)
            .Select(d => new DepartureDto(d.Id, d.TourId, d.DepartureDate, d.ReturnDate, d.Price, d.MaxSeats, d.AvailableSeats, d.Status))
            .ToListAsync();
    }

    private static string NormalizeDepartureStatus(string? status)
    {
        var normalized = string.IsNullOrWhiteSpace(status) ? "OPEN" : status.Trim().ToUpperInvariant();
        if (!AllowedDepartureStatuses.Contains(normalized))
            throw new ApiException(400, "Trạng thái lịch khởi hành chỉ hỗ trợ OPEN, CLOSED hoặc CANCELLED.");
        return normalized == "FULL" ? "OPEN" : normalized; // FULL do hệ thống tự tính theo số chỗ
    }

    private static void ValidateDepartureValues(
        DateTime departureDate,
        DateTime returnDate,
        decimal price,
        int maxSeats,
        int? availableSeats,
        bool checkNotPast)
    {
        if (departureDate == default || returnDate == default)
            throw new ApiException(400, "Ngày khởi hành và ngày kết thúc không hợp lệ.");

        if (returnDate.Date < departureDate.Date)
            throw new ApiException(400, "Ngày kết thúc không được nhỏ hơn ngày khởi hành.");

        if (checkNotPast && departureDate.Date < TimeHelper.VnToday)
            throw new ApiException(400, "Không thể tạo lịch khởi hành trong quá khứ.");

        if (price <= 0)
            throw new ApiException(400, "Giá lịch khởi hành phải lớn hơn 0.");

        if (maxSeats < 1 || maxSeats > 500)
            throw new ApiException(400, "Tổng số chỗ phải từ 1 đến 500.");

        if (availableSeats.HasValue && (availableSeats.Value < 0 || availableSeats.Value > maxSeats))
            throw new ApiException(400, $"Số chỗ còn trống phải nằm trong khoảng từ 0 đến {maxSeats}.");
    }

    /// <summary>Tổng số chỗ đang bị giữ bởi các đơn còn hiệu lực của lịch khởi hành.</summary>
    private async Task<int> GetBookedSeatsAsync(int departureId) =>
        await _db.Bookings
            .Where(b => b.DepartureId == departureId && b.BookingStatus != "CANCELLED")
            .SumAsync(b => (int?)b.NumGuests) ?? 0;

    public async Task<DepartureDto> CreateDepartureAsync(DepartureUpsertRequest req)
    {
        if (!await _db.Tours.AnyAsync(t => t.Id == req.TourId))
            throw new ApiException(404, "Tour không tồn tại.");

        ValidateDepartureValues(req.DepartureDate, req.ReturnDate, req.Price, req.MaxSeats, req.AvailableSeats, checkNotPast: true);

        var available = req.AvailableSeats ?? req.MaxSeats;
        var status = NormalizeDepartureStatus(req.Status);
        var dep = new Departure
        {
            TourId = req.TourId,
            DepartureDate = req.DepartureDate.Date,
            ReturnDate = req.ReturnDate.Date,
            Price = req.Price,
            MaxSeats = req.MaxSeats,
            AvailableSeats = available,
            Status = available == 0 && status == "OPEN" ? "FULL" : status
        };

        _db.Departures.Add(dep);
        await _db.SaveChangesAsync();
        return new DepartureDto(dep.Id, dep.TourId, dep.DepartureDate, dep.ReturnDate, dep.Price, dep.MaxSeats, dep.AvailableSeats, dep.Status);
    }

    public async Task<DepartureDto> UpdateDepartureAsync(int id, DepartureUpsertRequest req)
    {
        var dep = await _db.Departures.FindAsync(id)
            ?? throw new ApiException(404, "Không tìm thấy lịch khởi hành.");

        ValidateDepartureValues(req.DepartureDate, req.ReturnDate, req.Price, req.MaxSeats, req.AvailableSeats, checkNotPast: false);
        var status = NormalizeDepartureStatus(req.Status);

        // Số chỗ còn lại luôn đối chiếu với số chỗ đã đặt để tránh overbooking hoặc mất chỗ
        var bookedSeats = await GetBookedSeatsAsync(id);
        if (req.MaxSeats < bookedSeats)
            throw new ApiException(400, $"Lịch khởi hành đã có {bookedSeats} khách đặt, tổng số chỗ không được nhỏ hơn {bookedSeats}.");

        if (status == "CANCELLED" && bookedSeats > 0)
            throw new ApiException(400, "Lịch khởi hành đang có đơn đặt tour. Hãy hủy các đơn liên quan (để khách được hoàn tiền) trước khi hủy lịch, hoặc chọn CLOSED để ngừng nhận khách mới.");

        var maxAllowedAvailable = req.MaxSeats - bookedSeats;
        var available = maxAllowedAvailable;
        if (req.AvailableSeats.HasValue)
        {
            if (req.AvailableSeats.Value > maxAllowedAvailable)
                throw new ApiException(400, $"Lịch đã có {bookedSeats} chỗ được đặt, số chỗ còn trống tối đa chỉ có thể là {maxAllowedAvailable}.");
            available = req.AvailableSeats.Value;
        }

        dep.DepartureDate = req.DepartureDate.Date;
        dep.ReturnDate = req.ReturnDate.Date;
        dep.Price = req.Price;
        dep.MaxSeats = req.MaxSeats;
        dep.AvailableSeats = available;
        dep.Status = available == 0 && status == "OPEN" ? "FULL" : status;

        await _db.SaveChangesAsync();
        return new DepartureDto(dep.Id, dep.TourId, dep.DepartureDate, dep.ReturnDate, dep.Price, dep.MaxSeats, dep.AvailableSeats, dep.Status);
    }

    public async Task DeleteDepartureAsync(int id)
    {
        var dep = await _db.Departures.Include(d => d.Bookings).FirstOrDefaultAsync(d => d.Id == id)
            ?? throw new ApiException(404, "Không tìm thấy lịch khởi hành.");

        if (dep.Bookings.Any())
            throw new ApiException(400, "Không thể xóa lịch khởi hành đã có khách đặt. Hãy chuyển trạng thái sang CLOSED để ngừng nhận khách.");

        _db.Departures.Remove(dep);
        await _db.SaveChangesAsync();
    }

    // ==================== REVIEWS ====================
    /// <summary>Chỉ khách đã đi tour (đơn hoàn thành) mới được đánh giá, mỗi đơn đánh giá đúng 1 lần.</summary>
    public async Task<ReviewDto> CreateReviewAsync(int userId, CreateReviewRequest req)
    {
        var tour = await _db.Tours.FindAsync(req.TourId)
            ?? throw new ApiException(404, "Không tìm thấy tour.");

        var user = await _db.Users.FindAsync(userId)
            ?? throw new ApiException(404, "Không tìm thấy người dùng.");

        if (req.BookingId is null)
            throw new ApiException(400, "Chỉ khách hàng đã hoàn thành chuyến đi mới có thể đánh giá. Vui lòng đánh giá từ mục Lịch sử đặt tour.");

        var booking = await _db.Bookings.Include(b => b.Departure)
            .FirstOrDefaultAsync(b => b.Id == req.BookingId.Value)
            ?? throw new ApiException(404, "Không tìm thấy đơn đặt tour.");

        if (booking.UserId != userId)
            throw new ApiException(403, "Bạn chỉ có thể đánh giá đơn đặt tour của chính mình.");

        if (booking.Departure.TourId != req.TourId)
            throw new ApiException(400, "Đơn đặt tour không thuộc tour này.");

        var finished = booking.BookingStatus == "COMPLETED" ||
                       (booking.BookingStatus == "CONFIRMED" && booking.Departure.ReturnDate.Date < TimeHelper.VnToday);
        if (!finished)
            throw new ApiException(400, "Bạn chỉ có thể đánh giá sau khi chuyến đi kết thúc.");

        if (await _db.Reviews.AnyAsync(r => r.BookingId == booking.Id))
            throw new ApiException(409, "Bạn đã đánh giá chuyến đi này rồi.");

        var review = new Review
        {
            TourId = req.TourId,
            UserId = userId,
            BookingId = booking.Id,
            Rating = req.Rating,
            Comment = req.Comment?.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        _db.Reviews.Add(review);
        await _db.SaveChangesAsync();
        await RecalculateRatingAsync(tour);

        return new ReviewDto(review.Id, review.TourId, user.Id, user.FullName, review.Rating, review.Comment, review.CreatedAt);
    }

    public async Task DeleteReviewAsync(int tourId, int reviewId)
    {
        var review = await _db.Reviews.FirstOrDefaultAsync(r => r.Id == reviewId && r.TourId == tourId)
            ?? throw new ApiException(404, "Không tìm thấy đánh giá.");
        var tour = await _db.Tours.FindAsync(tourId)
            ?? throw new ApiException(404, "Không tìm thấy tour.");

        _db.Reviews.Remove(review);
        await _db.SaveChangesAsync();
        await RecalculateRatingAsync(tour);
    }

    private async Task RecalculateRatingAsync(Tour tour)
    {
        var ratings = await _db.Reviews.Where(r => r.TourId == tour.Id).Select(r => r.Rating).ToListAsync();
        tour.AverageRating = ratings.Count == 0 ? 0 : Math.Round((decimal)ratings.Average(), 2);
        tour.ReviewCount = ratings.Count;
        await _db.SaveChangesAsync();
    }
}
