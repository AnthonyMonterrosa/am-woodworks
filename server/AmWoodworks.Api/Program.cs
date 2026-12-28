using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using AmWoodworks.Api.Catalog;
using AmWoodworks.Api.Commerce;
using AmWoodworks.Api.Contact;
using AmWoodworks.Api.Data;
using Npgsql;
using NpgsqlTypes;

var builder = WebApplication.CreateBuilder(args);
var dataDirectory = builder.Configuration["DATA_PATH"] ?? "/data";
Directory.CreateDirectory(dataDirectory);

var connection = PostgresConnection.Resolve(builder.Configuration);
var trustCaddyClientIp = builder.Configuration.GetValue<bool>("TRUST_CADDY_CLIENT_IP");
var journalEnabled = builder.Configuration.GetValue("INCIDENT_JOURNAL_ENABLED", true);
var contactPermitLimit = Math.Clamp(builder.Configuration.GetValue("CONTACT_RATE_LIMIT_PER_MINUTE", 4), 1, 600);
var checkoutPermitLimit = Math.Clamp(builder.Configuration.GetValue("CHECKOUT_RATE_LIMIT_PER_MINUTE", 60), 1, 600);

var storefrontOrigin = (builder.Configuration["STOREFRONT_URL"] ?? "https://am-woodworks.com").TrimEnd('/');
if (!Uri.TryCreate(storefrontOrigin, UriKind.Absolute, out var storefrontUri) ||
    (storefrontUri.Scheme != "https" && !(builder.Environment.IsDevelopment() && storefrontUri.Scheme == "http")) ||
    storefrontUri.AbsolutePath != "/" || !string.IsNullOrEmpty(storefrontUri.Query))
{
    throw new InvalidOperationException("STOREFRONT_URL must be an absolute origin without a path or query.");
}

builder.Services.AddDbContext<ContactsDbContext>(options => options.UseNpgsql(connection).ReplaceService<IMigrationsIdGenerator, CompatibleMigrationsIdGenerator>());
builder.Services.AddSingleton(NpgsqlDataSource.Create(connection));
builder.Services.AddSingleton(_ => new StoreCatalog(
    builder.Configuration["CATALOG_PATH"] ?? Path.Combine(AppContext.BaseDirectory, "store-products.json")));
builder.Services.AddHttpClient("stripe", client =>
{
    client.BaseAddress = new Uri("https://api.stripe.com/v1/");
    client.Timeout = TimeSpan.FromSeconds(18);
});
builder.Services.AddScoped<CatalogStore>();
builder.Services.AddSignalR();
builder.Services.AddHostedService<CatalogChangeListener>();
builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = 10_500_000;
    options.MemoryBufferThreshold = 64 * 1024;
});
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 11_000_000);

// Compose may trust X-Client-IP only behind its private Caddy reverse proxy.
// Render is a public web service: never trust arbitrary client-supplied IP headers.
// Its proxy can group multiple clients, so configure a larger fallback partition limit.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("contact", context => RateLimitPartition.GetFixedWindowLimiter(
        GetRateLimitClientIp(context, trustCaddyClientIp), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = contactPermitLimit,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        }));
    options.AddPolicy("checkout", context => RateLimitPartition.GetFixedWindowLimiter(
        GetRateLimitClientIp(context, trustCaddyClientIp), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = checkoutPermitLimit,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        }));
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        context.HttpContext.Response.Headers["Retry-After"] = "60";
        await context.HttpContext.Response.WriteAsJsonAsync(new { error = "Too many requests. Please try again in one minute." }, token);
    };
});

// Render static sites are a different public origin from Render Docker web services.
// Only named storefront origins may invoke the public API from a browser.
var allowedOrigins = (builder.Configuration["ALLOWED_ORIGINS"] ?? "")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
if (allowedOrigins.Length > 0)
{
    foreach (var origin in allowedOrigins)
    {
        if (!Uri.TryCreate(origin, UriKind.Absolute, out var u) ||
            (u.Scheme != "https" && u.Scheme != "http") || u.AbsolutePath != "/")
            throw new InvalidOperationException("ALLOWED_ORIGINS must contain comma-separated origins without paths.");
    }
    builder.Services.AddCors(options => options.AddPolicy("Storefront", policy =>
        policy.WithOrigins(allowedOrigins).AllowAnyMethod().AllowAnyHeader().AllowCredentials()));
}

