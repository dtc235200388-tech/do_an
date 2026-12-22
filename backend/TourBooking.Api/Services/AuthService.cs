using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.IdentityModel.Tokens;
using TourBooking.Api.Data;
using TourBooking.Api.DTOs;
using TourBooking.Api.Models;

namespace TourBooking.Api.Services;

public class AuthService
{
    private const string PasswordResetPurpose = "password-reset";

    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private readonly NotificationService _notifications;
    private readonly IMemoryCache _cache;

    public AuthService(AppDbContext db, IConfiguration config, NotificationService notifications, IMemoryCache cache)
    {
        _db = db;
        _config = config;
        _notifications = notifications;
        _cache = cache;
    }

    private string JwtSecret => _config["Jwt:Key"] ?? "TourBooking_SuperSecret_JWT_Key_2026_ICTU_GraduationProject!";
    private string JwtIssuer => _config["Jwt:Issuer"] ?? "TourBooking.Api";
    private string JwtAudience => _config["Jwt:Audience"] ?? "TourBooking.Client";

    public async Task<AuthResponse> RegisterAsync(RegisterRequest req)
    {
        var email = req.Email.Trim().ToLowerInvariant();
        var exists = await _db.Users.AnyAsync(u => u.Email == email);
        if (exists)
            throw new ApiException(409, "Email này đã được đăng ký.");

        var user = new User
        {
            FullName = req.FullName.Trim(),
            Email = email,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.Password, workFactor: 10),
            Phone = req.Phone.Trim(),
            Address = req.Address?.Trim(),
            Role = "CUSTOMER",
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var token = GenerateJwt(user);
        return new AuthResponse(token, ToDto(user));
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest req)
    {
        var email = req.Email.Trim().ToLowerInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email == email);

        if (user is null || !BCrypt.Net.BCrypt.Verify(req.Password, user.PasswordHash))
            throw new ApiException(401, "Email hoặc mật khẩu không chính xác.");

        if (!user.IsActive)
            throw new ApiException(403, "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.");

