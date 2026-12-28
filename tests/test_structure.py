import json
from pathlib import Path
import unittest

import yaml

ROOT = Path(__file__).resolve().parent.parent


class RepoStructureTests(unittest.TestCase):
    def test_standalone_branding(self):
        self.assertEqual((ROOT / 'src/config/site.ts').read_text().count("name: 'AM Woodworks'"), 1)
        self.assertNotIn('PocketShop.Api', (ROOT / 'server/AmWoodworks.Api/Program.cs').read_text())

    def test_render_services_independent(self):
        blueprint = yaml.safe_load((ROOT / 'render.yaml').read_text())
        services = {service['name']: service for service in blueprint['services']}
        self.assertEqual(set(services), {'am-woodworks-web', 'am-woodworks-api'})
        self.assertEqual(services['am-woodworks-web']['runtime'], 'static')
        self.assertEqual(services['am-woodworks-web']['staticPublishPath'], './dist')
        self.assertEqual(services['am-woodworks-api']['runtime'], 'docker')
        self.assertEqual(services['am-woodworks-api']['healthCheckPath'], '/api/health')
        self.assertIn('--migrate-only', services['am-woodworks-api']['preDeployCommand'])
        # The other Blueprint owns the single Postgres instance.
        self.assertNotIn('databases', blueprint)
        api = services['am-woodworks-api']
        env = {variable['key']: variable for variable in api['envVars']}
        self.assertEqual(env['DATABASE_URL'], {'key': 'DATABASE_URL', 'sync': False})
        self.assertEqual(env['STOREFRONT_URL'], {'key': 'STOREFRONT_URL', 'value': 'https://am-woodworks.com'})
        self.assertEqual(env['COMMERCE_ENABLED'], {'key': 'COMMERCE_ENABLED', 'value': 'false'})
        for secret_key in ('STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_SHIPPING_RATE_ID'):
            self.assertEqual(env[secret_key], {'key': secret_key, 'sync': False})
        self.assertIn('CREATE DATABASE amwoodworks;', (ROOT / 'DEPLOY_GITHUB_RENDER.md').read_text())

    def test_local_compose_separate_ports(self):
        compose = yaml.safe_load((ROOT / 'compose.yaml').read_text())
        self.assertEqual(compose['name'], 'am-woodworks')
        self.assertEqual(set(compose['services']), {'web', 'api', 'db'})
        self.assertIn('postgres:17-alpine', compose['services']['db']['image'])

    def test_contact_page_matches_pocket_structure(self):
        content = (ROOT / 'src/pages/contact.astro').read_text()
        self.assertIn('class="inner-hero container contact-heading"', content)
        self.assertIn('class="container form-wrap"', content)
        form = (ROOT / 'src/components/ContactForm.tsx').read_text()
        for field in ['name="name"', 'name="preferredContact"', 'name="email"',
                      'name="phone"', 'name="message"', 'name="attachment"']:
            self.assertIn(field, form)
        self.assertIn('event.preventDefault()', form)
        self.assertIn('productInterest', form)

    def test_requested_routes(self):
        for rel in (
            'index.astro',
            'contact.astro',
            'previous-products.astro',
            'products-for-sale.astro',
            'cart.astro',
            'products/index.astro',
            'products/[id].astro',
            'checkout/success.astro',
        ):
            self.assertTrue((ROOT / 'src/pages' / rel).is_file(), f'Missing route {rel}')

    def test_carousel_interactions(self):
        code = (ROOT / 'src/components/HeroCarousel.tsx').read_text()
        for feature in ('onPointerDown', 'onPointerMove', 'onPointerUp', 'aria-pressed',
                        'ArrowRight', 'ArrowLeft', 'Home', 'End'):
            self.assertIn(feature, code)

    def test_catalog_sql_and_notifications(self):
        migration = (ROOT / 'server/AmWoodworks.Api/Migrations/202611060002_CreateProductCatalog.cs').read_text()
        self.assertIn('CREATE TABLE products', migration)
        self.assertIn('CREATE TRIGGER tr_amw_catalog_changed', migration)
        self.assertIn('pg_notify', migration)
        orders_migration = (ROOT / 'server/AmWoodworks.Api/Migrations/202612270001_CreateStoreOrders.cs').read_text()
        self.assertIn('CREATE TABLE IF NOT EXISTS orders', orders_migration)
        self.assertIn('CREATE TABLE IF NOT EXISTS stripe_events', orders_migration)
        api = (ROOT / 'server/AmWoodworks.Api/Program.cs').read_text()
        for snippet in (
            'app.MapHub<CatalogHub>',
            'app.MapGet("/api/products"',
            'app.MapGet("/api/products/facets"',
            'app.MapPost("/api/contact"',
            'app.MapPost("/api/checkout"',
            'app.MapGet("/api/orders/session/{sessionId}"',
            'app.MapPost("/api/stripe/webhook"',
            '["automatic_tax[enabled]"] = "true"',
            'tax_behavior',
            'tax_code',
        ):
            self.assertIn(snippet, api)

    def test_store_catalog_sync_and_phone_valet_tray(self):
        frontend_raw = (ROOT / 'src/data/store-products.json').read_text()
        backend_raw = (ROOT / 'server/AmWoodworks.Api/store-products.json').read_text()
        self.assertEqual(frontend_raw, backend_raw, 'Frontend and API store-products.json must stay identical')
        products = json.loads(frontend_raw)
        self.assertEqual(len(products), 1)
        tray = products[0]
        self.assertEqual(tray['id'], 'solid-wood-phone-valet-tray')
        self.assertEqual(tray['basePriceCents'], 3199)
        self.assertIs(tray['published'], False)
        options = {opt['id']: {v['id']: v for v in opt['values']} for opt in tray['options']}
        self.assertEqual(options['size']['228mm']['priceDeltaCents'], 0)
        self.assertEqual(options['size']['268mm']['priceDeltaCents'], 400)
        self.assertEqual(options['wood']['cherry']['priceDeltaCents'], 0)
        self.assertEqual(options['wood']['maple']['priceDeltaCents'], 0)
        self.assertEqual(options['wood']['walnut']['priceDeltaCents'], 400)
        self.assertEqual(options['wood']['ebonized-white-oak']['priceDeltaCents'], 400)
        self.assertEqual(options['wood']['ambrosia-maple']['priceDeltaCents'], 400)
        self.assertEqual(options['engraving']['none']['priceDeltaCents'], 0)
        self.assertEqual(options['engraving']['custom-text']['priceDeltaCents'], 800)
        self.assertTrue(options['engraving']['custom-text'].get('requiresText'))
        self.assertEqual(len(tray['media']), 6)
        for media in tray['media']:
            img = ROOT / 'public' / media['src'].lstrip('/')
            self.assertTrue(img.is_file(), f'Missing product photo {img}')
            self.assertGreater(img.stat().st_size, 10_000)

    def test_images_locally_present(self):
        for basename in ('walnut-table-study.webp', 'walnut-monitor-stand-study.webp', 'end-grain-board-study.webp'):
            p = ROOT / 'public/portfolio' / basename
            self.assertTrue(p.is_file())
            self.assertGreater(p.stat().st_size, 10_000)

    def test_no_real_credentials(self):
        blueprint = (ROOT / 'render.yaml').read_text()
        for forbidden in ('sk_live_', 'whsec_', 'postgresql://'):
            self.assertNotIn(forbidden, blueprint)


if __name__ == '__main__':
    unittest.main()
