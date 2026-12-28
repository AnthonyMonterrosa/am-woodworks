import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { PENDING_CHECKOUT_KEY, loadCart, saveCart, subtractPurchased, type CartLine } from '../lib/commerce';

const apiBase = (import.meta.env.PUBLIC_API_BASE_URL ?? '').replace(/\/$/, '');

type OrderState =
  | { phase: 'loading' }
  | { phase: 'missing' }
  | { phase: 'pending'; reference: string }
  | { phase: 'paid'; reference: string }
  | { phase: 'failed'; reference: string; status: string }
  | { phase: 'error'; message: string };

export default function OrderStatus() {
  const [state, setState] = useState<OrderState>({ phase: 'loading' });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id')?.trim() ?? '';
    if (!/^cs_(test|live)_[A-Za-z0-9_]+$/.test(sessionId)) {
      setState({ phase: 'missing' });
      return;
    }

    let cancelled = false;
    let attempts = 0;

    async function poll() {
      if (cancelled) return;
      attempts += 1;
      try {
        const response = await fetch(`${apiBase}/api/orders/session/${encodeURIComponent(sessionId)}`, {
          cache: 'no-store',
        });
        if (!response.ok) {
          throw new Error('We could not locate that checkout session yet.');
        }
        const data = (await response.json()) as { reference: string; status: string };
        if (cancelled) return;

        if (data.status === 'paid') {
          try {
            const pendingRaw = window.sessionStorage.getItem(PENDING_CHECKOUT_KEY);
            if (pendingRaw) {
              const pending = JSON.parse(pendingRaw) as { sessionId?: string; items?: CartLine[] };
              if (pending.sessionId === sessionId && Array.isArray(pending.items)) {
                saveCart(subtractPurchased(loadCart(), pending.items));
                window.sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
              }
            }
          } catch {
            // Keep confirmation visible even if storage is restricted.
          }
          setState({ phase: 'paid', reference: data.reference });
          return;
        }

        if (data.status === 'failed' || data.status === 'expired') {
          setState({ phase: 'failed', reference: data.reference, status: data.status });
          return;
        }

        setState({ phase: 'pending', reference: data.reference });
        if (attempts < 12) {
          window.setTimeout(poll, 2000);
        }
      } catch (err) {
        if (!cancelled) {
          setState({
            phase: 'error',
            message: err instanceof Error ? err.message : 'Unable to check order status.',
          });
        }
      }
    }

    void poll();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.phase === 'loading') {
    return (
      <div className="catalog-empty" role="status">
        <h2>Confirming your payment…</h2>
        <p>Checking your Stripe Checkout session with AM Woodworks.</p>
      </div>
    );
  }

  if (state.phase === 'missing') {
    return (
      <div className="catalog-empty">
        <h2>No checkout session found</h2>
        <p>Return to your cart or browse made-to-order products.</p>
        <a className="button-secondary" href="/products/">
          Browse products <ArrowRight size={17} aria-hidden="true" />
        </a>
      </div>
    );
  }

  if (state.phase === 'paid') {
    return (
      <div className="catalog-empty" role="status">
        <h2>Thank you for your order</h2>
        <p>
          Payment is confirmed. Your made-to-order pieces will be milled, sanded, and finished in
          our shop. Reference: <strong>{state.reference}</strong>
        </p>
        <a className="button-secondary" href="/products/">
          Back to products <ArrowRight size={17} aria-hidden="true" />
        </a>
      </div>
    );
  }

  if (state.phase === 'pending') {
    return (
      <div className="catalog-empty" role="status">
        <h2>Payment is still processing</h2>
        <p>
          Stripe is finalizing your payment. Keep this page open or save your order reference:{' '}
          <strong>{state.reference}</strong>.
        </p>
      </div>
    );
  }

  if (state.phase === 'failed') {
    return (
      <div className="catalog-empty" role="alert">
        <h2>Checkout was not completed</h2>
        <p>
          Order status: <strong>{state.status}</strong> (reference {state.reference}). Your cart
          items are still saved if you want to try again.
        </p>
        <a className="button-secondary" href="/cart/">
          Return to cart <ArrowRight size={17} aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <div className="catalog-empty" role="alert">
      <h2>We couldn't verify your order status</h2>
      <p>{state.message}</p>
      <a className="button-secondary" href="/contact/">
        Contact AM Woodworks <ArrowRight size={17} aria-hidden="true" />
      </a>
    </div>
  );
}
