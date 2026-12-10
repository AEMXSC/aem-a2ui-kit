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
import {
  normalizeDaSheet,
  normalizeContentFragments,
  parsePlainHtmlBlocks,
} from '../scripts/a2ui/cms-hydrator.js';
import {
  COHORTS,
  buildFrescopaMessages,
  buildSecurBankMessages,
  buildGuardrailTestMessage,
  getCohortPrefs,
  handlePresetAction,
} from '../scripts/a2ui/presets.js';
import { installIntoSite } from '../bin/install.mjs';
import { detectWorkspaceOrigin, workspaceUrls } from '../scripts/a2ui/ew-host.js';
import { classifyIntent, composeIntentLayout } from '../scripts/a2ui/intent-composer.js';
import {
  getCohortProfile,
  buildCohortStructuralMessages,
  computeRefiMetrics,
  buildRogueLlmMessage,
} from '../scripts/a2ui/cohort-experiences.js';
import { parseOf1Ndjson, queryOf1OrCompose } from '../scripts/a2ui/of1-adapter.js';
import {
  buildA2uiSystemPrompt,
  extractJsonlMessages,
  generateLiveA2uiSurface,
  continueLiveA2uiAction,
} from '../scripts/a2ui/live-llm.js';
import {
  createOptelTelemetry,
  OPTEL_CHECKPOINTS,
  toAepXdmPreview,
  getSyntheticOptelReport,
  summarizeOptelBundles,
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
  assert.equal(rumCalls[0].checkpoint, 'viewblock');
  assert.equal(rumCalls[1].checkpoint, 'convert');

  const summary = telemetry.summarize();
  assert.equal(summary.surfacesRendered, 1);
  assert.equal(summary.conversions, 1);
  assert.equal(summary.conversionRate, 100);

  const xdm = toAepXdmPreview(conv);
  assert.equal(xdm.eventType, 'web.webinteraction.linkClicks');
  assert.equal(xdm._experience.a2ui.brand, 'securbank');
  assert.equal(xdm._experience.a2ui.rumCheckpoint, 'convert');

  // Verify live Optel bundle aggregation rules (weight, bot exclusion, p75 CWV)
  const agg = summarizeOptelBundles([
    {
      url: 'https://www.example.com/en/search/doctors',
      userAgent: 'desktop:windows',
      weight: 100,
      events: [
        { checkpoint: 'top' },
        { checkpoint: 'viewblock', source: '.a2ui-surface' },
        { checkpoint: 'click', source: '.a2ui-surface button' },
        { checkpoint: 'cwv-lcp', value: 1400 },
        { checkpoint: 'cwv-inp', value: 75 },
      ],
    },
    {
      url: 'https://www.example.com/',
      userAgent: 'bot:crawler',
      weight: 100,
      events: [{ checkpoint: 'top' }],
    },
  ]);
  assert.equal(agg.views, 100);
  assert.equal(agg.botViews, 100);
  assert.equal(agg.engagementRate, 100);
  assert.equal(agg.a2uiViews, 100);
  assert.equal(agg.p75LcpMs, 1400);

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

test('plain-html hydrator + cohorts + installer dry-run', async () => {
  const samplePlainHtml = `
    <div>
      <div class="cards-product">
        <div>
          <div><picture><img src="/media/house-pour.jpg" alt="The house pour"></picture></div>
          <div>
            <h3>The house pour</h3>
            <p>Our everyday blend, coaxed a little rounder for the season.</p>
            <p>$14</p>
          </div>
        </div>
        <div>
          <div><picture><img src="/media/atelier.jpg" alt="The Atelier"></picture></div>
          <div>
            <h3>The Atelier</h3>
            <p>Flagship bean-to-cup espresso machine.</p>
            <p>$2,199</p>
          </div>
        </div>
      </div>
    </div>
  `;

  const items = parsePlainHtmlBlocks(samplePlainHtml, {
    blockName: 'cards-product',
    origin: 'https://main--frescopa26--aemxsc.preview.da.live',
  });
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'The house pour');
  assert.equal(items[0].price, 14);
  assert.equal(items[1].price, 2199);
  assert.equal(items[1].category, 'gear');

  // Cohorts resolve distinct defaults for both verticals
  assert.equal(COHORTS.frescopa.length, 4);
  assert.equal(getCohortPrefs('frescopa', 'returning-member').cups, 5);
  assert.equal(getCohortPrefs('securbank', 'refinance-saver').goal, 'refinance');
  assert.equal(getCohortPrefs('securbank', 'first-time-buyer').downPercent, 5);

  // Installer dry-run lists all portable kit files without modifying target
  const dry = await installIntoSite(ROOT, { dryRun: true });
  assert.equal(dry.dryRun, true);
  assert.ok(dry.files.some((f) => f.replace(/\\/g, '/') === 'blocks/a2ui-surface/a2ui-surface.js'));
  assert.ok(dry.files.some((f) => f.replace(/\\/g, '/') === 'skills/a2ui-surface/SKILL.md'));

  // Host detection stays on author.aem.live or da.live
  assert.equal(
    detectWorkspaceOrigin({ ancestorOrigins: ['https://author.aem.live'] }),
    'https://author.aem.live',
  );
  assert.equal(
    detectWorkspaceOrigin({ referrer: 'https://da.live/canvas#/aemxsc/aem-a2ui-kit/index' }),
    'https://da.live',
  );
  assert.equal(
    detectWorkspaceOrigin({ search: '?host=author.aem.live' }),
    'https://author.aem.live',
  );
  const urls = workspaceUrls('https://author.aem.live', { org: 'aemxsc', site: 'aem-a2ui-kit', path: '/frescopa' });
  assert.equal(urls.sdk, 'https://author.aem.live/nx/utils/sdk.js');
  assert.equal(urls.canvas, 'https://author.aem.live/canvas#/aemxsc/aem-a2ui-kit/frescopa');
});

