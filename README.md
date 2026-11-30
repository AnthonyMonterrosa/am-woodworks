# AM Woodworks

Personal GitHub repository setup and Render deployment: [DEPLOY_GITHUB_RENDER.md](DEPLOY_GITHUB_RENDER.md). The `main` branch is the production source.

Independent premium woodworking storefront for **AM Woodworks**, built using the same stack and deployment model as the recovered Pocket Shop application. This is a **separate app / separate logical database** intended for a separate LLC. The production database `amwoodworks` shares one managed Render PostgreSQL server with Pocket Shop, but does not share Pocket Shop tables, migration history, or API runtime.

## Architecture

- **Astro 7 + React 19 + TypeScript** — fully static HTML/CSS/JS deployed to Render CDN. No Node web server required in production.
- **ASP.NET Core 10** — long-running Dockerized backend: contact submissions, catalog search/facets, real-time product change broadcasts.
- **PostgreSQL 17** — the `amwoodworks` logical database on a **single shared managed Render PostgreSQL instance**; contact data & attachments stored via EF migrations, public catalog stored in `products` via Npgsql.
- **ASP.NET Core SignalR + PostgreSQL LISTEN/NOTIFY** — updates to `products` from *any SQL client* trigger catalog refetch in connected browsers; 60-second refresh fallback.
- **Stripe Checkout / Stripe Tax Basic** — **selected for future checkout integration**, but no live charge endpoint is enabled. Shipping rules, Stripe account credentials for this separate LLC, stock reservations, and payment webhooks must be configured before accepting orders.

### Routes

| Frontend | Description |
| --- | --- |
| `/` | Dominant image carousel, drag/swipe navigation, arrows, square slide indicators |
| `/contact/` | Same layout/field sequence as recovered Pocket Shop contact page, adapted for products |
| `/products-for-sale/` | Published `available` product list with search, category, wood and sort |
| `/previous-products/` | Published `sold` product list with identical filters |

| API | Description |
| --- | --- |
| `POST /api/contact` | Contact form, 10 MB optional supported attachment, persisted to PostgreSQL |
| `GET /api/products?status=available` | Search/pagination, excludes drafts and unpublished products |
| `GET /api/products/facets?status=sold` | Current product categories and wood species |
| `GET /api/health` | Readiness incl. PostgreSQL connectivity |
| `/hubs/catalog` | SignalR notification endpoint; browser refetches catalog on changes |

## Local quick start

1. Copy `.env.example` to `.env`, change `POSTGRES_PASSWORD`.
2. Run `docker compose up --build -d` — serves static website at `http://localhost:8088` and the API through Caddy. PostgreSQL migrations are applied when the API starts.
3. Alternatively, run `docker compose up -d db api` then `npm ci && npm run dev`. Astro runs at `http://localhost:4321` and proxies `/api` plus `/hubs` to `localhost:8080`.
4. **Optional**: `docker compose exec -T db psql -U amwoodworks -d amwoodworks < db/seed-demo.sql` to populate three explicitly marked **design-study** demonstration listings. These never run automatically.
5. Run `npm run typecheck && npm run test && npm run build` and `dotnet publish server/AmWoodworks.Api/AmWoodworks.Api.csproj -c Release` on a machine with Node.js 24 and the .NET 10 SDK.

> For running alongside Pocket Shop, the Compose project, database volume, HTTP ports, and PostgreSQL credentials are separate. Change `WEB_HTTP_PORT`, `WEB_HTTPS_PORT`, `API_LOCAL_PORT`, and `DB_LOCAL_PORT` if they conflict with anything on your machine.

## Adding and managing products

No fake furniture listings are seeded into production. Live catalog pages start with honest empty states until you publish your actual pieces.

```sql
INSERT INTO products (
  slug, title, summary, description, category, wood_species, finish, dimensions,
  status, price_cents, inventory_quantity, image_url, is_published
) VALUES (
  'sample-walnut-side-table', 'Custom Walnut Side Table',
  'An example description — replace this before publishing.', '',
  'Tables', 'Walnut', 'Oil and wax', '500 × 500 × 500 mm',
  'draft', 25000, 1, '/images/my-actual-product.webp', false
);

-- Publish only after uploading real images and confirming inventory/price.
UPDATE products
SET status = 'available', is_published = true, updated_at = now()
WHERE slug = 'sample-walnut-side-table';

-- Update inventory through DBeaver, psql, or any SQL client;
-- PostgreSQL triggers wake SignalR clients automatically.
UPDATE products
SET inventory_quantity = 0, updated_at = now()
WHERE slug = 'sample-walnut-side-table';
```

Product photographs go in `public/images/` before a frontend rebuild; for images that change without redeploying frontend, use externally hosted object storage such as Cloudflare R2 and save its public URL in `image_url`. Render's static deploy is immutable until rebuilt.

To represent a completed/sold piece, change `status='sold'` and populate `sold_at` (inventory can be 0). Only `available` and `sold` published rows are shown. `draft` and `is_published=false` are not served.

## Database migrations

**Canonical / deployed:** EF Core migrations under `server/AmWoodworks.Api/Migrations/`. The `CreateProductCatalog` migration uses PostgreSQL DDL, checks, indexes, and a `LISTEN/NOTIFY` trigger. `db/catalog-product-schema.sql` is a plain SQL reference equivalent for inspection or standalone systems; **do not run it on a database managed by the EF migrations**, as that duplicates the catalog schema.

Render runs `dotnet AmWoodworks.Api.dll --migrate-only` prior to deployment. In local Compose, migrations run at API startup. Contact attachment blobs are in PostgreSQL, not an ephemeral Render disk.

## Deployment

Start with **[`DEPLOY_GITHUB_RENDER.md`](DEPLOY_GITHUB_RENDER.md)** for GitHub upload and the correct deployment order, then [`docs/deployment-render.md`](docs/deployment-render.md). `render.yaml` creates **only the AM Woodworks frontend and API**; it does **not** provision another Render Postgres instance. The API uses its own `amwoodworks` database on `pocket-shop-db`. By default the shared instance uses one database login, so separate logical databases do not imply separate login privileges. Do not point both apps at the same logical database or Stripe account.

## Visual assets

Three hero images were cropped from prior woodworking design-study graphics previously created for the user. They are **illustrative images, not photographs of completed client work**. They are labeled as design studies on the home page and in the source data. Replace them with actual portfolio photographs before marketing the site as an archive of finished work.

## Security and operational caveats

- In production, configure `ALLOWED_ORIGINS` to the actual static domain and use HTTPS on both sites. Never use wildcard origins with credentials.
- Keep PostgreSQL credentials private. Add private admin authentication before building a public write/admin API; editing directly with `psql` is supported.
- Contact endpoint has basic rate limiting and signature validation for allowed attachments. No email notification transport is included: forms are **stored**, not sent by email.
- Build a real checkout workflow (inventory reservation, regional shipping quotes, Stripe event verification/idempotency, returns) before enabling purchases. The catalog's inquiry CTA intentionally routes to the contact form for now.
- A full integration build requires package installation and the .NET SDK; see `docs/verification-report.md` for checks performed on this archive.
