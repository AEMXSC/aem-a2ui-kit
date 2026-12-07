import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createDataModel, getPointer, setPointer, resolveValue,
} from '../scripts/a2ui/data-model.js';
import {
  createSurfaceStore, parseJsonl, buildUserAction,
} from '../scripts/a2ui/protocol.js';
import { validateSurface, sanitizeUrl } from '../scripts/a2ui/guardrails.js';
import { normalizeDaSheet, normalizeContentFragments } from '../scripts/a2ui/cms-hydrator.js';
import {
  buildFrescopaMessages,
  buildSecurBankMessages,
  buildGuardrailTestMessage,
  handlePresetAction,
} from '../scripts/a2ui/presets.js';
import {
  createOptelTelemetry,
  OPTEL_CHECKPOINTS,
  toAepXdmPreview,
  getSyntheticOptelReport,
} from '../scripts/a2ui/telemetry.js';
import {
  normalizeCommerceProducts,
  addToCommerceCart,
} from '../scripts/a2ui/commerce-bridge.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadJson(rel) {
  return JSON.parse(await fs.readFile(path.join(ROOT, rel), 'utf8'));
}

test('data-model: RFC 6901 JSON Pointer get/set and v0.9/v1.0 expression resolution', () => {
  let obj = { prefs: { brew: 'espresso' }, rates: [{ apr: 6.125 }] };
  assert.equal(getPointer(obj, '/prefs/brew'), 'espresso');
  assert.equal(getPointer(obj, '/rates/0/apr'), 6.125);

  obj = setPointer(obj, '/prefs/cups', 4);
  assert.equal(getPointer(obj, '/prefs/cups'), 4);

  // v0.9 { path } and v1.0 { @path } + { @call }
  assert.equal(resolveValue({ path: '/prefs/brew' }, obj), 'espresso');
  assert.equal(resolveValue({ '@path': '/rates/0/apr' }, obj), 6.125);
  assert.equal(
    resolveValue({ '@call': 'formatCurrency', args: [1250] }, obj),
    '$1,250',
  );
  assert.equal(
    resolveValue({ '@call': 'monthlyPayment', args: [440000, 6.125, 30] }, obj),
    2673,
  );

  const model = createDataModel({ a: 1 });
  let notified = '';
  model.subscribe((_s, p) => { notified = p; });
  model.set('/nested/flag', true);
  assert.equal(model.get('/nested/flag'), true);
  assert.equal(notified, '/nested/flag');
});

test('protocol: parses JSONL and SSE streams across v0.9 and v1.0 envelopes', () => {
  const stream = [
    ': keep-alive',
    'data: {"version":"1.0","createSurface":{"surfaceId":"s1","catalogId":"urn:aem:catalog:eds-blocks:v1","components":[{"id":"root","component":"Text","text":{"@path":"/msg"}}],"dataModel":{"msg":"Hello"}}}',
    '{"updateDataModel":{"surfaceId":"s1","path":"/msg","op":"replace","value":"Updated"}}',
  ].join('\n');

  const msgs = parseJsonl(stream);
  assert.equal(msgs.length, 2);

  const store = createSurfaceStore();
  store.applyMany(msgs);
  const surface = store.get('s1');
  assert.equal(surface.components.get('root').type, 'Text');
  assert.equal(surface.model.get('/msg'), 'Updated');
});

test('presets + dual catalogs: Fréscopa and SecurBank pass validation with zero issues in both EDS and Spectrum catalogs', async () => {
  const [edsCatalog, spectrumCatalog, frescopaRaw, securbankRaw] = await Promise.all([
    loadJson('catalogs/eds-blocks/catalog.json'),
    loadJson('catalogs/spectrum/catalog.json'),
    loadJson('content/frescopa/products.json'),
    loadJson('content/securbank/rates.json'),
  ]);

  const frescopaCms = { source: frescopaRaw.source, items: normalizeDaSheet(frescopaRaw) };
  const securbankCms = normalizeContentFragments(securbankRaw);

  assert.equal(frescopaCms.items.length, 6);
  assert.equal(securbankCms.items.length, 4);

  for (const catalog of [edsCatalog, spectrumCatalog]) {
    const store1 = createSurfaceStore();
    store1.applyMany(buildFrescopaMessages(frescopaCms, {}, catalog.catalogId));
    const v1 = validateSurface(store1.get('frescopa-finder'), catalog);
    assert.equal(v1.issues.length, 0, `Fréscopa issues in ${catalog.name}: ${JSON.stringify(v1.issues)}`);

    const store2 = createSurfaceStore();
    store2.applyMany(buildSecurBankMessages(securbankCms, {}, catalog.catalogId));
    const v2 = validateSurface(store2.get('securbank-quote'), catalog);
    assert.equal(v2.issues.length, 0, `SecurBank issues in ${catalog.name}: ${JSON.stringify(v2.issues)}`);
  }
});

