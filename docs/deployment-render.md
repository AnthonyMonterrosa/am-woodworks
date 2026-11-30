# Render deployment: AM Woodworks (second Blueprint)

Follow **[DEPLOY_GITHUB_RENDER.md](../DEPLOY_GITHUB_RENDER.md)** for the full two-repository setup. This Blueprint is **deliberately database-free**: it creates the AM Woodworks frontend and API, but connects to a *distinct logical database* on the PostgreSQL instance managed by the Pocket Shop Blueprint.

## Prerequisite (do this before deploying)

1. Deploy the `pocket-shop` Blueprint first. It creates `pocket-shop-db` (the **only** Render Postgres instance for both websites), with default database `pocketshop`.
2. Connect to that instance via Render's PSQL Command and run **once** `CREATE DATABASE amwoodworks;`. This creates a second database on the same Postgres instance, *not* a second Render resource.
3. Copy `pocket-shop-db`'s **Internal Database URL**. Change only its final `/pocketshop` database component to `/amwoodworks`. Keep credentials and host confidential.

## Deploy the AM Woodworks Blueprint

1. Publish the extracted `am-woodworks/` folder as its own GitHub repository, with `render.yaml` at its root.
2. On Render: **New > Blueprint** → connect `am-woodworks` repository → `main` branch → deploy. Preview should show only `am-woodworks-web` and `am-woodworks-api`; **no Postgres**.
3. When Render prompts for the `DATABASE_URL` secret (`sync: false`), paste the **Internal** URL ending in `/amwoodworks`. If you are syncing an existing Blueprint and are not prompted, set the variable on `am-woodworks-api` in Render **Environment** and redeploy.
4. Verify `GET /api/health` and `GET /api/products?status=available` on the actual API URL. The catalog should start empty until real products are published.
5. Set `am-woodworks-web`'s `PUBLIC_SITE_URL` and `PUBLIC_API_BASE_URL` to the actual public frontend and API origins, and set `am-woodworks-api`'s `ALLOWED_ORIGINS` to the frontend origin. Rebuild static site after changing `PUBLIC_*` settings; redeploy API if CORS changes.
6. Test a contact submission and confirm that its record appears in the `amwoodworks` database, not `pocketshop`. Attach a custom domain to the static site if desired; update CORS and canonical URL accordingly.

## How the production app works

- Static Astro/React frontend hosted for free on Render's CDN.
- A separate always-on ASP.NET Core 10 Docker API, listening on port 10000 as configured by the Blueprint.
- `preDeployCommand: dotnet AmWoodworks.Api.dll --migrate-only` runs **only** the AM Woodworks EF migrations in logical DB `amwoodworks`. This includes the `products` catalog and PostgreSQL `LISTEN/NOTIFY` trigger; SignalR broadcasts catalog updates.
- Do not run `db/catalog-product-schema.sql` on top of the canonical EF migrations.
- A public API base URL is needed because Render static sites do not reverse-proxy requests to the API automatically. The browser connects to AM Woodworks's own API and SignalR `/hubs/catalog`, not Pocket Shop's API.
- Local `docker compose up` still uses AM Woodworks's independent development Postgres container; the production shared instance does not change local development.

## Separation and operating cost

This site has its own API code, deployments, EF migration history, tables, and SQL database (`amwoodworks`). It shares the **physical Postgres instance** and default database login with Pocket Shop to save the $6/month second-instance cost. This is logical separation, **not independent DB-server availability or separate default login privileges**. If stronger access isolation is needed later, provision a separate PostgreSQL role with restricted grants.

The API is approximately $7/month on the specified Starter plan. No additional managed Postgres resource should appear for this Blueprint. Configure monitoring, backups, and Render external DB IP restrictions before launch. The site currently supports inquiries and a product catalog; live payment checkout is **not implemented**. Do not list the site's portfolio design studies as delivered client work.