var app = builder.Build();
if (allowedOrigins.Length > 0) app.UseCors("Storefront");
app.UseRateLimiter();

// On Render, migrate once in preDeployCommand. Compose defaults to startup migrations.
var migrateOnly = args.Contains("--migrate-only", StringComparer.Ordinal);
if (migrateOnly || builder.Configuration.GetValue("RUN_MIGRATIONS_ON_START", true))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<ContactsDbContext>();
    await db.Database.MigrateAsync();
}
if (migrateOnly) return;

// Parse the made-to-order catalog at startup and validate Stripe settings when commerce is enabled.
_ = app.Services.GetRequiredService<StoreCatalog>();
var stripeSecret = builder.Configuration["STRIPE_SECRET_KEY"] ?? "";
var stripeWebhookSecret = builder.Configuration["STRIPE_WEBHOOK_SECRET"] ?? "";
var stripeShippingRateId = builder.Configuration["STRIPE_SHIPPING_RATE_ID"] ?? "";
var commerceEnabled = builder.Configuration.GetValue<bool>("COMMERCE_ENABLED");
if (commerceEnabled && (!Regex.IsMatch(stripeSecret, "^(sk|rk)_(test|live)_") ||
    !stripeWebhookSecret.StartsWith("whsec_", StringComparison.Ordinal) ||
    (!string.IsNullOrWhiteSpace(stripeShippingRateId) && !stripeShippingRateId.StartsWith("shr_", StringComparison.Ordinal))))
{
    throw new InvalidOperationException("Configure Stripe credentials before enabling commerce.");
}

app.MapGet("/api/health", async (ContactsDbContext db, CancellationToken ct) =>
    await db.Database.CanConnectAsync(ct)
        ? Results.Ok(new { status = "healthy" })
        : Results.StatusCode(StatusCodes.Status503ServiceUnavailable));

app.MapPost("/api/contact", async (HttpRequest request, ContactsDbContext db, ILogger<Program> logger, CancellationToken ct) =>
{
    if (!request.HasFormContentType || request.ContentLength is > 11_000_000)
        return Results.BadRequest(new { error = "Expected a form submission within the size limit." });

    IFormCollection form;
    try { form = await request.ReadFormAsync(ct); }
    catch (InvalidDataException) { return Results.BadRequest(new { error = "Invalid or oversized form data." }); }

    var input = new ContactInput(
        form["name"].ToString().Trim(),
        form["preferredContact"].ToString().Trim(),
        form["email"].ToString().Trim(),
        form["phone"].ToString().Trim(),
        form["message"].ToString().Trim(),
        form["productInterest"].ToString().Trim());
    var validationError = ContactValidation.ErrorFor(input);
    if (validationError is not null) return Results.BadRequest(new { error = validationError });

    if (form.Files.Count > 1 || form.Files.Any(file => file.Name != "attachment"))
        return Results.BadRequest(new { error = "Only one attachment is supported." });
    var file = form.Files.GetFile("attachment");
    if (file is not null)
    {
        var check = await AttachmentStorage.CheckSignatureAsync(file, ct);
        if (!check.IsValid) return Results.BadRequest(new { error = check.Error });
    }

    try
    {
        var contact = new ContactInfo
        {
            Name = new ContactName { DisplayName = input.Name },
            Method = new ContactMethod
            {
                Kind = input.PreferredContact,
                Value = input.PreferredContact == "email" ? input.Email : input.Phone
            },
            Message = new ContactMessage { Body = input.Message, ProductInterest = input.ProductInterest },
            Attachment = file is null ? null : new ContactAttachment
            {
                ContentType = file.ContentType,
                Contents = await AttachmentStorage.ReadBytesAsync(file, ct)
            }
        };
        db.ContactInfos.Add(contact);
        await db.SaveChangesAsync(ct);
        return Results.Json(new { received = true, reference = contact.Id }, statusCode: StatusCodes.Status201Created);
    }
    catch (OperationCanceledException) when (ct.IsCancellationRequested)
    {
        throw;
    }
    catch (Exception error)
    {
        logger.LogError(error, "Unable to persist AM Woodworks contact inquiry");
        var recorded = journalEnabled && await IncidentJournal.TryRecordAsync(error, dataDirectory, logger);
        return Results.Json(new { error = "Submission failed.", incidentRecorded = recorded }, statusCode: 500);
    }
}).RequireRateLimiting("contact");

