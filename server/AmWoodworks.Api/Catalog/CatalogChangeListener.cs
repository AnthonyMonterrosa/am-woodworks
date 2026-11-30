using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using Npgsql;

namespace AmWoodworks.Api.Catalog;

/// <summary>
/// Every API instance LISTENs for catalog updates, including direct changes made with psql.
/// PostgreSQL commits the notification with the transaction; no phantom updates are pushed.
/// </summary>
public sealed class CatalogChangeListener(
    NpgsqlDataSource dataSource,
    IHubContext<CatalogHub> hub,
    ILogger<CatalogChangeListener> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var connection = await dataSource.OpenConnectionAsync(stoppingToken);
                var pending = new ConcurrentQueue<string>();
                connection.Notification += (_, notification) => pending.Enqueue(notification.Payload);
                await using (var command = new NpgsqlCommand("LISTEN amw_catalog_changed", connection))
                    await command.ExecuteNonQueryAsync(stoppingToken);

                while (!stoppingToken.IsCancellationRequested)
                {
                    await connection.WaitAsync(stoppingToken);
                    while (pending.TryDequeue(out var productId))
                        await hub.Clients.All.SendAsync("catalogChanged", new { productId }, stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception error)
            {
                logger.LogWarning(error, "Catalog LISTEN connection interrupted; reconnecting");
                try { await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken); }
                catch (OperationCanceledException) { break; }
            }
        }
    }
}
