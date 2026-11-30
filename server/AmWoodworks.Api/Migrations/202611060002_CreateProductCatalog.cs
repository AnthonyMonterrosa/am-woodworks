using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using AmWoodworks.Api.Data;

#nullable disable
namespace AmWoodworks.Api.Migrations;

[DbContext(typeof(ContactsDbContext))]
[Migration("202611060002_CreateProductCatalog")]
public sealed class CreateProductCatalog : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Raw SQL because the contact storage retains its original EF entity model.
        // The catalog is queried with parameterized Npgsql SQL for flexible filtering.
        migrationBuilder.Sql(@"
CREATE TABLE products (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug varchar(80) NOT NULL UNIQUE,
    title varchar(160) NOT NULL,
    summary varchar(400) NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    category varchar(80) NOT NULL DEFAULT 'Furniture',
    wood_species varchar(120) NOT NULL DEFAULT '',
    finish varchar(120) NOT NULL DEFAULT '',
    dimensions varchar(160) NOT NULL DEFAULT '',
    status varchar(20) NOT NULL DEFAULT 'draft',
    price_cents bigint NULL,
    inventory_quantity integer NOT NULL DEFAULT 0,
    image_url text NULL,
    is_published boolean NOT NULL DEFAULT false,
    is_demo boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    sold_at timestamptz NULL,
    CONSTRAINT ck_products_status CHECK (status IN ('draft', 'available', 'sold')),
    CONSTRAINT ck_products_inventory CHECK (inventory_quantity >= 0),
    CONSTRAINT ck_products_price CHECK (price_cents IS NULL OR price_cents >= 0),
    CONSTRAINT ck_products_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
CREATE INDEX ix_products_status_published ON products(status, is_published, created_at DESC);
CREATE INDEX ix_products_filter ON products(status, category, wood_species);
CREATE OR REPLACE FUNCTION amw_catalog_changed_trigger() RETURNS trigger
LANGUAGE plpgsql AS $function$
BEGIN
    PERFORM pg_notify('amw_catalog_changed',
        (CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END)::text);
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
$function$;
CREATE TRIGGER tr_amw_catalog_changed
AFTER INSERT OR UPDATE OR DELETE ON products
FOR EACH ROW EXECUTE FUNCTION amw_catalog_changed_trigger();
");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
DROP TRIGGER IF EXISTS tr_amw_catalog_changed ON products;
DROP FUNCTION IF EXISTS amw_catalog_changed_trigger();
DROP TABLE IF EXISTS products;
");
    }
}