test('intent-composer: classifies prompts and composes catalog-valid A2UI layouts for both brands', async () => {
  const [edsCatalog, spectrumCatalog, frescopaRaw, securbankRaw] = await Promise.all([
    loadJson('catalogs/eds-blocks/catalog.json'),
    loadJson('catalogs/spectrum/catalog.json'),
    loadJson('content/frescopa/products.json'),
    loadJson('content/securbank/rates.json'),
  ]);

  assert.equal(classifyIntent('frescopa', 'Show me a giftable setup under $200 with a gift note'), 'gift');
  assert.equal(classifyIntent('frescopa', 'Fast 1-tap refill every 2 weeks'), 'refill');
  assert.equal(classifyIntent('securbank', 'Compare 15-yr vs 30-yr and have an advisor call me tomorrow'), 'hybrid');
  assert.equal(classifyIntent('securbank', 'Schedule a loan officer callback'), 'advisor');

  const frescopaCms = { source: frescopaRaw.source, items: normalizeDaSheet(frescopaRaw) };
  const securbankCms = normalizeContentFragments(securbankRaw);

  for (const mode of ['gift', 'refill', 'compare']) {
    const store = createSurfaceStore();
    store.applyMany(buildFrescopaMessages(frescopaCms, {}, edsCatalog.catalogId));
    const composed = composeIntentLayout({ brand: 'frescopa', mode, prompt: 'Gift under $200', cmsData: frescopaCms });
    assert.ok(composed?.messages?.length >= 1, `Expected messages for frescopa:${mode}`);
    store.applyMany(composed.messages);
    const surface = store.get('frescopa-finder');
    for (const cat of [edsCatalog, spectrumCatalog]) {
      const check = validateSurface(surface, cat);
      assert.equal(check.stats.fallbacks, 0, `Unexpected fallback in frescopa:${mode}`);
      assert.equal(check.stats.repaired, 0, `Unexpected repair in frescopa:${mode}`);
    }
  }

  for (const mode of ['hybrid', 'compare', 'advisor']) {
    const store = createSurfaceStore();
    store.applyMany(buildSecurBankMessages(securbankCms, {}, edsCatalog.catalogId));
    const composed = composeIntentLayout({ brand: 'securbank', mode, cmsData: securbankCms });
    assert.ok(composed?.messages?.length >= 1, `Expected messages for securbank:${mode}`);
    store.applyMany(composed.messages);
    const surface = store.get('securbank-quote');
    for (const cat of [edsCatalog, spectrumCatalog]) {
      const check = validateSurface(surface, cat);
      assert.equal(check.stats.fallbacks, 0, `Unexpected fallback in securbank:${mode}`);
      assert.equal(check.stats.repaired, 0, `Unexpected repair in securbank:${mode}`);
    }
  }
});

