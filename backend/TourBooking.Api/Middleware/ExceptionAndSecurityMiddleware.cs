using System.Text.Json;
using TourBooking.Api.Services;

namespace TourBooking.Api.Middleware;

public class ExceptionAndSecurityMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionAndSecurityMiddleware> _logger;

    public ExceptionAndSecurityMiddleware(RequestDelegate next, ILogger<ExceptionAndSecurityMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        // Basic security headers (supports PI 3.4 & PI 4.1)
        context.Response.OnStarting(() =>
        {
            context.Response.Headers.Remove("Server");
            context.Response.Headers.Remove("X-Powered-By");
            context.Response.Headers["X-Content-Type-Options"] = "nosniff";
            context.Response.Headers["X-Frame-Options"] = "SAMEORIGIN";
            context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
            return Task.CompletedTask;
        });

        try
        {
            await _next(context);
        }
        catch (ApiException ex)
        {
            context.Response.StatusCode = ex.StatusCode;
            context.Response.ContentType = "application/json; charset=utf-8";
            await context.Response.WriteAsync(JsonSerializer.Serialize(new { message = ex.Message }));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled exception at {Path}", context.Request.Path);
            context.Response.StatusCode = 500;
            context.Response.ContentType = "application/json; charset=utf-8";
            await context.Response.WriteAsync(JsonSerializer.Serialize(new { message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau." }));
        }
    }
}
