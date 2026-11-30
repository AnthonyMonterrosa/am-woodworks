"""Ensure restrained copy edits preserve the gallery and its accurate disclaimer."""
from pathlib import Path
import unittest
ROOT=Path(__file__).resolve().parents[1]
class CopyRefreshTests(unittest.TestCase):
    def test_homepage_copy(self):
        home=(ROOT/'src/pages/index.astro').read_text()
        self.assertIn('Furniture and woodwork,',home)
        self.assertIn('design-study renderings',home)
        self.assertIn('Products<br/>for sale.',home)
        self.assertIn('Completed<br/>projects.',home)
        self.assertNotIn('Ready to find',home)
    def test_carousel_routes_and_assets(self):
        text=(ROOT/'src/data/portfolio.ts').read_text()
        for route in ('/previous-products/', '/products-for-sale/', '/contact/'):
            self.assertIn(route,text)
        self.assertIn('FURNITURE / 01',text)
        self.assertIn('End-grain boards.',text)
if __name__=='__main__':
    unittest.main()
