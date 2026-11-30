import { useEffect, useRef, useState } from 'react';
import { Menu, X, ArrowUpRight } from 'lucide-react';

const items = [
  { href: '/contact/', label: 'Contact Us' },
  { href: '/previous-products/', label: 'Previous Products' },
  { href: '/products-for-sale/', label: 'Products for Sale' },
];

export default function Nav() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const closeOnOutside = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOnOutside);
    };
  }, []);

  return <nav className="site-nav" aria-label="Primary navigation" ref={ref}>
    <a href="/" className="brand" aria-label="AM Woodworks homepage" onClick={() => setOpen(false)}>
      <span className="brand-mark" aria-hidden="true">AM</span>
      <span className="brand-words"><strong>AM Woodworks</strong><small>FINE WOODCRAFT</small></span>
    </a>
    <button className="mobile-toggle" type="button" aria-controls="primary-nav" aria-expanded={open}
      aria-label={open ? 'Close navigation' : 'Open navigation'} onClick={() => setOpen(!open)}>
      {open ? <X size={23} /> : <Menu size={23} />}
    </button>
    <div className={`nav-items${open ? ' is-open' : ''}`} id="primary-nav">
      {items.map((item, i) => <a className={`nav-link${i === items.length - 1 ? ' nav-shop' : ''}`}
        key={item.href} href={item.href} onClick={() => setOpen(false)}>
        {item.label}{i === items.length - 1 && <ArrowUpRight size={15} aria-hidden="true" />}
      </a>)}
    </div>
  </nav>;
}