test('cohort-experiences & of1-adapter: distinct hero imagery, structural A2UI layouts, and OF1 fallback', async () => {
  const [edsCatalog, spectrumCatalog, frescopaRaw, securbankRaw] = await Promise.all([
    loadJson('catalogs/eds-blocks/catalog.json'),
    loadJson('catalogs/spectrum/catalog.json'),
    loadJson('content/frescopa/products.json'),
    loadJson('content/securbank/rates.json'),
  ]);
  const frescopaCms = { source: frescopaRaw.source, items: normalizeDaSheet(frescopaRaw) };
  const securbankCms = normalizeContentFragments(securbankRaw);

  // Every cohort has a unique hero image and passes both catalogs cleanly
  const frHeroes = new Set();
  for (const c of ['everyone', 'new-visitor', 'returning-member', 'pour-over-enthusiast']) {
    const profile = getCohortProfile('frescopa', c);
    frHeroes.add(profile.heroImage);
    const store = createSurfaceStore();
    store.applyMany(buildFrescopaMessages(frescopaCms, getCohortPrefs('frescopa', c), edsCatalog.catalogId));
    const extra = buildCohortStructuralMessages({
      brand: 'frescopa',
      cohortId: c,
      cmsData: frescopaCms,
      baseSurface: store.get('frescopa-finder'),
    });
    if (c !== 'everyone') assert.ok(extra.length >= 1, `Expected structural update for frescopa:${c}`);
    store.applyMany(extra);
    const surface = store.get('frescopa-finder');
    for (const cat of [edsCatalog, spectrumCatalog]) {
      const check = validateSurface(surface, cat);
      assert.equal(check.stats.fallbacks, 0, `Fallback in frescopa cohort:${c}`);
      assert.equal(check.stats.repaired, 0, `Repair in frescopa cohort:${c}`);
    }
  }
  assert.equal(frHeroes.size, 4);

  const sbHeroes = new Set();
  for (const c of ['everyone', 'first-time-buyer', 'refinance-saver', 'move-up-buyer']) {
    const profile = getCohortProfile('securbank', c);
    sbHeroes.add(profile.heroImage);
    const store = createSurfaceStore();
    store.applyMany(buildSecurBankMessages(securbankCms, getCohortPrefs('securbank', c), edsCatalog.catalogId));
    const extra = buildCohortStructuralMessages({
      brand: 'securbank',
      cohortId: c,
      cmsData: securbankCms,
      baseSurface: store.get('securbank-quote'),
    });
    if (c !== 'everyone') assert.ok(extra.length >= 1, `Expected structural update for securbank:${c}`);
    store.applyMany(extra);
    const surface = store.get('securbank-quote');
    for (const cat of [edsCatalog, spectrumCatalog]) {
      const check = validateSurface(surface, cat);
      assert.equal(check.stats.fallbacks, 0, `Fallback in securbank cohort:${c}`);
      assert.equal(check.stats.repaired, 0, `Repair in securbank cohort:${c}`);
    }
  }
  assert.equal(sbHeroes.size, 4);

  // OF1 NDJSON parser & graceful fallback on tenant sync error
  const parsed = parseOf1Ndjson('{"type":"error","message":"no templates materialized"}\n');
  assert.equal(parsed.error, 'no templates materialized');
  const fallback = await queryOf1OrCompose({
    brand: 'frescopa',
    prompt: 'Show me a gift under $200 with a note',
    cmsData: frescopaCms,
    of1Endpoint: 'https://example.of1.live/api/generate',
    fetchImpl: async () => ({ ok: true, text: async () => '{"type":"error","message":"no templates"}\n' }),
  });
  assert.equal(fallback.mode, 'gift');
  assert.equal(fallback.source, 'a2ui-local');
});

