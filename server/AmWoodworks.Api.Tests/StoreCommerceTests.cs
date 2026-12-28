using System.Security.Cryptography;
using System.Text;
using AmWoodworks.Api.Commerce;
using Xunit;

namespace AmWoodworks.Api.Tests;

public sealed class StoreCommerceTests
{
    private static StoreProduct BuildValetTray(bool published = true, string? taxCode = "txcd_99999999") => new(
        "solid-wood-phone-valet-tray",
        "Solid Wood Phone Valet Tray",
        3199,
        published,
        taxCode,
        new StoreEngravingConfig("engraving", "custom-text", 80),
        [
            new StoreOption("size", "Size", [
                new StoreOptionValue("228mm", "Standard — 228 mm (9.0\" × 5.0\")", 0),
                new StoreOptionValue("268mm", "Extra Long — 268 mm (10.6\" × 5.0\")", 800),
            ]),
            new StoreOption("wood", "Wood Species", [
                new StoreOptionValue("cherry", "Cherry", 0),
                new StoreOptionValue("maple", "Maple", 0),
                new StoreOptionValue("walnut", "Walnut", 400),
                new StoreOptionValue("ebonized-white-oak", "Ebonized White Oak", 400),
                new StoreOptionValue("ambrosia-maple", "Ambrosia Maple", 400),
            ]),
            new StoreOption("engraving", "Laser Engraving", [
                new StoreOptionValue("none", "No engraving", 0),
                new StoreOptionValue("custom-text", "Custom laser engraving", 800, RequiresText: true),
            ]),
        ]);

    [Theory]
    [InlineData("228mm", "cherry", "none", null, 3199)]
    [InlineData("228mm", "walnut", "none", null, 3599)]
    [InlineData("268mm", "maple", "none", null, 3999)]
    [InlineData("268mm", "ebonized-white-oak", "none", null, 4399)]
    [InlineData("228mm", "cherry", "custom-text", "Hannah", 3999)]
    [InlineData("268mm", "ambrosia-maple", "custom-text", "Love, Mom and Dad", 5199)]
    public void ComputesExactUnitPricesAndIncludesEngravingLabel(
        string size, string wood, string engraving, string? text, int expectedUnitCents)
    {
        var catalog = new StoreCatalog([BuildValetTray()]);
        var quote = catalog.GetQuote(new CheckoutInput(Guid.NewGuid(), [
            new CartItem(
                "solid-wood-phone-valet-tray",
                new Dictionary<string, string> { ["size"] = size, ["wood"] = wood, ["engraving"] = engraving },
                text,
                2)
        ]));

        Assert.Single(quote.Items);
        Assert.Equal(expectedUnitCents, quote.Items[0].UnitCents);
        Assert.Equal(expectedUnitCents * 2L, quote.Subtotal);
        Assert.Equal("txcd_99999999", quote.Items[0].TaxCode);
        if (text is not null)
            Assert.Contains($"Engraving Text: \"{text}\"", quote.Items[0].Labels);
    }

    [Fact]
    public void RejectsUnpublishedProducts()
    {
        var catalog = new StoreCatalog([BuildValetTray(published: false)]);
        Assert.Throws<ArgumentException>(() => catalog.GetQuote(new CheckoutInput(Guid.NewGuid(), [
            new CartItem(
                "solid-wood-phone-valet-tray",
                new Dictionary<string, string> { ["size"] = "228mm", ["wood"] = "cherry", ["engraving"] = "none" },
                null,
                1)
        ])));
    }

    [Fact]
    public void RejectsMissingOrDisallowedEngravingText()
    {
        var catalog = new StoreCatalog([BuildValetTray()]);
        Assert.Throws<ArgumentException>(() => catalog.GetQuote(new CheckoutInput(Guid.NewGuid(), [
            new CartItem(
                "solid-wood-phone-valet-tray",
                new Dictionary<string, string> { ["size"] = "228mm", ["wood"] = "cherry", ["engraving"] = "custom-text" },
                "   ",
                1)
        ])));
        Assert.Throws<ArgumentException>(() => catalog.GetQuote(new CheckoutInput(Guid.NewGuid(), [
            new CartItem(
                "solid-wood-phone-valet-tray",
                new Dictionary<string, string> { ["size"] = "228mm", ["wood"] = "cherry", ["engraving"] = "none" },
                "Unexpected",
                1)
        ])));
    }

    [Fact]
    public void VerifiesValidStripeWebhookSignature()
    {
        var now = new DateTimeOffset(2026, 12, 27, 12, 0, 0, TimeSpan.Zero);
        var secret = "whsec_test_example_secret";
        var payload = "{\"id\":\"evt_123\",\"type\":\"checkout.session.completed\"}";
        var ts = now.ToUnixTimeSeconds().ToString();
        var sig = Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes($"{ts}.{payload}"))).ToLowerInvariant();

        Assert.True(StripeSignature.Verify(payload, $"t={ts},v1={sig}", secret, now));
        Assert.False(StripeSignature.Verify(payload, $"t={ts},v1={sig}", secret, now.AddMinutes(10)));
        Assert.False(StripeSignature.Verify(payload + " ", $"t={ts},v1={sig}", secret, now));
    }
}
