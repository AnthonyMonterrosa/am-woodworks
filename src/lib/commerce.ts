import rawProducts from '../data/store-products.json';

export const MAX_QUANTITY = 99;
export const MAX_LINES = 20;
export const MAX_ENGRAVING_LENGTH = 80;
export const CART_STORAGE_KEY = 'amw-cart-v1';
export const PENDING_CHECKOUT_KEY = 'amw-pending-checkout-v1';
export const CART_UPDATED_EVENT = 'amw-cart-updated';

export type StoreOptionValue = {
  id: string;
  label: string;
  priceDeltaCents: number;
  swatch?: string;
  requiresText?: boolean;
};

export type StoreOption = {
  id: string;
  label: string;
  values: StoreOptionValue[];
};

export type StoreMedia = {
  src: string;
  width: number;
  height: number;
  alt: string;
  label: string;
};

export type StoreSpecification = {
  label: string;
  value: string;
};

export type StoreEngravingConfig = {
  optionId: string;
  valueId: string;
  maxLength: number;
  placeholder: string;
  helperText: string;
};

export type StoreProduct = {
  id: string;
  name: string;
  fullTitle: string;
  category: string;
  basePriceCents: number;
  published: boolean;
  taxCode: string | null;
  summary: string;
  description: string;
  madeToOrderNote: string;
  specifications: StoreSpecification[];
  media: StoreMedia[];
  engraving?: StoreEngravingConfig;
  options: StoreOption[];
};

export type CartLine = {
  key: string;
  productId: string;
  selection: Record<string, string>;
  engravingText?: string;
  quantity: number;
};

export const storeProducts = rawProducts as StoreProduct[];

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function money(cents: number): string {
  return usd.format(cents / 100);
}

export function getStoreProduct(id: string): StoreProduct | undefined {
  return storeProducts.find(product => product.id === id);
}

export function defaultSelection(product: StoreProduct): Record<string, string> {
  return Object.fromEntries(product.options.map(option => [option.id, option.values[0].id]));
}

export function normalizeEngravingText(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function selectionRequiresEngravingText(
  product: StoreProduct,
  selection: Record<string, string>,
): boolean {
  for (const group of product.options) {
    const selected = group.values.find(value => value.id === selection[group.id]);
    if (selected?.requiresText) return true;
  }
  return false;
}

export function lineKey(
  productId: string,
  selection: Record<string, string>,
  engravingText = '',
): string {
  const sorted = Object.entries(selection).sort(([a], [b]) => a.localeCompare(b));
  const normalizedText = normalizeEngravingText(engravingText);
  return JSON.stringify(normalizedText ? [productId, sorted, normalizedText] : [productId, sorted]);
}

export function priceSelection(
  product: StoreProduct,
  selection: Record<string, string>,
  engravingText = '',
): { cents: number; labels: string[]; engravingText: string } {
  if (
    !selection ||
    typeof selection !== 'object' ||
    Array.isArray(selection) ||
    Object.keys(selection).length !== product.options.length
  ) {
    throw new Error('Choose every product option.');
  }

  let cents = product.basePriceCents;
  const labels: string[] = [];
  let requiresText = false;

  for (const group of product.options) {
    const value = group.values.find(option => option.id === selection[group.id]);
    if (!value) throw new Error(`Invalid ${group.label}.`);
    cents += value.priceDeltaCents;
    labels.push(`${group.label}: ${value.label}`);
    if (value.requiresText) requiresText = true;
  }

  const maxLen = product.engraving?.maxLength ?? MAX_ENGRAVING_LENGTH;
  const cleanText = normalizeEngravingText(engravingText);
  if (requiresText) {
    if (cleanText.length < 1) {
      throw new Error('Enter the text you would like laser engraved.');
    }
    if (cleanText.length > maxLen) {
      throw new Error(`Engraving text must be ${maxLen} characters or fewer.`);
    }
    labels.push(`Engraving Text: "${cleanText}"`);
  } else if (cleanText.length > 0) {
    throw new Error('Engraving text can only be added when custom laser engraving is selected.');
  }

  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error('Invalid price.');
  }

  return { cents, labels, engravingText: cleanText };
}

export function validateQuantity(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > MAX_QUANTITY) {
    throw new Error('Quantity must be between 1 and 99.');
  }
  return value;
}

