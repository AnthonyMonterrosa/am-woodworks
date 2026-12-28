"""Ensure homepage, product copy, shipping callouts, and contrast rules stay production-ready."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class CopyRefreshTests(unittest.TestCase):
    def test_homepage_copy(self):
        home = (ROOT / 'src/pages/index.astro').read_text()
        self.assertIn('Furniture and woodwork,', home)
        self.assertNotIn('study-note', home)
        self.assertIn('Products<br/>made to order', home)
        self.assertIn('One-offs<br/>for sale', home)
        self.assertIn('Previous<br/>work', home)
        self.assertIn('Free US shipping', home)
        self.assertNotIn('Ready to find', home)

    def test_carousel_routes_and_assets(self):
        text = (ROOT / 'src/data/portfolio.ts').read_text()
        for route in ('/products/solid-wood-phone-valet-tray/', '/products-for-sale/', '/previous-products/'):
            self.assertIn(route, text)
        self.assertIn('/products/phone-valet-tray-nightstand.webp', text)

    def test_no_stock_availability_or_preview_or_sample_copy(self):
        for rel in (
            'src/pages/index.astro',
            'src/pages/cart.astro',
            'src/pages/products/index.astro',
            'src/components/StoreCatalog.tsx',
            'src/components/ProductConfigurator.tsx',
            'src/components/CartView.tsx',
            'src/styles/global.css',
        ):
            content = (ROOT / rel).read_text().lower()
            self.assertNotIn('sample', content, f'Unexpected "sample" in {rel}')
            self.assertNotIn('preview', content, f'Unexpected "preview" in {rel}')

        for rel in ('src/components/StoreCatalog.tsx', 'src/components/ProductConfigurator.tsx'):
            content = (ROOT / rel).read_text().lower()
            self.assertNotIn('in stock', content)
            self.assertNotIn('left in stock', content)
            self.assertIn('made to order', content)
            self.assertIn('free us shipping', content)

    def test_no_image_subtext_overlay_and_light_scheme_contrast(self):
        pdp = (ROOT / 'src/components/ProductConfigurator.tsx').read_text()
        self.assertNotIn('pdp-stage-bar', pdp)
        css = (ROOT / 'src/styles/global.css').read_text()
        self.assertIn('color-scheme:light', css)
        self.assertNotIn('pdp-stage-bar', css)


if __name__ == '__main__':
    unittest.main()
