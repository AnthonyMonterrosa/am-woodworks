using Npgsql;

namespace AmWoodworks.Api.Catalog;

public sealed record ProductDto(
    Guid Id, string Slug, string Title, string Summary, string Description,
    string Category, string WoodSpecies, string Finish, string Dimensions,
    string Status, long? PriceCents, int Inventory, string? ImageUrl,
    DateTime CreatedAt, DateTime? SoldAt, bool IsDemo);

public sealed record CatalogPage(IReadOnlyList<ProductDto> Items, long Total, int Page, int PageSize);
public sealed record CatalogFacets(IReadOnlyList<string> Categories, IReadOnlyList<string> WoodSpecies);

public sealed class CatalogStore(NpgsqlDataSource source)
{
    public async Task<CatalogPage> SearchAsync(
        string status, string? search, string? category, string? species,
        string sort, int page, int pageSize, CancellationToken ct)
    {
        const string where = @"
WHERE is_published = true AND status = @status
  AND (@search = '' OR position(lower(@search) in lower(title || ' ' || summary || ' ' || description || ' ' || wood_species || ' ' || category)) > 0)
  AND (@category = '' OR category = @category)
  AND (@species = '' OR wood_species = @species)";
        // All ORDER BY variants are fixed strings, never concatenated user-provided SQL.
        var orderBy = sort switch
        {
            "oldest" => "created_at ASC, id ASC",
            "title" => "title ASC, id ASC",
            "price_asc" => "price_cents ASC NULLS LAST, id ASC",
            "price_desc" => "price_cents DESC NULLS LAST, id ASC",
            _ => "created_at DESC, id DESC"
        };
        await using var connection = await source.OpenConnectionAsync(ct);
        await using var count = new NpgsqlCommand("SELECT count(*) FROM products " + where, connection);
        BindFilters(count, status, search, category, species);
        var total = (long)(await count.ExecuteScalarAsync(ct) ?? 0L);

        await using var command = new NpgsqlCommand(@"
SELECT id, slug, title, summary, description, category, wood_species, finish,
       dimensions, status, price_cents, inventory_quantity, image_url,
       created_at, sold_at, is_demo
FROM products " + where + " ORDER BY " + orderBy + " LIMIT @limit OFFSET @offset", connection);
        BindFilters(command, status, search, category, species);
        command.Parameters.AddWithValue("limit", pageSize);
        command.Parameters.AddWithValue("offset", (page - 1) * pageSize);
        var products = new List<ProductDto>();
        await using var reader = await command.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            products.Add(new ProductDto(
                reader.GetGuid(0), reader.GetString(1), reader.GetString(2),
                reader.GetString(3), reader.GetString(4), reader.GetString(5),
                reader.GetString(6), reader.GetString(7), reader.GetString(8),
                reader.GetString(9), reader.IsDBNull(10) ? null : reader.GetInt64(10),
                reader.GetInt32(11), reader.IsDBNull(12) ? null : reader.GetString(12),
                reader.GetDateTime(13), reader.IsDBNull(14) ? null : reader.GetDateTime(14),
                reader.GetBoolean(15)));
        }
        return new CatalogPage(products, total, page, pageSize);
    }

    public async Task<CatalogFacets> GetFacetsAsync(string status, CancellationToken ct)
    {
        var categories = new List<string>();
        var species = new List<string>();
        await using var connection = await source.OpenConnectionAsync(ct);
        await using (var command = new NpgsqlCommand(@"
SELECT DISTINCT category FROM products WHERE is_published = true AND status = @status
ORDER BY category", connection))
        {
            command.Parameters.AddWithValue("status", status);
            await using var reader = await command.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct)) categories.Add(reader.GetString(0));
        }
        await using (var command = new NpgsqlCommand(@"
SELECT DISTINCT wood_species FROM products WHERE is_published = true AND status = @status
AND wood_species <> '' ORDER BY wood_species", connection))
        {
            command.Parameters.AddWithValue("status", status);
            await using var reader = await command.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct)) species.Add(reader.GetString(0));
        }
        return new CatalogFacets(categories, species);
    }

    private static void BindFilters(NpgsqlCommand command,
        string status, string? search, string? category, string? species)
    {
        command.Parameters.AddWithValue("status", status);
        command.Parameters.AddWithValue("search", search ?? "");
        command.Parameters.AddWithValue("category", category ?? "");
        command.Parameters.AddWithValue("species", species ?? "");
    }
}
