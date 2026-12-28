import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, Truck } from 'lucide-react';
import {
  CART_UPDATED_EVENT,
  MAX_QUANTITY,
  PENDING_CHECKOUT_KEY,
  cartTotal,
  getStoreProduct,
  loadCart,
  money,
  priceSelection,
  removeLine,
  saveCart,
  storeProducts,
  updateLineQuantity,
  type CartLine,
} from '../lib/commerce';

const apiBase = (import.meta.env.PUBLIC_API_BASE_URL ?? '').replace(/\/$/, '');

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export default function CartView() {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const sync = () => {
      setCart(loadCart());
      setHydrated(true);
    };
    sync();
    window.addEventListener(CART_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CART_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const enriched = useMemo(() => {
    return cart
      .map(line => {
        const product = getStoreProduct(line.productId);
        if (!product) return null;
        const priced = priceSelection(product, line.selection, line.engravingText ?? '');
        return { line, product, priced };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [cart]);

  const subtotalCents = useMemo(() => cartTotal(cart, storeProducts), [cart]);
  const hasUnpublished = enriched.some(entry => !entry.product.published);

  function changeQty(key: string, nextQuantity: number) {
    setError('');
    const next = updateLineQuantity(cart, key, Math.min(MAX_QUANTITY, nextQuantity));
    setCart(next);
    saveCart(next);
  }

  function deleteLine(key: string) {
    setError('');
    const next = removeLine(cart, key);
    setCart(next);
    saveCart(next);
  }

  async function startCheckout() {
    if (submitting || enriched.length === 0 || hasUnpublished) return;
    setSubmitting(true);
    setError('');
    try {
      const requestId = createRequestId();
      const response = await fetch(`${apiBase}/api/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          items: enriched.map(({ line }) => ({
            productId: line.productId,
            selection: line.selection,
            engravingText: line.engravingText ?? null,
            quantity: line.quantity,
          })),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        url?: string;
        sessionId?: string;
        error?: string;
      };
      if (!response.ok || !data.url || !data.sessionId) {
        throw new Error(data.error || 'Checkout could not be started. Please try again.');
      }
      const redirect = new URL(data.url);
      if (redirect.protocol !== 'https:' || redirect.hostname !== 'checkout.stripe.com') {
        throw new Error('Unexpected checkout redirect address.');
      }
      window.sessionStorage.setItem(
        PENDING_CHECKOUT_KEY,
        JSON.stringify({ sessionId: data.sessionId, items: cart }),
      );
      window.location.assign(redirect.toString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout is temporarily unavailable.');
      setSubmitting(false);
    }
  }

  if (!hydrated) {
    return <div className="catalog-loading">Loading your cart…</div>;
  }

  if (enriched.length === 0) {
    return (
      <div className="catalog-empty">
        <h2>Your cart is empty</h2>
        <p>Browse our made-to-order wood products to choose your size, hardwood, and optional engraving.</p>
        <a className="button-secondary" href="/products/">
          Browse products <ArrowRight size={17} aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <div className="cart-layout">
      <div className="cart-lines" aria-label="Cart items">
        {enriched.map(({ line, product, priced }) => {
          const thumb = product.media[0];
          return (
            <article className="cart-line" key={line.key}>
              <a className="cart-thumb" href={`/products/${product.id}/`}>
                {thumb && <img src={thumb.src} alt={thumb.alt} loading="lazy" />}
              </a>
              <div className="cart-line-body">
                <div className="cart-line-top">
                  <div>
                    <a className="cart-line-title" href={`/products/${product.id}/`}>
                      {product.name}
                    </a>
                    <span className="cart-line-mto">Made to order · Free US shipping</span>
                  </div>
                  <strong className="cart-line-total">{money(priced.cents * line.quantity)}</strong>
                </div>

                <ul className="cart-line-options">
                  {priced.labels.map(label => (
                    <li key={label}>{label}</li>
                  ))}
                </ul>

                <div className="cart-line-actions">
                  <div className="qty-stepper qty-stepper-sm">
                    <button
                      type="button"
                      aria-label={`Decrease quantity for ${product.name}`}
                      disabled={line.quantity <= 1}
                      onClick={() => changeQty(line.key, line.quantity - 1)}
                    >
                      <Minus size={14} aria-hidden="true" />
                    </button>
                    <span className="qty-readout" aria-live="polite">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase quantity for ${product.name}`}
                      disabled={line.quantity >= MAX_QUANTITY}
                      onClick={() => changeQty(line.key, line.quantity + 1)}
                    >
                      <Plus size={14} aria-hidden="true" />
                    </button>
                  </div>
                  <span className="cart-unit-price">{money(priced.cents)} each</span>
                  <button
                    type="button"
                    className="cart-remove"
                    onClick={() => deleteLine(line.key)}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Remove
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <aside className="cart-summary" aria-label="Order summary">
        <h2>Order summary</h2>
        <div className="summary-rows">
          <div className="summary-row">
            <span>Subtotal</span>
            <strong>{money(subtotalCents)}</strong>
          </div>
          <div className="summary-row summary-row-shipping">
            <span className="summary-shipping-label">
              <Truck size={15} aria-hidden="true" /> US Shipping
            </span>
            <strong className="summary-shipping-free">Free</strong>
          </div>
        </div>
        <p className="summary-note">
          Free US shipping included. Local sales tax is calculated automatically during Stripe
          Checkout based on your shipping address.
        </p>

        {hasUnpublished && (
          <div className="summary-status-note" role="status">
            <strong>Online checkout is opening soon</strong>
            <p>
              To place an order right away, <a className="inline-link" href="/contact/">contact us directly</a> with your selections.
            </p>
          </div>
        )}

        {error && (
          <p className="pdp-feedback is-error" role="alert">
            {error}
          </p>
        )}

        <button
          type="button"
          className="pdp-add-button cart-checkout-button"
          disabled={submitting || hasUnpublished}
          onClick={startCheckout}
        >
          <ShoppingBag size={18} aria-hidden="true" />
          <span>
            {hasUnpublished
              ? 'Checkout opening soon'
              : submitting
                ? 'Starting Stripe Checkout…'
                : 'Proceed to checkout'}
          </span>
        </button>

        <a className="cart-continue" href="/products/">
          Continue browsing products <ArrowRight size={15} aria-hidden="true" />
        </a>
      </aside>
    </div>
  );
}
