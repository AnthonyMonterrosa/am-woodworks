using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace AmWoodworks.Api.Commerce;

public sealed record StoreOptionValue(string Id, string Label, int PriceDeltaCents, bool RequiresText = false);
public sealed record StoreOption(string Id, string Label, StoreOptionValue[] Values);
public sealed record StoreEngravingConfig(string OptionId, string ValueId, int MaxLength = 80);
public sealed record StoreProduct(
    string Id,
    string Name,
    int BasePriceCents,
    bool Published,
    string? TaxCode,
    StoreEngravingConfig? Engraving,
    StoreOption[] Options);

public sealed record CartItem(
    string ProductId,
    Dictionary<string, string> Selection,
    string? EngravingText,
    int Quantity);

public sealed record CheckoutInput(Guid RequestId, CartItem[] Items);

public sealed record QuotedItem(
    string ProductId,
    string Name,
    Dictionary<string, string> Selection,
    string? EngravingText,
    string[] Labels,
    int Quantity,
    int UnitCents,
    string TaxCode);

public sealed record StoreQuote(QuotedItem[] Items, long Subtotal, string Hash);

public sealed class StoreCatalog
{
    public const int DefaultMaxEngravingLength = 80;
    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly Dictionary<string, StoreProduct> _products;

    public StoreCatalog(string path)
    {
        var items = JsonSerializer.Deserialize<StoreProduct[]>(File.ReadAllText(path), JsonOptions)
            ?? throw new InvalidDataException("Missing store product catalog.");
        _products = items.ToDictionary(p => p.Id, StringComparer.Ordinal);
    }

    public StoreCatalog(IEnumerable<StoreProduct> products)
    {
        _products = products.ToDictionary(p => p.Id, StringComparer.Ordinal);
    }

    public static string NormalizeEngravingText(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "";
        var collapsed = Regex.Replace(raw, @"[\r\n\t]+", " ");
        collapsed = Regex.Replace(collapsed, @"\s{2,}", " ").Trim();
        return collapsed;
    }

    public StoreQuote GetQuote(CheckoutInput input)
    {
        if (input.RequestId == Guid.Empty || input.Items is null || input.Items.Length is < 1 or > 20)
            throw new ArgumentException("Invalid checkout request.");

        var lines = new List<QuotedItem>();
        var keys = new HashSet<string>(StringComparer.Ordinal);
        long total = 0;

        foreach (var item in input.Items)
        {
            if (item is null || item.ProductId is null || !_products.TryGetValue(item.ProductId, out var product) || !product.Published)
                throw new ArgumentException("One or more products are not available for sale.");
            if (item.Quantity is < 1 or > 99 || item.Selection is null || item.Selection.Count != product.Options.Length)
                throw new ArgumentException("Invalid quantity or product configuration.");
            if (product.TaxCode is null || !Regex.IsMatch(product.TaxCode, "^txcd_[0-9]+$"))
                throw new InvalidOperationException("Product tax code is not configured.");

            var chosen = new Dictionary<string, string>(StringComparer.Ordinal);
            var labels = new List<string>();
            int cents = product.BasePriceCents;
            bool requiresText = false;

            foreach (var group in product.Options.OrderBy(g => g.Id, StringComparer.Ordinal))
            {
                if (!item.Selection.TryGetValue(group.Id, out var selectedId))
                    throw new ArgumentException("Missing product option.");
                var value = group.Values.FirstOrDefault(v => v.Id == selectedId)
                    ?? throw new ArgumentException("Unknown product option.");
                chosen[group.Id] = value.Id;
                labels.Add($"{group.Label}: {value.Label}");
                cents = checked(cents + value.PriceDeltaCents);
                if (value.RequiresText) requiresText = true;
            }

            var cleanText = NormalizeEngravingText(item.EngravingText);
            var maxLength = product.Engraving?.MaxLength is > 0 ? product.Engraving.MaxLength : DefaultMaxEngravingLength;
            if (requiresText)
            {
                if (cleanText.Length < 1 || cleanText.Length > maxLength || cleanText.Any(char.IsControl))
                    throw new ArgumentException($"Engraving text must be between 1 and {maxLength} printable characters.");
                labels.Add($"Engraving Text: \"{cleanText}\"");
            }
            else if (cleanText.Length > 0)
            {
                throw new ArgumentException("Engraving text is only accepted when custom laser engraving is selected.");
            }

            if (cents is < 1 or > 99_999_999)
                throw new InvalidOperationException("Invalid catalog price.");

            var key = $"{product.Id}:{JsonSerializer.Serialize(chosen, JsonOptions)}:{cleanText}";
            if (!keys.Add(key))
                throw new ArgumentException("Duplicate configuration; combine quantities.");

            total = checked(total + (long)cents * item.Quantity);
            lines.Add(new QuotedItem(
                product.Id,
                product.Name,
                chosen,
                cleanText.Length > 0 ? cleanText : null,
                labels.ToArray(),
                item.Quantity,
                cents,
                product.TaxCode));
        }

        if (total > 99_999_999)
            throw new ArgumentException("Order exceeds maximum checkout value.");

        var normalized = lines
            .OrderBy(l => l.ProductId, StringComparer.Ordinal)
            .ThenBy(l => JsonSerializer.Serialize(l.Selection, JsonOptions), StringComparer.Ordinal)
            .ThenBy(l => l.EngravingText ?? "", StringComparer.Ordinal)
            .ToArray();
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(normalized, JsonOptions))));
        return new StoreQuote(normalized, total, hash);
    }
}

public static class StripeSignature
{
    public static bool Verify(string payload, string header, string secret, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(secret) || string.IsNullOrWhiteSpace(header)) return false;
        var parts = header.Split(',')
            .Select(x => x.Trim().Split('=', 2))
            .Where(x => x.Length == 2)
            .ToArray();
        var ts = parts.FirstOrDefault(x => x[0] == "t")?[1];
        if (!long.TryParse(ts, NumberStyles.None, CultureInfo.InvariantCulture, out var timestamp) ||
            Math.Abs((decimal)now.ToUnixTimeSeconds() - timestamp) > 300)
            return false;

        var expected = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes($"{ts}.{payload}"));
        foreach (var candidate in parts.Where(x => x[0] == "v1"))
        {
            try
            {
                var actual = Convert.FromHexString(candidate[1]);
                if (CryptographicOperations.FixedTimeEquals(actual, expected)) return true;
            }
            catch (FormatException) { }
        }
        return false;
    }
}
