using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.FileProviders;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using TourBooking.Api.BackgroundServices;
using TourBooking.Api.Data;
using TourBooking.Api.Middleware;
using TourBooking.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// Hide Kestrel Server header (PI 4.1)
builder.WebHost.ConfigureKestrel(options => options.AddServerHeader = false);

// Database configuration: MySQL (default per PI 3.1), optional SQLite fallback for zero-setup offline demos/tests
var dbProvider = builder.Configuration["Database:Provider"] ?? "MySQL";
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? "Server=localhost;Port=3306;Database=tour_booking_db;User=root;Password=;";

builder.Services.AddDbContext<AppDbContext>(options =>
{
    if (string.Equals(dbProvider, "Sqlite", StringComparison.OrdinalIgnoreCase))
    {
        var sqliteConn = builder.Configuration.GetConnectionString("SqliteConnection") ?? "Data Source=tour_booking_dev.db";
        options.UseSqlite(sqliteConn);
    }
    else
    {
        var mysqlVersionStr = builder.Configuration["Database:MySqlVersion"] ?? "8.0.36";
        var serverVersion = new MySqlServerVersion(Version.Parse(mysqlVersionStr));
        // Không bật EnableRetryOnFailure: chiến lược retry của EF Core không cho phép transaction do code tự mở
        // (BookingService/PaymentService dùng BeginTransaction để giữ chỗ an toàn khi đặt đồng thời).
        options.UseMySql(connectionString, serverVersion);
    }
});

// JWT Authentication & Role Authorization (PI 3.4)
var jwtKey = builder.Configuration["Jwt:Key"] ?? "TourBooking_SuperSecret_JWT_Key_2026_ICTU_GraduationProject!";
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "TourBooking.Api";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "TourBooking.Client";

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey))
        };

        options.Events = new JwtBearerEvents
        {
            // Kiểm tra lại tài khoản trong CSDL mỗi request (cache 30 giây): tài khoản bị khóa hoặc bị đổi quyền
            // sẽ mất hiệu lực token ngay, không phải chờ token hết hạn.
            OnTokenValidated = async ctx =>
            {
                var userIdClaim = ctx.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                var roleClaim = ctx.Principal?.FindFirstValue(ClaimTypes.Role);
                if (!int.TryParse(userIdClaim, out var userId))
                {
                    ctx.Fail("Token không hợp lệ.");
                    return;
                }

                var cache = ctx.HttpContext.RequestServices.GetRequiredService<IMemoryCache>();
                var state = await cache.GetOrCreateAsync($"auth-user-{userId}", async entry =>
                {
                    entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(30);
                    var db = ctx.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                    return await db.Users.AsNoTracking()
                        .Where(u => u.Id == userId)
                        .Select(u => new { u.IsActive, u.Role })
                        .FirstOrDefaultAsync();
                });

                if (state is null || !state.IsActive || state.Role != roleClaim)
                    ctx.Fail("Tài khoản đã bị khóa hoặc thay đổi quyền.");
            },
            OnChallenge = async ctx =>
            {
                ctx.HandleResponse();
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                ctx.Response.ContentType = "application/json; charset=utf-8";
                await ctx.Response.WriteAsync(JsonSerializer.Serialize(new { message = "Phiên đăng nhập đã hết hạn hoặc tài khoản không còn hiệu lực. Vui lòng đăng nhập lại." }));
            },
            OnForbidden = async ctx =>
            {
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                ctx.Response.ContentType = "application/json; charset=utf-8";
                await ctx.Response.WriteAsync(JsonSerializer.Serialize(new { message = "Bạn không có quyền thực hiện thao tác này." }));
            }
        };
    });

builder.Services.AddAuthorization();
builder.Services.AddMemoryCache();

// Giới hạn tần suất các API xác thực (chống dò mật khẩu): 20 yêu cầu/phút/IP
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.OnRejected = async (ctx, ct) =>
    {
        ctx.HttpContext.Response.ContentType = "application/json; charset=utf-8";
        await ctx.HttpContext.Response.WriteAsync(JsonSerializer.Serialize(new { message = "Bạn thao tác quá nhiều lần. Vui lòng thử lại sau 1 phút." }), ct);
    };
});

// CORS for Vercel Frontend & local Vite dev server
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:5173", "http://localhost:3000"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendCors", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .SetIsOriginAllowedToAllowWildcardSubdomains()
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

// Register SOA Services
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<TourService>();
builder.Services.AddScoped<BookingService>();
builder.Services.AddScoped<PaymentService>();
builder.Services.AddScoped<NotificationService>();
builder.Services.AddScoped<ReportService>();
builder.Services.AddScoped<ChatbotService>();
builder.Services.AddScoped<DbSeeder>();
builder.Services.AddSingleton<EmailQueue>();
builder.Services.AddHostedService<EmailSenderWorker>();
builder.Services.AddHostedService<BookingMaintenanceWorker>();

builder.Services.AddControllers()
    .ConfigureApiBehaviorOptions(options =>
    {
        // Trả lỗi validate theo cùng định dạng { message } mà frontend đang hiển thị
        options.InvalidModelStateResponseFactory = context =>
        {
            var firstError = context.ModelState.Values
                .SelectMany(v => v.Errors)
                .Select(e => string.IsNullOrWhiteSpace(e.ErrorMessage) ? "Dữ liệu gửi lên không hợp lệ." : e.ErrorMessage)
                .FirstOrDefault() ?? "Dữ liệu gửi lên không hợp lệ.";
            return new BadRequestObjectResult(new { message = firstError });
        };
    });
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "VietTravel Tour Booking & Chatbot Web API",
        Version = "v1",
        Description = "Hệ thống Web API đặt tour du lịch tích hợp Chatbot tư vấn theo kiến trúc SOA."
    });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "Nhập JWT theo định dạng: Bearer {token}",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.ApiKey,
        Scheme = "Bearer"
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// Ensure uploads directory exists
var uploadsPath = Path.Combine(app.Environment.ContentRootPath, "uploads");
Directory.CreateDirectory(Path.Combine(uploadsPath, "images"));
Directory.CreateDirectory(Path.Combine(uploadsPath, "itineraries"));

// Auto-create database & seed (full PI 4.2 sample data or clean real-data mode with Admin only)
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.EnsureCreatedAsync();

    var seeder = scope.ServiceProvider.GetRequiredService<DbSeeder>();
    var seedSampleData = builder.Configuration.GetValue<bool>("Database:SeedSampleData", true);
    if (seedSampleData)
    {
        await seeder.SeedAsync();
    }
    else
    {
        var adminEmail = builder.Configuration["AdminSeed:Email"] ?? "admin@viettravel.vn";
        var adminPassword = builder.Configuration["AdminSeed:Password"] ?? string.Empty;
        var adminName = builder.Configuration["AdminSeed:FullName"] ?? "Nguyễn Quang Khải (Admin)";
        await seeder.EnsureAdminOnlyAsync(adminEmail, adminPassword, adminName);
    }
}

var forwardedOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
};
forwardedOptions.KnownNetworks.Clear();
forwardedOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedOptions);

app.UseMiddleware<ExceptionAndSecurityMiddleware>();

if (app.Environment.IsDevelopment() || builder.Configuration.GetValue<bool>("Swagger:Enabled", true))
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors("FrontendCors");

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(uploadsPath),
    RequestPath = "/uploads"
});

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapGet("/api/health", () => Results.Ok(new
{
    status = "healthy",
    service = "TourBooking.Api",
    databaseProvider = dbProvider,
    timestamp = DateTime.UtcNow
}));

app.MapControllers();

app.Run();
