import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import HeroCarousel from '../src/components/HeroCarousel';
import Catalog, { formatPrice } from '../src/components/Catalog';
import StoreCatalog from '../src/components/StoreCatalog';
import ProductConfigurator from '../src/components/ProductConfigurator';
import {
  addLine,
  cartTotal,
  defaultSelection,
  priceSelection,
  storeProducts,
} from '../src/lib/commerce';
import { slides } from '../src/data/portfolio';

const html = (element: ReactElement) => renderToStaticMarkup(element);

describe('AM Woodworks public UI', () => {
  it('displays prices without rounding away cents', () => {
    expect(formatPrice(1099)).toBe('$10.99');
    expect(formatPrice(1000)).toBe('$10.00');
  });
  it('offers three accessible portfolio slides with arrow and square controls', () => {
    const markup = html(<HeroCarousel />);
    expect(slides).toHaveLength(3);
    expect(markup).toContain('Previous photo');
    expect(markup).toContain('Next photo');
    expect(markup).toContain('Go to photo 1');
    expect(markup).toContain('aria-roledescription="carousel"');
  });
  it('has search, material/category filters and sorting for either one-off catalog status', () => {
    for (const status of ['available', 'sold'] as const) {
      const markup = html(<Catalog status={status} />);
      expect(markup).toContain('Search products');
      expect(markup).toContain('Category');
      expect(markup).toContain('Wood species');
      expect(markup).toContain('Sort by');
    }
  });
  it('renders the made-to-order store catalog and valet tray configurator', () => {
    const catalogMarkup = html(<StoreCatalog />);
    expect(catalogMarkup).toContain('Solid Wood Phone Valet Tray');
    expect(catalogMarkup).toContain('From $31.99');
    expect(catalogMarkup).toContain('Made to order');

    const tray = storeProducts[0];
    const pdpMarkup = html(<ProductConfigurator product={tray} />);
    expect(pdpMarkup).toContain('$31.99');
    expect(pdpMarkup).toContain('Ebonized White Oak');
    expect(pdpMarkup).toContain('Ambrosia Maple');
    expect(pdpMarkup).toContain('Custom laser engraving');
  });
  it('computes exact option pricing and validates optional laser engraving text', () => {
    const tray = storeProducts[0];
    const base = defaultSelection(tray);
    expect(priceSelection(tray, base).cents).toBe(3199);
    expect(priceSelection(tray, { size: '228mm', wood: 'walnut', engraving: 'none' }).cents).toBe(3599);
    expect(priceSelection(tray, { size: '268mm', wood: 'maple', engraving: 'none' }).cents).toBe(3599);
    expect(priceSelection(tray, { size: '268mm', wood: 'ebonized-white-oak', engraving: 'none' }).cents).toBe(3999);
    expect(() =>
      priceSelection(tray, { size: '268mm', wood: 'walnut', engraving: 'custom-text' }, ''),
    ).toThrow(/engraved/i);
    const engraved = priceSelection(
      tray,
      { size: '268mm', wood: 'walnut', engraving: 'custom-text' },
      'Hannah',
    );
    expect(engraved.cents).toBe(4799);
    expect(engraved.labels).toContain('Engraving Text: "Hannah"');

    let cart = addLine([], tray, base, 1);
    cart = addLine(cart, tray, { size: '268mm', wood: 'walnut', engraving: 'custom-text' }, 2, 'Hannah');
    expect(cart).toHaveLength(2);
    expect(cartTotal(cart)).toBe(3199 + 4799 * 2);
  });
});
