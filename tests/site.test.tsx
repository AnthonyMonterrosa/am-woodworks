import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import HeroCarousel from '../src/components/HeroCarousel';
import Catalog, { formatPrice } from '../src/components/Catalog';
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
  it('has search, material/category filters and sorting for either catalog status', () => {
    for (const status of ['available', 'sold'] as const) {
      const markup = html(<Catalog status={status} />);
      expect(markup).toContain('Search products');
      expect(markup).toContain('Category');
      expect(markup).toContain('Wood species');
      expect(markup).toContain('Sort by');
    }
  });
});