test('live-llm: builds grounded prompt, parses fenced JSONL from Gemini/OpenAI/Worker, and validates guardrails', async () => {
  const [edsCatalog, frescopaRaw] = await Promise.all([
    loadJson('catalogs/eds-blocks/catalog.json'),
    loadJson('content/frescopa/products.json'),
  ]);
  const frescopaCms = { source: frescopaRaw.source, items: normalizeDaSheet(frescopaRaw) };

  const sysPrompt = buildA2uiSystemPrompt({
    brand: 'frescopa',
    surfaceId: 'frescopa-finder',
    catalog: edsCatalog,
    cmsData: frescopaCms,
    baseUrl: 'https://main--aem-a2ui-kit--aemxsc.aem.page/',
  });
  assert.ok(sysPrompt.includes('ComparisonTable'));
  assert.ok(sysPrompt.includes(frescopaCms.items[0].sku));

  const fenced = [
    '```jsonl',
    '{"version":"1.0","updateComponents":{"surfaceId":"frescopa-finder","components":[{"id":"root","type":"Column","props":{"gap":"md"},"children":["h","f"]},{"id":"h","type":"Text","props":{"text":"Light roasts under $25","variant":"h3"}},{"id":"f","type":"TextField","props":{"label":"What grinder do you own?","placeholder":"Fellow Ode","value":"","bind":"/grinder"}}]}}',
    '```',
  ].join('\n');
  const parsed = extractJsonlMessages(fenced);
  assert.equal(parsed.length, 1);
  assert.equal((parsed[0].payload?.components || parsed[0].updateComponents?.components).length, 3);

  // Mock Gemini live call
  const geminiRes = await generateLiveA2uiSurface({
    brand: 'frescopa',
    prompt: 'Light roasts under $25 and ask what grinder I own',
    surfaceId: 'frescopa-finder',
    catalog: edsCatalog,
    cmsData: frescopaCms,
    config: { provider: 'gemini', apiKey: 'test-key', model: 'gemini-2.5-flash' },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: fenced }] } }] }),
    }),
  });
  assert.equal(geminiRes.mode, 'live-llm');
  assert.equal(geminiRes.source, 'llm:gemini');

  const store = createSurfaceStore();
  store.applyMany(buildFrescopaMessages(frescopaCms, {}, edsCatalog.catalogId));
  store.applyMany(geminiRes.messages);
  const check = validateSurface(store.get('frescopa-finder'), edsCatalog);
  assert.equal(check.stats.fallbacks, 0);

  // Mock Worker live call
  const workerRes = await generateLiveA2uiSurface({
    brand: 'frescopa',
    prompt: 'Light roasts under $25',
    surfaceId: 'frescopa-finder',
    catalog: edsCatalog,
    cmsData: frescopaCms,
    config: { provider: 'worker', endpoint: 'https://aem-a2ui-agent.example.workers.dev' },
    fetchImpl: async () => ({ ok: true, text: async () => fenced }),
  });
  assert.equal(workerRes.source, 'llm:worker');

  // Unconfigured fallback
  const localRes = await generateLiveA2uiSurface({
    brand: 'frescopa',
    prompt: 'Gift under $200 with note',
    surfaceId: 'frescopa-finder',
    catalog: edsCatalog,
    cmsData: frescopaCms,
    config: { provider: 'none' },
  });
  assert.equal(localRes.mode, 'gift');
  assert.equal(localRes.source, 'local');

  // Bi-directional Step-2 userAction loop
  const step2Res = await continueLiveA2uiAction({
    brand: 'frescopa',
    actionName: 'save_setup',
    userState: { user: { grinder: 'Fellow Ode' } },
    previousPrompt: 'Light roasts under $25 and ask what grinder I own',
    surfaceId: 'frescopa-finder',
    catalog: edsCatalog,
    cmsData: frescopaCms,
    config: { provider: 'gemini', apiKey: 'test-key', model: 'gemini-2.5-flash' },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{
              text: '{"version":"1.0","updateComponents":{"surfaceId":"frescopa-finder","components":[{"id":"root","type":"Column","props":{"gap":"md"},"children":["h","m"]},{"id":"h","type":"Text","props":{"text":"Fellow Ode Pour-Over Dial-In","variant":"h3"}},{"id":"m","type":"MetricStrip","props":{"items":[{"label":"Grind Setting","value":"4.5"},{"label":"Water Temp","value":"204°F"}]}}]}}',
            }],
          },
        }],
      }),
    }),
  });
  assert.equal(step2Res.step, 2);
  assert.equal(step2Res.source, 'llm:gemini:step2');
  assert.equal(step2Res.messages.length, 1);

  // Interactive Refinance Saver break-even math & Rogue LLM guardrail proof
  const refi = computeRefiMetrics(7.25, 440000, 6.125, 3495);
  assert.ok(refi.monthlySave > 300, `Expected >$300/mo savings, got ${refi.monthlySave}`);
  assert.ok(refi.breakEven > 0 && refi.breakEven < 15, `Expected realistic break-even, got ${refi.breakEven}`);

  const rogueStore = createSurfaceStore();
  rogueStore.applyMany(buildFrescopaMessages(frescopaCms, {}, edsCatalog.catalogId));
  rogueStore.apply(buildRogueLlmMessage('frescopa-finder', 'frescopa', ['controls']));
  const rogueCheck = validateSurface(rogueStore.get('frescopa-finder'), edsCatalog);
  assert.equal(rogueCheck.stats.fallbacks, 1);
});

