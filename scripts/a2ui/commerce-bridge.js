/**
 * Adobe Commerce Catalog Service GraphQL & Storefront Cart Drop-in bridge.
 *
 * Uses the exact Catalog Service query shape from frescopa26 (`cards-commerce.js`)
 * and integrates with `@dropins/storefront-cart` (`addProductsToCart([{ sku, quantity }])`)
 * when running on an Adobe Commerce EDS storefront, with clean local bag fallback
 * for standalone / GitHub Pages demos.
 */
import { OPTEL_CHECKPOINTS } from './telemetry.js';

export const CATALOG_SERVICE_PRODUCTS_QUERY = `query A2UI_COMMERCE_PRODUCTS($skus: [String]) {
  products(skus: $skus) {
    __typename
    sku
    name
    urlKey
    shortDescription
    images { url label roles }
    categories { name level }
    ... on SimpleProductView {
      price { final { amount { value currency } } }
    }
    ... on ComplexProductView {
      priceRange {
        minimum { final { amount { value currency } } }
        maximum { final { amount { value currency } } }
      }
    }
  }
}`;

function stripHtml(text) {
  return String(text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes an Adobe Commerce Catalog Service GraphQL response into A2UI-ready
 * product records compatible with Fréscopa's ProductCard catalog component.
 */
export function normalizeCommerceProducts(gqlResponse) {
  const products = gqlResponse?.data?.products || gqlResponse?.products || [];
  return products.map((p) => {
    const amount = p.price?.final?.amount || p.priceRange?.minimum?.final?.amount || null;
    const primaryImage = (p.images || []).find((i) => i?.roles?.includes('image')) || p.images?.[0];
    const deepestCat = (p.categories || []).reduce(
      (best, cur) => ((cur?.level ?? 0) > (best?.level ?? -1) ? cur : best),
      null,
    );
    const isMachine = /^CSM/i.test(p.sku || '') || /machine|espresso|brewer/i.test(deepestCat?.name || '');

    return {
      sku: p.sku,
      title: p.name,
      subtitle: stripHtml(p.shortDescription),
      urlKey: p.urlKey || '',
      category: isMachine ? 'gear' : 'beans',
      brew: /pour|filter|slow/i.test(`${p.name} ${p.shortDescription}`) ? 'pourover' : 'espresso',
      price: typeof amount?.value === 'number' ? amount.value : 0,
      currency: amount?.currency || 'USD',
      badge: deepestCat?.name || (isMachine ? 'Coffee Machine' : 'Whole Bean'),
      image: primaryImage?.url || '',
      notes: [],
    };
  });
}

/**
 * Queries Adobe Commerce Catalog Service GraphQL when an endpoint is configured.
 */
export async function fetchCommerceProducts({
  endpoint,
  headers = {},
  skus = [],
  fetcher = (...args) => fetch(...args),
  telemetry = null,
  surfaceId = 'frescopa-finder',
}) {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const resp = await fetcher(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      query: CATALOG_SERVICE_PRODUCTS_QUERY,
      variables: { skus },
    }),
  });
  if (!resp.ok) throw new Error(`Catalog Service returned HTTP ${resp.status}`);
  const payload = await resp.json();
  if (Array.isArray(payload.errors) && payload.errors.length) {
    throw new Error(payload.errors[0].message || 'Catalog Service GraphQL error');
  }
  const items = normalizeCommerceProducts(payload);
  const latencyMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;

  if (telemetry) {
    telemetry.record(OPTEL_CHECKPOINTS.CMS_HYDRATE, {
      surfaceId,
      source: 'commerce:catalog-service',
      target: `skus:${items.length}`,
      latencyMs,
    });
  }

  return {
    source: `commerce:${new URL(endpoint).host}`,
    items,
  };
}

/**
 * Adds selected A2UI SKUs to Adobe Commerce Cart Drop-in (`addProductsToCart`)
 * when available on the host EDS storefront, or dispatches a standard storefront
 * event + returns updated local bag count for standalone demos.
 */
export async function addToCommerceCart(items = [], { cartApi = null } = {}) {
  const lineItems = items
    .filter((i) => i && i.sku)
    .map((i) => ({
      sku: String(i.sku),
      title: i.title || String(i.sku),
      price: Number(i.price) || 0,
      quantity: Math.max(1, Number(i.quantity) || 1),
    }));

  if (!lineItems.length) return { mode: 'empty', count: 0, items: [] };

  let mode = 'demo-bag';
  const api = cartApi || (typeof window !== 'undefined' ? window.frescopaCart : null);

  if (api && typeof api.addProductsToCart === 'function') {
    await api.addProductsToCart(lineItems.map(({ sku, quantity }) => ({ sku, quantity })));
    mode = 'adobe-commerce-dropin';
  }

  const count = lineItems.reduce((sum, i) => sum + i.quantity, 0);
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent('a2ui:commerce:addToCart', {
      detail: { mode, count, items: lineItems },
    }));
  }

  return { mode, count, items: lineItems };
}