// Made-to-order Stripe Checkout with automatic local sales tax (matching Formative).
app.MapPost("/api/checkout", async (
    CheckoutInput input,
    StoreCatalog storeCatalog,
    NpgsqlDataSource db,
    IHttpClientFactory http,
    ILogger<Program> logger,
    CancellationToken ct) =>
{
    if (!commerceEnabled)
        return Results.Json(new { error = "Checkout is not yet enabled." }, statusCode: StatusCodes.Status503ServiceUnavailable);

    StoreQuote quote;
    try
    {
        quote = storeCatalog.GetQuote(input);
    }
    catch (ArgumentException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "Store catalog quote failed");
        return Results.Json(new { error = "Product pricing is unavailable." }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }

    try
    {
        // Persist the server-priced immutable order snapshot before creating a Stripe session.
        await using (var cmd = db.CreateCommand(
            "INSERT INTO orders(id, cart_hash, items, subtotal_cents) VALUES($1, $2, $3, $4) ON CONFLICT(id) DO NOTHING"))
        {
            cmd.Parameters.AddWithValue(input.RequestId);
            cmd.Parameters.AddWithValue(quote.Hash);
            cmd.Parameters.AddWithValue(NpgsqlDbType.Jsonb, JsonSerializer.Serialize(quote.Items, StoreCatalog.JsonOptions));
            cmd.Parameters.AddWithValue(quote.Subtotal);
            await cmd.ExecuteNonQueryAsync(ct);
        }

        string? existingSession = null;
        string? existingUrl = null;
        await using (var cmd = db.CreateCommand(
            "SELECT cart_hash, status, stripe_session_id, stripe_checkout_url FROM orders WHERE id = $1"))
        {
            cmd.Parameters.AddWithValue(input.RequestId);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) return Results.StatusCode(StatusCodes.Status500InternalServerError);
            if (reader.GetString(0) != quote.Hash || reader.GetString(1) != "pending")
                return Results.Conflict(new { error = "Checkout request expired or changed. Please try again." });
            existingSession = reader.IsDBNull(2) ? null : reader.GetString(2);
            existingUrl = reader.IsDBNull(3) ? null : reader.GetString(3);
        }

        var client = http.CreateClient("stripe");
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", stripeSecret);

        if (existingSession is not null)
        {
            using var check = await client.GetAsync("checkout/sessions/" + Uri.EscapeDataString(existingSession), ct);
            if (!check.IsSuccessStatusCode)
                return Results.Json(new { error = "Unable to verify existing checkout." }, statusCode: StatusCodes.Status502BadGateway);
            using var session = JsonDocument.Parse(await check.Content.ReadAsStringAsync(ct));
            if (session.RootElement.GetProperty("status").GetString() != "open" || existingUrl is null)
                return Results.Conflict(new { error = "Checkout is already completed or expired. Check your order or retry." });
            return Results.Ok(new { url = existingUrl, sessionId = existingSession });
        }

        var fields = new Dictionary<string, string>
        {
            ["mode"] = "payment",
            ["payment_method_types[0]"] = "card",
            ["success_url"] = $"{storefrontOrigin}/checkout/success/?session_id={{CHECKOUT_SESSION_ID}}",
            ["cancel_url"] = $"{storefrontOrigin}/cart/",
            ["automatic_tax[enabled]"] = "true",
            ["billing_address_collection"] = "required",
            ["shipping_address_collection[allowed_countries][0]"] = "US",
            ["client_reference_id"] = input.RequestId.ToString(),
            ["metadata[amwoodworks_order_id]"] = input.RequestId.ToString(),
        };
        if (!string.IsNullOrWhiteSpace(stripeShippingRateId))
        {
            fields["shipping_options[0][shipping_rate]"] = stripeShippingRateId;
        }
        else
        {
            fields["shipping_options[0][shipping_rate_data][type]"] = "fixed_amount";
            fields["shipping_options[0][shipping_rate_data][fixed_amount][amount]"] = "0";
            fields["shipping_options[0][shipping_rate_data][fixed_amount][currency]"] = "usd";
            fields["shipping_options[0][shipping_rate_data][display_name]"] = "Free US shipping";
        }

        for (var i = 0; i < quote.Items.Length; i++)
        {
            var line = quote.Items[i];
            var prefix = $"line_items[{i}]";
            fields[$"{prefix}[quantity]"] = line.Quantity.ToString(CultureInfo.InvariantCulture);
            fields[$"{prefix}[price_data][currency]"] = "usd";
            fields[$"{prefix}[price_data][unit_amount]"] = line.UnitCents.ToString(CultureInfo.InvariantCulture);
            fields[$"{prefix}[price_data][tax_behavior]"] = "exclusive";
            fields[$"{prefix}[price_data][product_data][name]"] = line.Name;
            fields[$"{prefix}[price_data][product_data][description]"] = string.Join(" · ", line.Labels);
            fields[$"{prefix}[price_data][product_data][tax_code]"] = line.TaxCode;
        }

        using var stripeRequest = new HttpRequestMessage(HttpMethod.Post, "checkout/sessions")
        {
            Content = new FormUrlEncodedContent(fields)
        };
        stripeRequest.Headers.TryAddWithoutValidation("Idempotency-Key", $"amwoodworks-{input.RequestId:N}");

        using var stripeResponse = await client.SendAsync(stripeRequest, ct);
        if (!stripeResponse.IsSuccessStatusCode)
        {
            logger.LogWarning("Stripe checkout creation returned {Status}", (int)stripeResponse.StatusCode);
            return Results.Json(new { error = "Checkout could not be started. Please try again." }, statusCode: StatusCodes.Status502BadGateway);
        }

        using var json = JsonDocument.Parse(await stripeResponse.Content.ReadAsStringAsync(ct));
        var sessionId = json.RootElement.GetProperty("id").GetString() ?? throw new InvalidDataException("Missing Stripe session id.");
        var url = json.RootElement.GetProperty("url").GetString() ?? throw new InvalidDataException("Missing Stripe checkout url.");
        if (!Uri.TryCreate(url, UriKind.Absolute, out var redirect) || redirect.Scheme != "https" || redirect.Host != "checkout.stripe.com")
            throw new InvalidDataException("Unexpected Stripe redirect URL.");

        await using (var cmd = db.CreateCommand(
            "UPDATE orders SET stripe_session_id = $2, stripe_checkout_url = $3, updated_at = now() WHERE id = $1 AND (stripe_session_id IS NULL OR stripe_session_id = $2)"))
        {
            cmd.Parameters.AddWithValue(input.RequestId);
            cmd.Parameters.AddWithValue(sessionId);
            cmd.Parameters.AddWithValue(url);
            if (await cmd.ExecuteNonQueryAsync(ct) != 1)
                return Results.Conflict(new { error = "Checkout session conflict." });
        }

        return Results.Ok(new { url, sessionId });
    }
    catch (Exception ex) when (ex is not OperationCanceledException)
    {
        logger.LogError(ex, "Checkout failed for {OrderId}", input.RequestId);
        return Results.Json(new { error = "Checkout is temporarily unavailable." }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }
}).RequireRateLimiting("checkout");

