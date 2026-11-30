from pathlib import Path
import re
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
        dbvar = next(variable for variable in api['envVars'] if variable['key'] == 'DATABASE_URL')
        self.assertEqual(dbvar, {'key': 'DATABASE_URL', 'sync': False})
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
        for name in ('index', 'contact', 'previous-products', 'products-for-sale'):
            self.assertTrue((ROOT / 'src/pages' / f'{name}.astro').is_file())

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
        api = (ROOT / 'server/AmWoodworks.Api/Program.cs').read_text()
        self.assertIn('app.MapHub<CatalogHub>', api)
        self.assertIn('app.MapGet("/api/products"', api)
        self.assertIn('app.MapGet("/api/products/facets"', api)
        self.assertIn('app.MapPost("/api/contact"', api)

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
