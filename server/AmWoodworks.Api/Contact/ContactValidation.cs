using System.Net.Mail;
using System.Text.RegularExpressions;

namespace AmWoodworks.Api.Contact;

public sealed record ContactInput(
    string Name,
    string PreferredContact,
    string Email,
    string Phone,
    string Message,
    string? ProductInterest
);

public static partial class ContactValidation
{
    [GeneratedRegex("^\\+?[0-9 .()\\-]{7,32}$", RegexOptions.CultureInvariant)]
    private static partial Regex PhonePattern();

    [GeneratedRegex("^[a-z0-9-]{1,80}$", RegexOptions.CultureInvariant)]
    private static partial Regex ProductSlugPattern();

    public static string? ErrorFor(ContactInput input)
    {
        if (input.Name.Length is < 1 or > 120) return "Enter a name of up to 120 characters.";
        if (input.Message.Length is < 1 or > 5000) return "Enter a message of up to 5,000 characters.";
        if (input.PreferredContact is not ("email" or "phone")) return "Choose email or phone.";

        if (input.PreferredContact == "email")
        {
            if (input.Email.Length is < 3 or > 254 || !MailAddress.TryCreate(input.Email, out var address) ||
                (address is null || address.Address != input.Email) || !input.Email.Contains('.', StringComparison.Ordinal))
                return "Enter a valid email address.";
        }
        else
        {
            if (!PhonePattern().IsMatch(input.Phone) || input.Phone.Count(char.IsDigit) < 7)
                return "Enter a valid phone number.";
        }

        if (input.ProductInterest is { Length: > 0 } && !ProductSlugPattern().IsMatch(input.ProductInterest))
            return "The selected product is invalid.";
        return null;
    }
}
