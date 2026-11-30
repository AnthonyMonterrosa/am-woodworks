import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, RotateCcw, Search, SlidersHorizontal, RefreshCw } from 'lucide-react';

export type CatalogStatus = 'available' | 'sold';
type Product = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  category: string;
  woodSpecies: string;
  finish: string;
  dimensions: string;
  status: CatalogStatus;
  priceCents: number | null;
  inventory: number;
  imageUrl: string | null;
  createdAt: string;
  soldAt: string | null;
  isDemo: boolean;
};
type CatalogResponse = { items: Product[]; total: number; page: number; pageSize: number };
type Facets = { categories: string[]; woodSpecies: string[] };

const base = (import.meta.env.PUBLIC_API_BASE_URL ?? '').replace(/\/$/, '');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const formatPrice = (cents: number) => money.format(cents / 100);
const sorts = [
  ['newest', 'Newest first'],
  ['oldest', 'Oldest first'],
  ['title', 'Name: A–Z'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
] as const;

export default function Catalog({ status }: { status: CatalogStatus }) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('');
  const [species, setSpecies] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [facets, setFacets] = useState<Facets>({ categories: [], woodSpecies: [] });
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 280);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => { setPage(1); }, [debouncedSearch, category, species, sort, status]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${base}/api/products/facets?status=${status}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load filters');
        return response.json() as Promise<Facets>;
      })
      .then(setFacets)
      .catch(() => { /* The catalog still works if facet discovery is unavailable. */ });
    return () => controller.abort();
  }, [status, revision]);

  const params = useMemo(() => {
    const query = new URLSearchParams({ status, page: String(page), pageSize: '12', sort });
    if (debouncedSearch) query.set('search', debouncedSearch);
    if (category) query.set('category', category);
    if (species) query.set('species', species);
    return query.toString();
  }, [status, page, sort, debouncedSearch, category, species]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetch(`${base}/api/products?${params}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(`Catalog is temporarily unavailable (${response.status}).`);
        return response.json() as Promise<CatalogResponse>;
      })
      .then(result => { setData(result); setLoading(false); })
      .catch(e => {
        if (controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'Could not load the catalog.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [params, revision]);

  // The backend listens to PostgreSQL NOTIFY and rebroadcasts updates over SignalR.
  // Direct SQL inventory edits therefore update open catalog pages too.
  useEffect(() => {
    let disposed = false;
    let connection: import('@microsoft/signalr').HubConnection | undefined;
    void import('@microsoft/signalr').then(async ({ HubConnectionBuilder, LogLevel }) => {
      if (disposed) return;
      connection = new HubConnectionBuilder()
        .withUrl(`${base}/hubs/catalog`, { withCredentials: false })
        .withAutomaticReconnect()
        .configureLogging(LogLevel.Error)
        .build();
      connection.on('catalogChanged', () => { setRevision(n => n + 1); });
      connection.onreconnected(() => setRevision(n => n + 1));
      try { await connection.start(); } catch { /* Search and manual refresh still work if real-time is unavailable. */ }
      if (disposed) await connection.stop();
    }).catch(() => { /* Browser continues with the HTTP fallback. */ });
    // Regular refresh as a fallback if WebSockets are unavailable or disconnected.
    const interval = window.setInterval(() => setRevision(n => n + 1), 60_000);
    return () => { disposed = true; window.clearInterval(interval); if (connection) void connection.stop(); };
  }, []);

  const reset = useCallback(() => {
    setSearch(''); setCategory(''); setSpecies(''); setSort('newest'); setPage(1);
  }, []);
  const hasFilters = Boolean(search || category || species || sort !== 'newest');
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return <div className="catalog">
    <div className="catalog-toolbar" aria-label="Catalog search and filters">
      <label className="catalog-search">
        <span className="visually-hidden">Search products</span>
        <Search size={20} aria-hidden="true" />
        <input type="search" placeholder="Search by name, wood, or detail…" value={search}
          onChange={event => setSearch(event.target.value)} maxLength={120} />
      </label>
      <div className="catalog-filters">
        <label><span>Category</span><select value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>
          {facets.categories.map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
        <label><span>Wood species</span><select value={species} onChange={event => setSpecies(event.target.value)}>
          <option value="">All woods</option>
          {facets.woodSpecies.map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
        <label><span>Sort by</span><select value={sort} onChange={event => setSort(event.target.value)}>
          {sorts.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
      </div>
    </div>
    <div className="catalog-meta" aria-live="polite">
      <span><SlidersHorizontal size={16} aria-hidden="true" />{loading ? 'Loading pieces…' : `${data?.total ?? 0} ${data?.total === 1 ? 'piece' : 'pieces'}`}</span>
      {hasFilters && <button type="button" onClick={reset}>Clear filters <RotateCcw size={15} aria-hidden="true" /></button>}
    </div>
    {error ? <div className="catalog-empty" role="alert"><h2>We couldn't load the collection.</h2><p>{error}</p><button className="button-secondary" type="button" onClick={() => setRevision(n => n + 1)}>Try again <RefreshCw size={16}/></button></div> : null}
    {!error && loading && !data ? <div className="catalog-loading" role="status">Loading the collection…</div> : null}
    {!error && data && data.items.length === 0 && !loading ? <div className="catalog-empty">
      <span className="eyebrow dark">NOTHING HERE JUST YET</span>
      <h2>{hasFilters ? 'No pieces match your search.' : status === 'available' ? 'New work is on its way.' : 'The archive is growing.'}</h2>
      <p>{hasFilters ? 'Try a different search or clear your filters.' : status === 'available'
        ? 'New pieces will appear here as they are completed. Reach out to discuss a custom commission.'
        : 'Sold and completed pieces will appear here as the collection develops.'}</p>
      {hasFilters ? <button type="button" className="button-secondary" onClick={reset}>Clear filters <ArrowRight size={17}/></button>
        : <a className="button-secondary" href="/contact/">Discuss custom work <ArrowRight size={17}/></a>}
    </div> : null}
    {!error && data && data.items.length > 0 && <div className={`product-list${loading ? ' is-refreshing' : ''}`} aria-busy={loading}>
      {data.items.map(item => <article className="product-row" key={item.id}>
        <div className="product-thumb">
          {item.imageUrl ? <img src={item.imageUrl} alt={`${item.title} — ${item.woodSpecies}`} loading="lazy" />
            : <div className="product-placeholder" role="img" aria-label="Product image forthcoming"><span>AM</span><small>PHOTO COMING SOON</small></div>}
        </div>
        <div className="product-copy">
          <div className="product-overline"><span>{item.category}</span><span className="separator-dot" />{item.woodSpecies}</div>
          <h2>{item.title}</h2>
          <p className="product-summary">{item.summary}</p>
          <dl className="product-facts">
            {item.dimensions && <div><dt>Dimensions</dt><dd>{item.dimensions}</dd></div>}
            {item.finish && <div><dt>Finish</dt><dd>{item.finish}</dd></div>}
          </dl>
          {item.isDemo && <p className="demo-note">Demonstration record — not an actual completed order or offer.</p>}
        </div>
        <div className="product-aside">
          {status === 'available' ? <>
            <span className="product-status">{item.inventory > 0 ? `${item.inventory} ${item.inventory === 1 ? 'piece' : 'pieces'} available` : 'Currently unavailable'}</span>
            <strong className="product-price">{item.priceCents === null ? 'Price on inquiry' : formatPrice(item.priceCents)}</strong>
          </> : <span className="product-status sold">Completed / Sold</span>}
          <a className="product-cta" href={`/contact/?product=${encodeURIComponent(item.slug)}`}>
            {status === 'available' ? 'Inquire about this piece' : 'Request something similar'} <ArrowRight size={17} aria-hidden="true" />
          </a>
        </div>
      </article>)}
    </div>}
    {!error && data && totalPages > 1 && <nav className="pagination" aria-label="Product pages">
      <button type="button" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Previous</button>
      <span>Page {page} of {totalPages}</span>
      <button type="button" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Next</button>
    </nav>}
  </div>;
}
