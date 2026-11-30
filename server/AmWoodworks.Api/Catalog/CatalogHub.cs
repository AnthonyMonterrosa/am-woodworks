using Microsoft.AspNetCore.SignalR;

namespace AmWoodworks.Api.Catalog;

/// <summary>Public, read-only notifications; clients refetch authoritative inventory via REST.</summary>
public sealed class CatalogHub : Hub { }