export function normalizeCart(raw: unknown, products: StoreProduct[] = storeProducts): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const result: CartLine[] = [];
  for (const entry of raw) {
    try {
      if (!entry || typeof entry !== 'object') continue;
      const line = entry as Partial<CartLine>;
      const product = products.find(p => p.id === line.productId);
      if (!product || !line.selection || typeof line.quantity !== 'number') continue;
      const cleanText = selectionRequiresEngravingText(product, line.selection)
        ? normalizeEngravingText(line.engravingText)
        : '';
      priceSelection(product, line.selection, cleanText);
      validateQuantity(line.quantity);
      const key = lineKey(product.id, line.selection, cleanText);
      const prior = result.find(x => x.key === key);
      if (prior) {
        prior.quantity = Math.min(MAX_QUANTITY, prior.quantity + line.quantity);
      } else if (result.length < MAX_LINES) {
        result.push({
          key,
          productId: product.id,
          selection: { ...line.selection },
          ...(cleanText ? { engravingText: cleanText } : {}),
          quantity: line.quantity,
        });
      }
    } catch {
      // Drop corrupted or outdated cart lines cleanly.
    }
  }
  return result;
}

export function cartCount(cart: CartLine[]): number {
  return cart.reduce((sum, line) => sum + line.quantity, 0);
}

export function cartTotal(cart: CartLine[], products: StoreProduct[] = storeProducts): number {
  return cart.reduce((sum, line) => {
    const product = products.find(p => p.id === line.productId);
    if (!product) return sum;
    return sum + priceSelection(product, line.selection, line.engravingText ?? '').cents * line.quantity;
  }, 0);
}

export function addLine(
  cart: CartLine[],
  product: StoreProduct,
  selection: Record<string, string>,
  quantity: number,
  engravingText = '',
): CartLine[] {
  const cleanText = selectionRequiresEngravingText(product, selection)
    ? normalizeEngravingText(engravingText)
    : '';
  priceSelection(product, selection, cleanText);
  validateQuantity(quantity);
  const key = lineKey(product.id, selection, cleanText);
  const existing = cart.find(x => x.key === key);
  if (existing) {
    validateQuantity(existing.quantity + quantity);
    return cart.map(x => (x.key === key ? { ...x, quantity: x.quantity + quantity } : x));
  }
  if (cart.length >= MAX_LINES) {
    throw new Error('Cart has reached its 20-configuration limit.');
  }
  return [
    ...cart,
    {
      key,
      productId: product.id,
      selection: { ...selection },
      ...(cleanText ? { engravingText: cleanText } : {}),
      quantity,
    },
  ];
}

export function updateLineQuantity(cart: CartLine[], key: string, quantity: number): CartLine[] {
  if (quantity <= 0) return cart.filter(line => line.key !== key);
  validateQuantity(quantity);
  return cart.map(line => (line.key === key ? { ...line, quantity } : line));
}

export function removeLine(cart: CartLine[], key: string): CartLine[] {
  return cart.filter(line => line.key !== key);
}

export function subtractPurchased(cart: CartLine[], purchased: CartLine[]): CartLine[] {
  return cart
    .map(line => ({
      ...line,
      quantity: line.quantity - (purchased.find(p => p.key === line.key)?.quantity ?? 0),
    }))
    .filter(line => line.quantity > 0);
}

export function filterStoreProducts(
  products: StoreProduct[],
  { search = '', category = '', sort = 'featured' }: { search?: string; category?: string; sort?: string } = {},
): StoreProduct[] {
  const tokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = products.filter(
    product =>
      (!category || product.category === category) &&
      tokens.every(token =>
        [
          product.name,
          product.fullTitle,
          product.category,
          product.summary,
          product.description,
          ...product.options.flatMap(option => option.values.map(v => v.label)),
        ]
          .join(' ')
          .toLowerCase()
          .includes(token),
      ),
  );
  if (sort === 'price-low') results.sort((a, b) => a.basePriceCents - b.basePriceCents);
  if (sort === 'price-high') results.sort((a, b) => b.basePriceCents - a.basePriceCents);
  if (sort === 'name') results.sort((a, b) => a.name.localeCompare(b.name));
  return results;
}

export function loadCart(products: StoreProduct[] = storeProducts): CartLine[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    return normalizeCart(JSON.parse(raw), products);
  } catch {
    return [];
  }
}

export function saveCart(cart: CartLine[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    window.dispatchEvent(new CustomEvent(CART_UPDATED_EVENT));
  } catch {
    // Storage unavailable in restricted browser contexts.
  }
}