test('interactive userAction: Fréscopa toggle & SecurBank loan recalculation update governed models cleanly', async () => {
  const [frescopaRaw, securbankRaw] = await Promise.all([
    loadJson('content/frescopa/products.json'),
    loadJson('content/securbank/rates.json'),
  ]);

  // Fréscopa toggle SKU
  const fStore = createSurfaceStore();
  fStore.applyMany(buildFrescopaMessages({ items: normalizeDaSheet(frescopaRaw) }));
  const fSurface = fStore.get('frescopa-finder');
  const initialTotal = fSurface.model.get('/bundle/total');
  assert.ok(initialTotal > 0);

  const toggleAction = buildUserAction({
    surfaceId: 'frescopa-finder',
    name: 'toggle_sku',
    sourceComponentId: 'product-card-tpl',
    context: { sku: 'HBEX213' },
  });
  const fDelta = handlePresetAction('frescopa', toggleAction, fSurface);
  fStore.apply(fDelta);
  assert.notEqual(fSurface.model.get('/bundle/total'), initialTotal);

  // SecurBank slider change -> new monthly payment
  const sStore = createSurfaceStore();
  sStore.applyMany(buildSecurBankMessages(normalizeContentFragments(securbankRaw)));
  const sSurface = sStore.get('securbank-quote');
  const initialMonthly = sSurface.model.get('/recommended/monthlyFormatted');
  sSurface.model.set('/prefs/homePrice', 800000);
  const sDelta = handlePresetAction('securbank', buildUserAction({
    surfaceId: 'securbank-quote',
    name: 'recompute_securbank',
    sourceComponentId: 'price-slider',
  }), sSurface);
  sStore.apply(sDelta);
  assert.notEqual(sSurface.model.get('/recommended/monthlyFormatted'), initialMonthly);
});

test('guardrails: auto-repairs LLM aliases, blocks unknown widgets, and strips javascript: URLs', async () => {
  const edsCatalog = await loadJson('catalogs/eds-blocks/catalog.json');
  const store = createSurfaceStore();
  store.apply({ version: '1.0', createSurface: { surfaceId: 'g1', catalogId: edsCatalog.catalogId } });
  store.apply(buildGuardrailTestMessage('g1'));

  const res = validateSurface(store.get('g1'), edsCatalog);
  assert.equal(res.components.get('hallucinated-heading').type, 'Text');
  assert.equal(res.components.get('hallucinated-widget').type, 'Fallback');
  assert.equal(res.stats.repaired, 1);
  assert.equal(res.stats.fallbacks, 1);
  assert.equal(sanitizeUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeUrl('https://www.frescopa.demo/bag.jpg'), 'https://www.frescopa.demo/bag.jpg');
});

test('telemetry: emits sampleRUM checkpoints, summarizes metrics, and maps to AA/CJA XDM preview', () => {
  const rumCalls = [];
  const telemetry = createOptelTelemetry({
    brand: 'securbank',
    sampleRUM: (checkpoint, data) => rumCalls.push({ checkpoint, data }),
  });

  telemetry.record(OPTEL_CHECKPOINTS.SURFACE_RENDER, {
    surfaceId: 'securbank-quote',
    source: 'catalog:eds-blocks',
    target: 'components:9',
    latencyMs: 14,
  });
  const conv = telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
    surfaceId: 'securbank-quote',
    source: 'component:quote-panel',
    target: 'action:lock_rate',
  });

  assert.equal(rumCalls.length, 2);
  assert.equal(rumCalls[0].checkpoint, 'a2ui:surface');
  assert.equal(rumCalls[1].checkpoint, 'a2ui:conversion');

  const summary = telemetry.summarize();
  assert.equal(summary.surfacesRendered, 1);
  assert.equal(summary.conversions, 1);
  assert.equal(summary.conversionRate, 100);

  const xdm = toAepXdmPreview(conv);
  assert.equal(xdm.eventType, 'web.webinteraction.linkClicks');
  assert.equal(xdm._experience.a2ui.brand, 'securbank');

  const syn = getSyntheticOptelReport('frescopa');
  assert.equal(syn.synthetic, true);
  assert.ok(syn.summary.conversionRate > syn.summary.staticConversionRate);
});

test('commerce-bridge: normalizes Adobe Commerce Catalog Service GraphQL and calls Cart Drop-in API', async () => {
  const sampleGql = {
    data: {
      products: [
        {
          __typename: 'SimpleProductView',
          sku: 'CSM6001',
          name: 'The Atelier',
          urlKey: 'the-atelier',
          shortDescription: '<p>Flagship bean-to-cup machine.</p>',
          images: [{ url: 'https://example.com/atelier.jpg', roles: ['image'] }],
          categories: [{ name: 'Machines', level: 2 }],
          price: { final: { amount: { value: 2199, currency: 'USD' } } },
        },
      ],
    },
  };

  const items = normalizeCommerceProducts(sampleGql);
  assert.equal(items.length, 1);
  assert.equal(items[0].sku, 'CSM6001');
  assert.equal(items[0].price, 2199);
  assert.equal(items[0].category, 'gear');
  assert.equal(items[0].subtitle, 'Flagship bean-to-cup machine.');

  const added = [];
  const res = await addToCommerceCart(
    [{ sku: 'CSM6001', quantity: 1 }, { sku: 'HBEX213', quantity: 2 }],
    { cartApi: { addProductsToCart: async (payload) => { added.push(...payload); } } },
  );
  assert.equal(res.mode, 'adobe-commerce-dropin');
  assert.equal(res.count, 3);
  assert.equal(added.length, 2);
});
