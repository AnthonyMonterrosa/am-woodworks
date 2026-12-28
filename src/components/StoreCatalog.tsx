import { useMemo, useState } from 'react';
import { ArrowRight, RotateCcw, Search, SlidersHorizontal, Truck } from 'lucide-react';
import { filterStoreProducts, money, storeProducts, type StoreProduct } from '../lib/commerce';

const sorts = [
  ['featured', 'Featured'],
  ['price-low', 'Price: low to high'],
  ['price-high', 'Price: high to low'],
  ['name', 'Name: A–Z'],
] as const;

export default function StoreCatalog({ products = storeProducts }: { products?: StoreProduct[] }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('featured');

  const categories = useMemo(
    () => Array.from(new Set(products.map(p => p.category))).sort((a, b) => a.localeCompare(b)),
    [products],
  );

  const visible = useMemo(
    () => filterStoreProducts(products, { search, category, sort }),
    [products, search, category, sort],
  );

  const hasFilters = Boolean(search.trim() || category || sort !== 'featured');

  function reset() {
    setSearch('');
    setCategory('');
    setSort('featured');
  }

  return (
    <div className="catalog">
      <div className="catalog-toolbar" aria-label="Product search and filters">
        <label className="catalog-search">
          <span className="visually-hidden">Search made-to-order products</span>
          <Search size={20} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search by product, wood species, or detail…"
            value={search}
            onChange={event => setSearch(event.target.value)}
            maxLength={120}
          />
        </label>
        <div className="catalog-filters catalog-filters-two">
          <label>
            <span>Category</span>
            <select value={category} onChange={event => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {categories.map(value => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Sort by</span>
            <select value={sort} onChange={event => setSort(event.target.value)}>
              {sorts.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="catalog-meta" aria-live="polite">
        <span>
          <SlidersHorizontal size={16} aria-hidden="true" />
          {visible.length} {visible.length === 1 ? 'product' : 'products'}
        </span>
        {hasFilters && (
          <button type="button" onClick={reset}>
            Clear filters <RotateCcw size={15} aria-hidden="true" />
          </button>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="catalog-empty">
          <h2>No products match your search</h2>
          <p>Try a different keyword or clear your filters to see every made-to-order design.</p>
          <button type="button" className="button-secondary" onClick={reset}>
            Clear filters <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="product-list">
          {visible.map(product => {
            const hero = product.media[0];
            const woodGroup = product.options.find(option => option.id === 'wood');
            const sizeGroup = product.options.find(option => option.id === 'size');
            return (
              <article className="product-row store-product-row" key={product.id}>
                <a className="product-thumb store-thumb-link" href={`/products/${product.id}/`}>
                  {hero ? (
                    <img src={hero.src} alt={hero.alt} width={hero.width} height={hero.height} loading="lazy" />
                  ) : (
                    <div className="product-placeholder" role="img" aria-label="Product photo forthcoming">
                      <span>AM</span>
                      <small>PHOTO COMING SOON</small>
                    </div>
                  )}
                </a>

                <div className="product-copy">
                  <div className="product-overline">
                    <span>{product.category}</span>
                    <span className="separator-dot" />
                    <span>Made to order</span>
                  </div>
                  <h2>
                    <a className="product-title-link" href={`/products/${product.id}/`}>
                      {product.name}
                    </a>
                  </h2>
                  <p className="product-summary">{product.summary}</p>
                  <dl className="product-facts">
                    {sizeGroup && (
                      <div>
                        <dt>Sizes</dt>
                        <dd>{sizeGroup.values.map(v => v.label.split('—')[0].trim()).join(' / ')}</dd>
                      </div>
                    )}
                    {woodGroup && (
                      <div>
                        <dt>Hardwoods</dt>
                        <dd className="swatch-row-inline">
                          {woodGroup.values.map(wood => (
                            <span className="wood-chip" key={wood.id}>
                              {wood.swatch && (
                                <span
                                  className="wood-dot"
                                  style={{ backgroundColor: wood.swatch }}
                                  aria-hidden="true"
                                />
                              )}
                              {wood.label}
                            </span>
                          ))}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>

                <div className="product-aside">
                  <span className="free-shipping-badge">
                    <Truck size={13} aria-hidden="true" /> Free US shipping
                  </span>
                  <strong className="product-price">From {money(product.basePriceCents)}</strong>
                  <a className="product-cta" href={`/products/${product.id}/`}>
                    Configure &amp; order <ArrowRight size={17} aria-hidden="true" />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
