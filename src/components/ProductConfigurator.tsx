import { useMemo, useState, type KeyboardEvent } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Minus, Plus, ShoppingBag, Truck } from 'lucide-react';
import {
  MAX_ENGRAVING_LENGTH,
  MAX_QUANTITY,
  addLine,
  defaultSelection,
  loadCart,
  money,
  normalizeEngravingText,
  priceSelection,
  saveCart,
  selectionRequiresEngravingText,
  type StoreProduct,
} from '../lib/commerce';

export default function ProductConfigurator({ product }: { product: StoreProduct }) {
  const [mediaIndex, setMediaIndex] = useState(0);
  const [selection, setSelection] = useState<Record<string, string>>(() => defaultSelection(product));
  const [engravingText, setEngravingText] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState('');
  const [addedMessage, setAddedMessage] = useState('');

  const mediaCount = product.media.length;
  const activeMedia = product.media[mediaIndex] ?? product.media[0];
  const needsText = selectionRequiresEngravingText(product, selection);
  const maxEngravingLength = product.engraving?.maxLength ?? MAX_ENGRAVING_LENGTH;

  const unitPriceCents = useMemo(() => {
    let cents = product.basePriceCents;
    for (const group of product.options) {
      const selected = group.values.find(value => value.id === selection[group.id]);
      if (selected) cents += selected.priceDeltaCents;
    }
    return cents;
  }, [product, selection]);

  function showMedia(next: number) {
    if (mediaCount === 0) return;
    setMediaIndex((next + mediaCount) % mediaCount);
  }

  function onGalleryKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      showMedia(mediaIndex + 1);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showMedia(mediaIndex - 1);
    }
  }

  function selectOption(groupId: string, valueId: string) {
    const nextSelection = { ...selection, [groupId]: valueId };
    setSelection(nextSelection);
    setError('');
    setAddedMessage('');
    if (!selectionRequiresEngravingText(product, nextSelection)) {
      setEngravingText('');
    }
  }

  function updateQuantity(next: number) {
    if (!Number.isFinite(next)) return;
    const clamped = Math.max(1, Math.min(MAX_QUANTITY, Math.trunc(next)));
    setQuantity(clamped);
    setError('');
    setAddedMessage('');
  }

  function handleAddToCart() {
    setError('');
    setAddedMessage('');
    try {
      const cleanText = needsText ? normalizeEngravingText(engravingText) : '';
      const quote = priceSelection(product, selection, cleanText);
      const nextCart = addLine(loadCart(), product, selection, quantity, cleanText);
      saveCart(nextCart);
      setAddedMessage(
        `Added ${quantity} × ${product.name} (${money(quote.cents * quantity)}) to your cart.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add item to cart.');
    }
  }

  const descriptionParagraphs = product.description
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean);

  return (
    <div className="pdp-shell">
      <nav className="pdp-breadcrumb" aria-label="Breadcrumb">
        <a href="/products/">Products</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{product.name}</span>
      </nav>

      <div className="pdp-grid">
        <section className="pdp-gallery" aria-label="Product photos">
          <div
            className="pdp-stage"
            tabIndex={0}
            onKeyDown={onGalleryKeyDown}
            aria-label={`Photo ${mediaIndex + 1} of ${mediaCount}: ${activeMedia?.alt ?? product.name}`}
          >
            {activeMedia && (
              <img
                src={activeMedia.src}
                alt={activeMedia.alt}
                width={activeMedia.width}
                height={activeMedia.height}
                className={activeMedia.width >= activeMedia.height ? 'is-landscape' : 'is-portrait'}
              />
            )}
            {mediaCount > 1 && (
              <>
                <button
                  type="button"
                  className="pdp-nav pdp-prev"
                  aria-label="Previous product photo"
                  onClick={() => showMedia(mediaIndex - 1)}
                >
                  <ChevronLeft size={21} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="pdp-nav pdp-next"
                  aria-label="Next product photo"
                  onClick={() => showMedia(mediaIndex + 1)}
                >
                  <ChevronRight size={21} aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {mediaCount > 1 && (
            <div className="pdp-thumbs" role="group" aria-label="Select product photo">
              {product.media.map((item, idx) => (
                <button
                  type="button"
                  key={item.src}
                  className={`pdp-thumb${idx === mediaIndex ? ' is-active' : ''}`}
                  aria-label={`View photo ${idx + 1}: ${item.alt}`}
                  aria-pressed={idx === mediaIndex}
                  onClick={() => showMedia(idx)}
                >
                  <img src={item.src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="pdp-config" aria-label="Configure product">
          <div className="pdp-header">
            <h1>{product.name}</h1>
            <div className="pdp-price-line">
              <strong className="pdp-price" data-unit-price>
                {money(unitPriceCents)}
              </strong>
              <span className="free-shipping-badge">
                <Truck size={14} aria-hidden="true" /> Free US shipping
              </span>
              <span className="pdp-mto-badge">Made to order</span>
            </div>
            <p className="pdp-summary">{product.summary}</p>
          </div>

          <div className="pdp-options">
            {product.options.map(group => {
              const selectedValue = group.values.find(v => v.id === selection[group.id]);
              return (
                <fieldset className="pdp-option-group" key={group.id}>
                  <legend>
                    <span>{group.label}</span>
                    {selectedValue && <small>{selectedValue.label}</small>}
                  </legend>
                  <div className={`option-grid${group.id === 'wood' ? ' option-grid-wood' : ''}`}>
                    {group.values.map(value => {
                      const active = selection[group.id] === value.id;
                      return (
                        <button
                          type="button"
                          key={value.id}
                          className={`option-pill${active ? ' is-selected' : ''}`}
                          aria-pressed={active}
                          onClick={() => selectOption(group.id, value.id)}
                        >
                          <span className="option-pill-main">
                            {value.swatch && (
                              <span
                                className="wood-swatch"
                                style={{ backgroundColor: value.swatch }}
                                aria-hidden="true"
                              />
                            )}
                            <span>{value.label}</span>
                          </span>
                          {value.priceDeltaCents > 0 && (
                            <span className="option-delta">+{money(value.priceDeltaCents)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}

            {needsText && (
              <div className="pdp-engraving-field">
                <div className="engraving-label-row">
                  <label htmlFor="engraving-text-input">Engraving text</label>
                  <span>
                    {engravingText.length} / {maxEngravingLength}
                  </span>
                </div>
                <input
                  id="engraving-text-input"
                  type="text"
                  maxLength={maxEngravingLength}
                  value={engravingText}
                  placeholder={product.engraving?.placeholder ?? 'Enter a name, initials, or message'}
                  onChange={event => {
                    setEngravingText(event.target.value);
                    setError('');
                    setAddedMessage('');
                  }}
                />
                <p className="field-hint">
                  {product.engraving?.helperText ??
                    'Engraved directly into the solid hardwood.'}{' '}
                  <a href={`/contact/?product=${encodeURIComponent(product.id)}`}>
                    Request a custom image
                  </a>
                  .
                </p>
              </div>
            )}
          </div>

          <div className="pdp-purchase-row">
            <div className="qty-control" aria-label="Order quantity">
              <span className="qty-label">Quantity</span>
              <div className="qty-stepper">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= 1}
                  onClick={() => updateQuantity(quantity - 1)}
                >
                  <Minus size={16} aria-hidden="true" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={MAX_QUANTITY}
                  inputMode="numeric"
                  aria-label="Quantity"
                  value={quantity}
                  onChange={event => updateQuantity(Number(event.target.value))}
                />
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={quantity >= MAX_QUANTITY}
                  onClick={() => updateQuantity(quantity + 1)}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            <button type="button" className="pdp-add-button" onClick={handleAddToCart}>
              <ShoppingBag size={18} aria-hidden="true" />
              <span>Add to cart — {money(unitPriceCents * quantity)}</span>
            </button>
          </div>

          <p className="pdp-shipping-note">
            <Truck size={15} aria-hidden="true" />
            <span>Free US shipping on every order. Local sales tax calculated at checkout.</span>
          </p>

          {error && (
            <p className="pdp-feedback is-error" role="alert">
              {error}
            </p>
          )}
          {addedMessage && (
            <div className="pdp-feedback is-success" role="status">
              <span>
                <Check size={16} aria-hidden="true" /> {addedMessage}
              </span>
              <a href="/cart/">
                View cart <ArrowRight size={15} aria-hidden="true" />
              </a>
            </div>
          )}

          <p className="pdp-custom-link">
            Want custom engraved artwork, a different wood species, or a custom size?{' '}
            <a href={`/contact/?product=${encodeURIComponent(product.id)}`}>
              Contact us about a custom order
            </a>
            .
          </p>
        </section>
      </div>

      <section className="pdp-details-section" aria-label="Product description and specifications">
        <div className="pdp-description">
          <h2>About this piece</h2>
          {descriptionParagraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
        <div className="pdp-specs">
          <h2>Dimensions &amp; details</h2>
          <dl className="spec-list">
            {product.specifications.map(spec => (
              <div key={spec.label}>
                <dt>{spec.label}</dt>
                <dd>{spec.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
