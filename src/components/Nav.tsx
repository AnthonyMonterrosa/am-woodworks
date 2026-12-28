import { useEffect, useRef, useState } from 'react';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { CART_UPDATED_EVENT, cartCount, loadCart } from '../lib/commerce';

const items = [
  { href: '/products/', label: 'Products' },
  { href: '/products-for-sale/', label: 'One-Offs for Sale' },
  { href: '/previous-products/', label: 'Previous Work' },
  { href: '/contact/', label: 'Contact Us' },
];

export default function Nav() {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const syncCount = () => setCount(cartCount(loadCart()));
    syncCount();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const closeOnOutside = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnOutside);
    window.addEventListener(CART_UPDATED_EVENT, syncCount);
    window.addEventListener('storage', syncCount);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOnOutside);
      window.removeEventListener(CART_UPDATED_EVENT, syncCount);
      window.removeEventListener('storage', syncCount);
    };
  }, []);

  return (
    <nav className="site-nav" aria-label="Primary navigation" ref={ref}>
      <a href="/" className="brand" aria-label="AM Woodworks homepage" onClick={() => setOpen(false)}>
        <span className="brand-mark" aria-hidden="true">AM</span>
        <span className="brand-words">
          <strong>AM Woodworks</strong>
          <small>FINE WOODCRAFT</small>
        </span>
      </a>
      <button
        className="mobile-toggle"
        type="button"
        aria-controls="primary-nav"
        aria-expanded={open}
        aria-label={open ? 'Close navigation' : 'Open navigation'}
        onClick={() => setOpen(!open)}
      >
        {open ? <X size={23} /> : <Menu size={23} />}
      </button>
      <div className={`nav-items${open ? ' is-open' : ''}`} id="primary-nav">
        {items.map(item => (
          <a className="nav-link" key={item.href} href={item.href} onClick={() => setOpen(false)}>
            {item.label}
          </a>
        ))}
        <a
          className="nav-link nav-shop nav-cart"
          href="/cart/"
          aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`}
          onClick={() => setOpen(false)}
        >
          <ShoppingBag size={15} aria-hidden="true" />
          <span>Cart</span>
          <span className="cart-count" data-cart-count>
            {count}
          </span>
        </a>
      </div>
    </nav>
  );
}
