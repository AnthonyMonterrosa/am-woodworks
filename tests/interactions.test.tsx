import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import HeroCarousel from '../src/components/HeroCarousel';
import ContactForm from '../src/components/ContactForm';
import Nav from '../src/components/Nav';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, '', '/'); });

describe('customer interactions', () => {
  it('moves the carousel using buttons and keyboard', () => {
    render(<HeroCarousel />);
    expect(screen.getByRole('button', { name: 'Go to photo 1' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(screen.getByRole('button', { name: 'Go to photo 2' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(screen.getByRole('region', { name: 'Featured work' }), { key: 'End' });
    expect(screen.getByRole('button', { name: 'Go to photo 3' })).toHaveAttribute('aria-pressed', 'true');
  });
  it('opens the mobile navigation and closes it on Escape', () => {
    render(<Nav />);
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(screen.getByRole('button', { name: 'Close navigation' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'false');
  });
  it('keeps input after a failed contact submission and confirms only a successful response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 201 });
    vi.stubGlobal('fetch', fetchMock);
    render(<ContactForm />);
    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: 'Example Person' } });
    fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: 'example@example.com' } });
    fireEvent.change(screen.getByLabelText(/How can we help/), { target: { value: 'A test inquiry.' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Contact AM Woodworks' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(/Your name/)).toHaveValue('Example Person');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }));
    fireEvent.submit(screen.getByRole('form', { name: 'Contact AM Woodworks' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('received successfully'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('catalog interactions', () => {
  it('loads product prices and applies a search query', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/facets?')) return { ok: true, json: async () => ({ categories: ['Tables'], woodSpecies: ['Walnut'] }) };
      return { ok: true, json: async () => ({ total: 1, page: 1, pageSize: 12, items: [{
        id: 'example', slug: 'walnut-table', title: 'Walnut Table', summary: 'A handmade table', description: '',
        category: 'Tables', woodSpecies: 'Walnut', finish: '', dimensions: '', status: 'available',
        priceCents: 1099, inventory: 1, imageUrl: null, createdAt: '2026-01-01', soldAt: null, isDemo: false,
      }] }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const { default: Catalog } = await import('../src/components/Catalog');
    render(<Catalog status="available" />);
    expect(await screen.findByText('Walnut Table')).toBeInTheDocument();
    expect(screen.getByText('$10.99')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search products' }), { target: { value: 'walnut' } });
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('search=walnut'))).toBe(true));
  });
});