test('frescopa cups slider: structurally morphs A2UI components across supply tiers and preserves selections', async () => {
  const [edsCatalog, spectrumCatalog, frescopaRaw] = await Promise.all([
    loadJson('catalogs/eds-blocks/catalog.json'),
    loadJson('catalogs/spectrum/catalog.json'),
    loadJson('content/frescopa/products.json'),
  ]);
  const frescopaCms = { source: frescopaRaw.source, items: normalizeDaSheet(frescopaRaw) };
  const store = createSurfaceStore();
  store.applyMany(buildFrescopaMessages(frescopaCms, { cups: 2 }, edsCatalog.catalogId));
  const surface = store.get('frescopa-finder');

  // Toggle a custom SKU selection first — slider must preserve it
  const toggle = handlePresetAction('frescopa', buildUserAction({
    surfaceId: 'frescopa-finder',
    name: 'toggle_sku',
    sourceComponentId: 'product-card-tpl',
    context: { sku: 'HBEX213' },
  }), surface);
  store.apply(toggle);
  const selectedAfterToggle = surface.model.get('/recommendations').filter((r) => r.selected).map((r) => r.sku);

  // Slide to 4 cups/day -> injects cadence-card (ChoicePicker) via updateComponents
  surface.model.set('/prefs/cups', 4);
  const delta4 = handlePresetAction('frescopa', buildUserAction({
    surfaceId: 'frescopa-finder',
    name: 'recompute_frescopa',
    sourceComponentId: 'cups-slider',
    context: { trigger: 'cups' },
  }), surface);
  assert.ok(Array.isArray(delta4) && delta4.length === 2, 'Expected [updateDataModel, updateComponents]');
  store.applyMany(delta4);
  assert.ok(surface.components.get('root').children.includes('cadence-card'));
  assert.ok(surface.components.has('cadence-picker'));
  assert.equal(surface.model.get('/prefs/bagMultiplier'), 3);
  assert.deepEqual(
    surface.model.get('/recommendations').filter((r) => r.selected).map((r) => r.sku),
    selectedAfterToggle,
  );

  // Slide to 6 cups/day -> upgrades to Studio & Home Office (injects TextField office-label + 20% tier)
  surface.model.set('/prefs/cups', 6);
  const delta6 = handlePresetAction('frescopa', buildUserAction({
    surfaceId: 'frescopa-finder',
    name: 'recompute_frescopa',
    sourceComponentId: 'cups-slider',
    context: { trigger: 'cups' },
  }), surface);
  store.applyMany(delta6);
  assert.ok(surface.components.has('office-label'));
  assert.equal(surface.model.get('/prefs/bagMultiplier'), 5);
  assert.match(surface.model.get('/bundle/savings'), /20%/);

  for (const catalog of [edsCatalog, spectrumCatalog]) {
    const check = validateSurface(surface, catalog);
    assert.equal(check.issues.length, 0, `Issues in ${catalog.name}: ${JSON.stringify(check.issues)}`);
  }

  // Slide back down to 2 cups/day -> cleanly removes cadence-card from root
  surface.model.set('/prefs/cups', 2);
  const delta2 = handlePresetAction('frescopa', buildUserAction({
    surfaceId: 'frescopa-finder',
    name: 'recompute_frescopa',
    sourceComponentId: 'cups-slider',
    context: { trigger: 'cups' },
  }), surface);
  store.applyMany(delta2);
  assert.ok(!surface.components.get('root').children.includes('cadence-card'));
});