        var token = GenerateJwt(user);
        return new AuthResponse(token, ToDto(user));
    }

    public async Task<UserDto> GetProfileAsync(int userId)
    {
        var user = await _db.Users.FindAsync(userId)
            ?? throw new ApiException(404, "Không tìm thấy người dùng.");
        return ToDto(user);
    }

    public async Task<List<UserDto>> GetAllUsersAsync(string? keyword, string? role)
    {
        var query = _db.Users.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(role))
            query = query.Where(u => u.Role == role);

        var users = await query.OrderByDescending(u => u.CreatedAt).ToListAsync();

        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var kw = TextHelper.NormalizeSearch(keyword);
            users = users.Where(u =>
                TextHelper.NormalizeSearch(u.FullName).Contains(kw) ||
                u.Email.ToLowerInvariant().Contains(kw) ||
                u.Phone.Contains(kw)).ToList();
        }

        return users.Select(ToDto).ToList();
    }

    public async Task<UserDto> UpdateUserRoleAsync(int actorUserId, int userId, UpdateUserRoleRequest req)
    {
        var user = await _db.Users.FindAsync(userId)
            ?? throw new ApiException(404, "Không tìm thấy người dùng.");

        var normalizedRole = req.Role.Trim().ToUpperInvariant();
        if (normalizedRole != "CUSTOMER" && normalizedRole != "ADMIN")
            throw new ApiException(400, "Vai trò chỉ hỗ trợ CUSTOMER hoặc ADMIN.");

        var losesAdminAccess = user.Role == "ADMIN" && user.IsActive && (normalizedRole != "ADMIN" || !req.IsActive);
        if (losesAdminAccess)
        {
            if (user.Id == actorUserId)
                throw new ApiException(400, "Bạn không thể tự khóa hoặc tự hạ quyền tài khoản quản trị của chính mình.");

            var otherActiveAdmins = await _db.Users.CountAsync(u => u.Role == "ADMIN" && u.IsActive && u.Id != user.Id);
            if (otherActiveAdmins == 0)
                throw new ApiException(400, "Hệ thống phải còn ít nhất một quản trị viên đang hoạt động.");
        }

        user.Role = normalizedRole;
        user.IsActive = req.IsActive;
        await _db.SaveChangesAsync();
        _cache.Remove($"auth-user-{user.Id}"); // token cũ mất hiệu lực ngay lập tức

        return ToDto(user);
    }

    // ==================== HỒ SƠ CÁ NHÂN & MẬT KHẨU ====================
    public async Task<UserDto> UpdateProfileAsync(int userId, UpdateProfileRequest req)
    {
        var user = await _db.Users.FindAsync(userId)
            ?? throw new ApiException(404, "Không tìm thấy người dùng.");

        user.FullName = req.FullName.Trim();
        user.Phone = req.Phone.Trim();
        user.Address = string.IsNullOrWhiteSpace(req.Address) ? null : req.Address.Trim();
        await _db.SaveChangesAsync();
        return ToDto(user);
    }

    public async Task ChangePasswordAsync(int userId, ChangePasswordRequest req)
    {
        var user = await _db.Users.FindAsync(userId)
            ?? throw new ApiException(404, "Không tìm thấy người dùng.");

        if (!BCrypt.Net.BCrypt.Verify(req.CurrentPassword, user.PasswordHash))
            throw new ApiException(400, "Mật khẩu hiện tại không chính xác.");

        if (req.CurrentPassword == req.NewPassword)
            throw new ApiException(400, "Mật khẩu mới phải khác mật khẩu hiện tại.");

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.NewPassword, workFactor: 10);
        await _db.SaveChangesAsync();
    }

    /// <summary>
    /// Gửi email đặt lại mật khẩu. Luôn trả về cùng một thông báo để không lộ email nào đã đăng ký.
    /// Token là JWT ngắn hạn (30 phút) gắn với "dấu vân tay" của mật khẩu hiện tại => tự vô hiệu sau khi đã đổi mật khẩu.
    /// </summary>
    public async Task ForgotPasswordAsync(string email)
    {
        var normalized = email.Trim().ToLowerInvariant();
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == normalized);
        if (user is null || !user.IsActive) return;

        var token = new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            issuer: JwtIssuer,
            audience: PasswordResetPurpose,
            claims:
            [
                new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
                new Claim("pwd", PasswordFingerprint(user.PasswordHash))
            ],
            expires: DateTime.UtcNow.AddMinutes(30),
            signingCredentials: new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(JwtSecret)), SecurityAlgorithms.HmacSha256)));

        var feUrl = (_config["Frontend:BaseUrl"] ?? "http://localhost:5173").TrimEnd('/');
        var link = $"{feUrl}/reset-password?token={Uri.EscapeDataString(token)}";
        await _notifications.SendPasswordResetEmailAsync(user.Email, user.FullName, link);
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest req)
    {
        ClaimsPrincipal principal;
        try
        {
            principal = new JwtSecurityTokenHandler().ValidateToken(req.Token, new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = JwtIssuer,
                ValidateAudience = true,
                ValidAudience = PasswordResetPurpose,
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(JwtSecret)),
                ClockSkew = TimeSpan.FromMinutes(1)
            }, out _);
        }
        catch (Exception)
        {
            throw new ApiException(400, "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.");
        }

        var sub = principal.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? principal.FindFirstValue(ClaimTypes.NameIdentifier);
        var fingerprint = principal.FindFirstValue("pwd");
        var user = int.TryParse(sub, out var userId) ? await _db.Users.FindAsync(userId) : null;

        if (user is null || !user.IsActive || fingerprint != PasswordFingerprint(user.PasswordHash))
            throw new ApiException(400, "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã được sử dụng.");

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.NewPassword, workFactor: 10);
        await _db.SaveChangesAsync();
    }

    private static string PasswordFingerprint(string passwordHash) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(passwordHash)))[..16];

    public string GenerateJwt(User user)
    {
        var expireMinutes = int.TryParse(_config["Jwt:ExpireMinutes"], out var mins) ? mins : 1440;
        var issuer = JwtIssuer;
        var audience = JwtAudience;

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(JwtSecret));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(ClaimTypes.Name, user.FullName),
            new Claim(ClaimTypes.Role, user.Role)
        };

        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            expires: DateTime.UtcNow.AddMinutes(expireMinutes),
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public static UserDto ToDto(User u) =>
        new(u.Id, u.FullName, u.Email, u.Phone, u.Address, u.Role, u.IsActive, u.CreatedAt);
}
