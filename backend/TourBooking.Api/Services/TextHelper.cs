using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace TourBooking.Api.Services;

public static class TextHelper
{
    public static string RemoveDiacritics(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        var normalized = text.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);

        foreach (var c in normalized)
        {
            var category = CharUnicodeInfo.GetUnicodeCategory(c);
            if (category != UnicodeCategory.NonSpacingMark)
            {
                sb.Append(c);
            }
        }

        return sb.ToString()
            .Normalize(NormalizationForm.FormC)
            .Replace('đ', 'd')
            .Replace('Đ', 'D');
    }

    public static string NormalizeSearch(string text)
    {
        var noAccent = RemoveDiacritics(text).ToLowerInvariant().Trim();
        return Regex.Replace(noAccent, @"\s+", " ");
    }

    public static string Slugify(string text)
    {
        var normalized = RemoveDiacritics(text).ToLowerInvariant();
        normalized = Regex.Replace(normalized, @"[^a-z0-9\s-]", "");
        normalized = Regex.Replace(normalized, @"[\s-]+", "-").Trim('-');
        return string.IsNullOrEmpty(normalized) ? Guid.NewGuid().ToString("N")[..8] : normalized;
    }
}
