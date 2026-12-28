using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using AmWoodworks.Api.Data;

#nullable disable
namespace AmWoodworks.Api.Migrations;

[DbContext(typeof(ContactsDbContext))]
[Migration("202612270001_CreateStoreOrders")]
public sealed class CreateStoreOrders : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
CREATE TABLE IF NOT EXISTS orders (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    cart_hash text NOT NULL,
    items jsonb NOT NULL,
    subtotal_cents bigint NOT NULL CHECK (subtotal_cents > 0),
    currency text NOT NULL DEFAULT 'usd',
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
    stripe_session_id text UNIQUE,
    stripe_checkout_url text,
    total_cents bigint,
    tax_cents bigint,
    shipping_cents bigint,
    customer_details jsonb,
    shipping_details jsonb,
    paid_at timestamptz
);
CREATE TABLE IF NOT EXISTS stripe_events (
    id text PRIMARY KEY,
    processed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_status_created_idx ON orders(status, created_at);
");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
DROP INDEX IF EXISTS orders_status_created_idx;
DROP TABLE IF EXISTS stripe_events;
DROP TABLE IF EXISTS orders;
");
    }
}
