using Microsoft.EntityFrameworkCore;
using AmWoodworks.Api.Contact;
using AmWoodworks.Api.Data;
using Xunit;

namespace AmWoodworks.Api.Tests;

public sealed class ContactValidationTests
{
    [Theory]
    [InlineData("email", "person@example.com", "")]
    [InlineData("phone", "", "+1 (330) 555-0199")]
    public void Accepts_Only_The_Selected_Contact_Method(string preferred, string email, string phone)
    {
        var input = new ContactInput("Example", preferred, email, phone, "Please call me.", null);
        Assert.Null(ContactValidation.ErrorFor(input));
    }

    [Fact]
    public void Rejects_An_Invalid_Phone()
    {
        var input = new ContactInput("Example", "phone", "", "123", "Hello", null);
        Assert.NotNull(ContactValidation.ErrorFor(input));
    }

    [Fact]
    public void Rejects_An_Invalid_Product_Slug()
    {
        var input = new ContactInput("Example", "email", "person@example.com", "", "Hello", "<script>");
        Assert.NotNull(ContactValidation.ErrorFor(input));
    }

    [Fact]
    public void Uses_Six_Tables_With_Primary_Keys_And_Indexed_Foreign_Keys()
    {
        var options = new DbContextOptionsBuilder<ContactsDbContext>()
            .UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options;
        using var db = new ContactsDbContext(options);
        var entities = db.Model.GetEntityTypes().ToList();
        Assert.Equal(6, entities.Count);
        Assert.All(entities, entity =>
        {
            var pk = entity.FindPrimaryKey();
            Assert.NotNull(pk);
            foreach (var fk in entity.GetForeignKeys())
            {
                var covering = entity.GetIndexes().Any(index =>
                    index.Properties.Take(fk.Properties.Count).SequenceEqual(fk.Properties));
                var coveredByPk = pk!.Properties.Take(fk.Properties.Count).SequenceEqual(fk.Properties);
                Assert.True(covering || coveredByPk, $"Missing leading-column FK index on {entity.DisplayName()}");
            }
        });
    }
}