app.MapGet("/api/orders/session/{sessionId}", async (string sessionId, HttpResponse response, NpgsqlDataSource db, CancellationToken ct) =>
{
    response.Headers["Cache-Control"] = "no-store";
    if (sessionId.Length > 200 || !Regex.IsMatch(sessionId, "^cs_(test|live)_[A-Za-z0-9_]+$"))
        return Results.NotFound();

    await using var cmd = db.CreateCommand("SELECT id, status FROM orders WHERE stripe_session_id = $1");
    cmd.Parameters.AddWithValue(sessionId);
    await using var reader = await cmd.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct)) return Results.NotFound();
    return Results.Ok(new { reference = reader.GetGuid(0), status = reader.GetString(1) });
}).RequireRateLimiting("checkout");

app.MapPost("/api/stripe/webhook", async (HttpRequest request, NpgsqlDataSource db, ILogger<Program> logger, CancellationToken ct) =>
{
    // Verify Stripe's signature against the unmodified request body, not a parsed/reserialized object.
    using var reader = new StreamReader(request.Body, new UTF8Encoding(false, true), detectEncodingFromByteOrderMarks: false);
    var payload = await reader.ReadToEndAsync(ct);
    if (!StripeSignature.Verify(payload, request.Headers["Stripe-Signature"].ToString(), stripeWebhookSecret, DateTimeOffset.UtcNow))
        return Results.BadRequest();

    try
    {
        using var doc = JsonDocument.Parse(payload);
        var root = doc.RootElement;
        var type = root.GetProperty("type").GetString();
        if (type is not ("checkout.session.completed" or "checkout.session.async_payment_succeeded" or "checkout.session.async_payment_failed" or "checkout.session.expired"))
            return Results.Ok();

        var eventId = root.GetProperty("id").GetString()!;
        var obj = root.GetProperty("data").GetProperty("object");
        if (!obj.TryGetProperty("metadata", out var metadata) ||
            !metadata.TryGetProperty("amwoodworks_order_id", out var orderIdEl) ||
            !Guid.TryParse(orderIdEl.GetString(), out var orderId))
        {
            return Results.Ok();
        }

        var sessionId = obj.GetProperty("id").GetString()!;
        var paymentStatus = obj.GetProperty("payment_status").GetString();
        var subtotal = obj.GetProperty("amount_subtotal").GetInt64();
        var currency = obj.GetProperty("currency").GetString();
        var nextStatus = paymentStatus == "paid" && (type is "checkout.session.completed" or "checkout.session.async_payment_succeeded")
            ? "paid"
            : type == "checkout.session.expired"
                ? "expired"
                : type == "checkout.session.async_payment_failed"
                    ? "failed"
                    : "pending";

        await using var connectionHandle = await db.OpenConnectionAsync(ct);
        await using var tx = await connectionHandle.BeginTransactionAsync(ct);

        await using (var cmd = new NpgsqlCommand("INSERT INTO stripe_events(id) VALUES($1) ON CONFLICT DO NOTHING", connectionHandle, tx))
        {
            cmd.Parameters.AddWithValue(eventId);
            if (await cmd.ExecuteNonQueryAsync(ct) == 0)
            {
                await tx.CommitAsync(ct);
                return Results.Ok();
            }
        }

        // The webhook event must belong to this order and agree with the immutable server price.
        string? currentSession;
        long expectedSubtotal;
        string currentStatus;
        await using (var cmd = new NpgsqlCommand(
            "SELECT stripe_session_id, subtotal_cents, status FROM orders WHERE id = $1 FOR UPDATE", connectionHandle, tx))
        {
            cmd.Parameters.AddWithValue(orderId);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
            currentSession = r.IsDBNull(0) ? null : r.GetString(0);
            expectedSubtotal = r.GetInt64(1);
            currentStatus = r.GetString(2);
        }

        if (currentSession != sessionId || expectedSubtotal != subtotal || currency != "usd")
        {
            logger.LogWarning("Stripe event did not match order {OrderId}", orderId);
            return Results.StatusCode(StatusCodes.Status409Conflict);
        }

        if (currentStatus != "paid" && (nextStatus == "paid" || (currentStatus == "pending" && nextStatus != "pending")))
        {
            var totals = obj.TryGetProperty("total_details", out var td) ? td : default;
            static long? ReadAmount(JsonElement el, string name) =>
                el.ValueKind == JsonValueKind.Object && el.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number
                    ? value.GetInt64()
                    : null;
            static string? ReadJsonObject(JsonElement el, string name) =>
                el.ValueKind == JsonValueKind.Object && el.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Object
                    ? value.GetRawText()
                    : null;

            var delivery = ReadJsonObject(obj, "shipping_details");
            if (delivery is null && obj.TryGetProperty("collected_information", out var collected))
                delivery = ReadJsonObject(collected, "shipping_details");

            await using var cmd = new NpgsqlCommand(
                "UPDATE orders SET status = $2, updated_at = now(), total_cents = $3, tax_cents = $4, shipping_cents = $5, customer_details = $6, shipping_details = $7, paid_at = CASE WHEN $2 = 'paid' THEN now() ELSE paid_at END WHERE id = $1",
                connectionHandle, tx);
            cmd.Parameters.AddWithValue(orderId);
            cmd.Parameters.AddWithValue(nextStatus);
            cmd.Parameters.AddWithValue(NpgsqlDbType.Bigint, (object?)ReadAmount(obj, "amount_total") ?? DBNull.Value);
            cmd.Parameters.AddWithValue(NpgsqlDbType.Bigint, (object?)ReadAmount(totals, "amount_tax") ?? DBNull.Value);
            cmd.Parameters.AddWithValue(NpgsqlDbType.Bigint, (object?)ReadAmount(totals, "amount_shipping") ?? DBNull.Value);
            cmd.Parameters.AddWithValue(NpgsqlDbType.Jsonb, (object?)ReadJsonObject(obj, "customer_details") ?? DBNull.Value);
            cmd.Parameters.AddWithValue(NpgsqlDbType.Jsonb, (object?)delivery ?? DBNull.Value);
            await cmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return Results.Ok();
    }
    catch (Exception ex) when (ex is not OperationCanceledException)
    {
        logger.LogError(ex, "Stripe webhook processing failed");
        return Results.StatusCode(StatusCodes.Status500InternalServerError);
    }
});

// All one-off catalog SQL is parameterized and returns only published entries.
// Draft products and contact data are never accessible from these public endpoints.
app.MapGet("/api/products", async (HttpRequest request, CatalogStore catalog, CancellationToken ct) =>
{
    var status = request.Query["status"].ToString();
    if (status is not ("available" or "sold"))
        return Results.BadRequest(new { error = "status must be available or sold" });
    var search = request.Query["search"].ToString().Trim();
    var category = request.Query["category"].ToString().Trim();
    var species = request.Query["species"].ToString().Trim();
    var sort = request.Query["sort"].ToString();
    if (search.Length > 120 || category.Length > 80 || species.Length > 120)
        return Results.BadRequest(new { error = "A search filter is too long." });
    var page = int.TryParse(request.Query["page"], out var parsedPage)
        ? Math.Clamp(parsedPage, 1, 10000) : 1;
    var size = int.TryParse(request.Query["pageSize"], out var parsedSize)
        ? Math.Clamp(parsedSize, 1, 50) : 12;
    return Results.Ok(await catalog.SearchAsync(status, search, category, species, sort, page, size, ct));
});
app.MapGet("/api/products/facets", async (HttpRequest request, CatalogStore catalog, CancellationToken ct) =>
{
    var status = request.Query["status"].ToString();
    if (status is not ("available" or "sold"))
        return Results.BadRequest(new { error = "status must be available or sold" });
    return Results.Ok(await catalog.GetFacetsAsync(status, ct));
});
app.MapHub<CatalogHub>("/hubs/catalog");

app.Run();

static string GetRateLimitClientIp(HttpContext context, bool trustCaddyClientIp)
{
    // Never trust a caller-supplied X-Client-IP on Render's public web service.
    // The flag is enabled ONLY for local Compose's private API behind Caddy.
    if (trustCaddyClientIp)
    {
        var fromProxy = context.Request.Headers["X-Client-IP"].ToString();
        if (IPAddress.TryParse(fromProxy, out var trusted)) return trusted.ToString();
    }
    return context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
}

// Allows future ASP.NET integration tests to reference the minimal API entrypoint.
public partial class Program { }
