/**
 * Omnichannel Mobile Companion block (`blocks/mobile-companion`).
 *
 * Proves the real difference between Content Fragments and A2UI on mobile:
 *  - Content Fragments / structured content own the governed DATA (`@path`: APRs, SKUs, prices).
 *  - A2UI owns the INTERACTIVE UI STRUCTURE (`updateComponents`) — morphing the entire mobile
 *    layout/flow (calculator ↔ comparison table ↔ advisor intake; bundle finder ↔ 1-tap refill)
 *    using approved brand catalog components with zero App Store release.
 */
import { createSurfaceStore } from '../../scripts/a2ui/protocol.js';
import { renderSurface, h } from '../../scripts/a2ui/render-engine.js';
import { hydrateFromCms } from '../../scripts/a2ui/cms-hydrator.js';
import { addToCommerceCart } from '../../scripts/a2ui/commerce-bridge.js';
import {
  COHORTS,
  buildFrescopaMessages,
  buildSecurBankMessages,
  getCohortPrefs,
  handlePresetAction,
} from '../../scripts/a2ui/presets.js';
import { createOptelTelemetry, OPTEL_CHECKPOINTS } from '../../scripts/a2ui/telemetry.js';
import { createEdsWidgets } from '../../catalogs/eds-blocks/renderer.js';

const BASE = new URL('../../', import.meta.url);

const LAYOUT_MODES = {
  frescopa: [
    { id: 'default', label: 'Bundle Finder' },
    { id: 'refill', label: '1-Tap Refill' },
    { id: 'compare', label: 'Roast Comparison' },
  ],
  securbank: [
    { id: 'default', label: 'Mortgage Calculator' },
    { id: 'compare', label: 'Rate Comparison' },
    { id: 'advisor', label: 'Advisor Callback' },
  ],
};

function buildAlternateLayoutMessages(brand, mode, cmsData, surface, catalogId) {
  const surfaceId = brand === 'securbank' ? 'securbank-quote' : 'frescopa-finder';
  const items = cmsData?.items || [];

  if (brand === 'securbank' && mode === 'compare') {
    const rows = items.map((r) => [
      r.name,
      `${Number(r.apr).toFixed(3)}%`,
      `${r.termYears} yr`,
      `$${Number(r.originationFee || 0).toLocaleString('en-US')}`,
    ]);
    const best = items[0] || {};
    return [
      {
        version: '1.0',
        updateComponents: {
          surfaceId,
          components: [
            { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['heading', 'metrics', 'table', 'cta', 'disclaimer'] },
            { id: 'heading', type: 'Text', props: { text: 'Compare governed mortgage rates', variant: 'h3' } },
            {
              id: 'metrics',
              type: 'MetricStrip',
              props: {
                items: [
                  { label: 'Featured APR', value: `${Number(best.apr || 6.125).toFixed(3)}%` },
                  { label: 'Loan Products', value: String(items.length) },
                ],
              },
            },
            {
              id: 'table',
              type: 'ComparisonTable',
              props: {
                caption: 'Live rates bound to AEM Content Fragments',
                columns: ['Program', 'APR', 'Term', 'Fee'],
                rows,
                highlightColumn: 1,
              },
            },
            {
              id: 'cta',
              type: 'Button',
              props: { label: 'Switch to Advisor Callback →', variant: 'primary', action: { name: 'switch_layout', context: { layout: 'advisor' } } },
            },
            {
              id: 'disclaimer',
              type: 'Disclaimer',
              props: { text: cmsData?.disclosure || 'Example rates for a fictitious bank, for illustration only.' },
            },
          ],
        },
      },
    ];
  }

  if (brand === 'securbank' && mode === 'advisor') {
    const featured = items[0] || {};
    const monthly = surface?.model?.get('/recommended/monthlyFormatted') || '$2,673/mo';
    return [
      {
        version: '1.0',
        updateComponents: {
          surfaceId,
          components: [
            { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['summary', 'name', 'window', 'submit', 'disclaimer'] },
            {
              id: 'summary',
              type: 'MetricStrip',
              props: {
                items: [
                  { label: featured.name || '30-Yr Fixed', value: `${Number(featured.apr || 6.125).toFixed(3)}% APR` },
                  { label: 'Est. Payment', value: monthly },
                ],
              },
            },
            {
              id: 'name',
              type: 'TextField',
              props: { label: 'Your name', placeholder: 'Alex Morgan', value: '', bind: '/lead/name' },
            },
            {
              id: 'window',
              type: 'ChoicePicker',
              props: {
                label: 'Preferred callback window',
                bind: '/lead/window',
                value: { '@path': '/lead/window' },
                options: [
                  { value: 'today-pm', label: 'Today 2–5 PM' },
                  { value: 'tomorrow-am', label: 'Tomorrow 9–12' },
                  { value: 'email', label: 'Email quote only' },
                ],
              },
            },
            {
              id: 'submit',
              type: 'Button',
              props: { label: 'Request Loan Officer Call', variant: 'primary', action: { name: 'request_callback' } },
            },
            {
              id: 'disclaimer',
              type: 'Disclaimer',
              props: { text: cmsData?.disclosure || 'Example rates for a fictitious bank, for illustration only.' },
            },
          ],
        },
      },
      {
        version: '1.0',
        updateDataModel: { surfaceId, path: '/lead', value: { name: '', window: 'today-pm' } },
      },
    ];
  }

  if (brand === 'frescopa' && mode === 'refill') {
    const bean = items[0] || {};
    return [
      {
        version: '1.0',
        updateComponents: {
          surfaceId,
          components: [
            { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['eyebrow', 'hero-card', 'cadence', 'reorder'] },
            { id: 'eyebrow', type: 'Text', props: { text: '1-Tap Subscriber Refill · Zero App Release', variant: 'h3' } },
            {
              id: 'hero-card',
              type: 'ProductCard',
              props: {
                sku: bean.sku,
                title: bean.title,
                subtitle: bean.subtitle,
                price: bean.price,
                badge: 'YOUR USUAL ROAST',
                image: bean.image ? new URL(bean.image.replace(/^\/+/, ''), BASE).href : '',
                selected: true,
                actionLabel: 'Selected ✓',
                action: { name: 'quick_reorder', context: { sku: bean.sku } },
              },
            },
            {
              id: 'cadence',
              type: 'ChoicePicker',
              props: {
                label: 'Delivery cadence',
                bind: '/refill/cadence',
                value: { '@path': '/refill/cadence' },
                options: [
                  { value: '2w', label: 'Every 2 weeks' },
                  { value: '4w', label: 'Monthly' },
                  { value: 'once', label: 'One-time bag' },
                ],
              },
            },
            {
              id: 'reorder',
              type: 'Button',
              props: {
                label: `Add ${bean.title || 'Roast'} ($${bean.price}) to Bag`,
                variant: 'primary',
                action: { name: 'quick_reorder', context: { sku: bean.sku } },
              },
            },
          ],
        },
      },
      {
        version: '1.0',
        updateDataModel: { surfaceId, path: '/refill', value: { cadence: '2w' } },
      },
    ];
  }

  if (brand === 'frescopa' && mode === 'compare') {
    const roasts = items.filter((p) => p.category === 'beans').length
      ? items.filter((p) => p.category === 'beans')
      : items.slice(0, 4);
    const rows = roasts.map((p) => [
      p.title,
      `$${Number(p.price)}`,
      p.roast || p.category,
      (p.notes || []).slice(0, 2).join(', ') || p.badge || 'Small-batch',
    ]);
    return [
      {
        version: '1.0',
        updateComponents: {
          surfaceId,
          components: [
            { id: 'root', type: 'Column', props: { gap: 'md' }, children: ['heading', 'table', 'cta'] },
            { id: 'heading', type: 'Text', props: { text: 'Compare small-batch roasts', variant: 'h3' } },
            {
              id: 'table',
              type: 'ComparisonTable',
              props: {
                caption: 'Governed prices & tasting notes from /cms',
                columns: ['Roast', 'Price', 'Profile', 'Notes'],
                rows,
                highlightColumn: 1,
              },
            },
            {
              id: 'cta',
              type: 'Button',
              props: {
                label: `Add ${roasts[0]?.title || 'Top Roast'} ($${roasts[0]?.price || 17}) to Bag`,
                variant: 'primary',
                action: { name: 'quick_reorder', context: { sku: roasts[0]?.sku } },
              },
            },
          ],
        },
      },
    ];
  }

  return null;
}

export default async function decorate(block) {
  const params = new URLSearchParams(window.location.search);
  const initialBrand = (params.get('brand') || params.get('preset') || 'frescopa').toLowerCase() === 'securbank'
    ? 'securbank'
    : 'frescopa';

  const catalogDef = await fetch(new URL('catalogs/eds-blocks/catalog.json', BASE)).then((r) => r.json());
  const edsWidgets = createEdsWidgets();
  const store = createSurfaceStore();

  const state = {
    brand: initialBrand,
    cohort: 'everyone',
    layout: 'default',
    cmsData: null,
    surfaceId: initialBrand === 'securbank' ? 'securbank-quote' : 'frescopa-finder',
    messages: [],
    toast: '',
    sheetOpen: false,
    bagItems: new Map(),
    overrideValue: '',
  };

  let telemetry = createOptelTelemetry({ brand: state.brand, catalogId: catalogDef.catalogId });

  function rebuildSurface(cohort = state.cohort, layout = state.layout) {
    state.cohort = cohort;
    state.layout = layout;
    const isBank = state.brand === 'securbank';
    const prefs = getCohortPrefs(state.brand, cohort);
    const baseMsgs = isBank
      ? buildSecurBankMessages(state.cmsData, prefs, catalogDef.catalogId)
      : buildFrescopaMessages(state.cmsData, prefs, catalogDef.catalogId);

    store.clear();
    store.applyMany(baseMsgs);
    const msgs = [...baseMsgs];

    if (layout !== 'default') {
      const altMsgs = buildAlternateLayoutMessages(
        state.brand,
        layout,
        state.cmsData,
        store.get(state.surfaceId),
        catalogDef.catalogId,
      );
      if (altMsgs) {
        store.applyMany(altMsgs);
        msgs.push(...altMsgs);
      }
    }
    state.messages = msgs;
  }

  async function loadBrand(brand, cohort = 'everyone') {
    state.brand = brand;
    state.layout = 'default';
    state.toast = '';
    state.sheetOpen = false;
    state.surfaceId = brand === 'securbank' ? 'securbank-quote' : 'frescopa-finder';
    telemetry = createOptelTelemetry({ brand, catalogId: catalogDef.catalogId });

    const isBank = brand === 'securbank';
    const cmsPath = isBank ? 'content/securbank/rates.json' : 'content/frescopa/products.json';
    const hydrated = await hydrateFromCms({
      url: new URL(cmsPath, BASE).href,
      type: isBank ? 'content-fragment' : 'da-sheet',
      surfaceId: state.surfaceId,
      targetPath: '/cms',
      telemetry,
    });

    state.cmsData = hydrated.data;
    const first = state.cmsData.items?.[0] || {};
    state.overrideValue = String(isBank ? (first.apr ?? 6.125) : (first.price ?? 17));
    rebuildSurface(cohort, 'default');
    render();
  }

  function switchLayout(layoutId) {
    rebuildSurface(state.cohort, layoutId);
    const label = (LAYOUT_MODES[state.brand] || []).find((m) => m.id === layoutId)?.label || layoutId;
    state.toast = `A2UI updateComponents switched mobile layout → ${label} (same governed /cms data, zero app release).`;
    telemetry.record(OPTEL_CHECKPOINTS.SURFACE, {
      surfaceId: state.surfaceId,
      source: `mobile:recompose:${layoutId}`,
      target: catalogDef.catalogId,
    });
    render();
  }

  function applyCohort(cohortId) {
    rebuildSurface(cohortId, state.layout);
    telemetry.record(OPTEL_CHECKPOINTS.ACTION, {
      surfaceId: state.surfaceId,
      source: 'mobile:cohort-switch',
      target: cohortId,
    });
    render();
  }

  function pushCmsOverride() {
    const num = Number(state.overrideValue);
    if (!Number.isFinite(num) || num <= 0) return;
    const first = state.cmsData?.items?.[0];
    if (!first) return;
    const isBank = state.brand === 'securbank';
    if (isBank) first.apr = num;
    else first.price = num;

    rebuildSurface(state.cohort, state.layout);
    state.toast = isBank
      ? `CF data updated to ${num}% APR — reflected automatically across Calculator, Comparison, and Callback layouts.`
      : `Catalog price updated to $${num} — reflected automatically across Finder, Refill, and Comparison layouts.`;
    telemetry.record(OPTEL_CHECKPOINTS.HYDRATE, {
      surfaceId: state.surfaceId,
      source: 'mobile-cf-data-update',
      target: String(num),
    });
    render();
  }

  async function onAction(envelope, surface) {
    const name = envelope.userAction?.name;
    if (name === 'switch_layout' && envelope.userAction?.context?.layout) {
      switchLayout(envelope.userAction.context.layout);
      return;
    }

    if (name === 'request_callback') {
      const leadName = surface.model.get('/lead/name') || 'Member';
      const win = surface.model.get('/lead/window') || 'today-pm';
      const apr = `${Number(state.cmsData?.items?.[0]?.apr || 6.125).toFixed(3)}% APR`;
      state.toast = `Callback scheduled for ${leadName} (${win}) at governed ${apr}.`;
      telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
        surfaceId: state.surfaceId,
        source: 'mobile:advisor-callback',
        target: apr,
      });
      render();
      return;
    }

    if (name === 'quick_reorder') {
      const sku = envelope.userAction?.context?.sku;
      const item = (state.cmsData?.items || []).find((p) => p.sku === sku) || state.cmsData?.items?.[0];
      if (item) {
        const cartItem = { sku: item.sku, title: item.title, price: Number(item.price) || 0, quantity: 1 };
        await addToCommerceCart([cartItem]);
        const prev = state.bagItems.get(cartItem.sku);
        state.bagItems.set(cartItem.sku, prev ? { ...prev, quantity: prev.quantity + 1 } : cartItem);
        state.sheetOpen = true;
        telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
          surfaceId: state.surfaceId,
          source: 'mobile:quick-reorder',
          target: cartItem.sku,
        });
        render();
      }
      return;
    }

    const delta = handlePresetAction(state.brand, envelope, surface);
    if (delta) {
      state.messages.push(delta);
      store.apply(delta);
      render();
      return;
    }

    if (name === 'checkout_bundle') {
      const selected = (surface.model.get('/recommendations') || []).filter((r) => r.selected);
      const bagMultiplier = surface.model.get('/prefs/bagMultiplier') || 1;
      const cartItems = selected.map((item) => ({
        sku: item.sku,
        title: item.title,
        price: Number(item.price) || 0,
        quantity: item.category === 'beans' ? bagMultiplier : 1,
      }));
      await addToCommerceCart(cartItems);
      for (const item of cartItems) {
        const prev = state.bagItems.get(item.sku);
        state.bagItems.set(item.sku, prev ? { ...prev, quantity: prev.quantity + item.quantity } : { ...item });
      }
      state.sheetOpen = true;
      render();
    } else if (name === 'lock_rate') {
      const monthly = surface.model.get('/recommended/monthlyFormatted') || '';
      const apr = surface.model.get('/recommended/aprLabel') || '';
      state.toast = `Mortgage offer saved (${apr ? `${apr} · ` : ''}${monthly}).`;
      render();
    }
  }

  function renderBagSheet() {
    const list = [...state.bagItems.values()];
    const count = list.reduce((s, i) => s + i.quantity, 0);
    const rawTotal = list.reduce((s, i) => s + i.price * i.quantity, 0);
    const discount = list.length >= 2 ? Math.round(rawTotal * 0.15) : 0;
    const total = Math.max(0, rawTotal - discount);

    return h(
      'div',
      {
        className: 'mob-sheet-backdrop',
        hidden: !state.sheetOpen,
        onClick: (e) => {
          if (e.target === e.currentTarget) {
            state.sheetOpen = false;
            render();
          }
        },
      },
      h(
        'div',
        { className: 'mob-sheet', role: 'dialog', 'aria-label': 'Fréscopa Mobile Bag' },
        h('div', { className: 'mob-sheet-handle' }),
        h(
          'div',
          { className: 'mob-sheet-head' },
          h('strong', {}, `Your Fréscopa Bag (${count})`),
          h('button', {
            type: 'button',
            className: 'mob-sheet-close',
            'aria-label': 'Close bag',
            onClick: () => { state.sheetOpen = false; render(); },
          }, '×'),
        ),
        !list.length
          ? h('p', { style: 'font-size:13px;margin:0 0 8px;' }, 'Your bag is empty. Pick items in the Finder and tap Add bundle to bag.')
          : h(
            'div',
            {},
            h(
              'ul',
              { className: 'mob-sheet-list' },
              list.map((i) => h(
                'li',
                {},
                h('div', {}, h('strong', {}, i.title), h('span', {}, `SKU ${i.sku} · Qty ${i.quantity}`)),
                h('strong', {}, `$${(i.price * i.quantity).toLocaleString('en-US')}`),
              )),
            ),
            discount > 0
              ? h('div', { className: 'mob-sheet-line' }, h('span', {}, '15% Bundle savings'), h('span', {}, `-$${discount.toLocaleString('en-US')}`))
              : null,
            h('div', { className: 'mob-sheet-line mob-sheet-total' }, h('span', {}, 'Total'), h('span', {}, `$${total.toLocaleString('en-US')}`)),
            h(
              'div',
              { className: 'mob-sheet-actions' },
              h('button', {
                type: 'button',
                className: 'mob-sheet-clear',
                onClick: () => { state.bagItems.clear(); render(); },
              }, 'Clear bag'),
              h('button', {
                type: 'button',
                className: 'mob-sheet-checkout',
                onClick: () => {
                  state.bagItems.clear();
                  state.sheetOpen = false;
                  state.toast = `Order confirmed (${count} item(s), $${total.toLocaleString('en-US')}) — Optel convert recorded.`;
                  render();
                },
              }, 'Checkout'),
            ),
          ),
      ),
    );
  }

  function render() {
    const surface = store.get(state.surfaceId);
    const isBank = state.brand === 'securbank';
    const bagCount = [...state.bagItems.values()].reduce((s, i) => s + i.quantity, 0);
    const summary = telemetry.summarize();
    const cohorts = COHORTS[state.brand] || [];
    const layouts = LAYOUT_MODES[state.brand] || [];
    const first = state.cmsData?.items?.[0] || {};

    const surfaceMount = h('div', { className: 'mob-surface-mount' });
    if (surface) {
      renderSurface({
        container: surfaceMount,
        surface,
        catalog: catalogDef,
        widgets: edsWidgets,
        telemetry,
        onAction,
        theme: 'a2ui-eds',
        brand: state.brand,
      });
    }

    const device = h(
      'div',
      { className: 'mob-device' },
      h(
        'div',
        { className: 'mob-viewport', 'data-brand': state.brand },
        h(
          'div',
          { className: 'mob-statusbar', 'aria-hidden': 'true' },
          h('span', {}, '9:41'),
          h('div', { className: 'mob-notch' }),
          h('span', { className: 'mob-status-right' }, '5G · 100%'),
        ),
        h(
          'div',
          { className: 'mob-appbar' },
          h('img', {
            src: new URL(isBank ? 'assets/securbank/securbank_logo.svg' : 'assets/frescopa/frescopa-logo-light.svg', BASE).href,
            alt: isBank ? 'SecurBank' : 'Fréscopa',
          }),
          isBank
            ? h('span', { className: 'mob-member-pill' }, 'Mobile Banking')
            : h('button', {
              type: 'button',
              className: 'mob-bag-btn',
              onClick: () => { state.sheetOpen = !state.sheetOpen; render(); },
            }, `Bag (${bagCount})`),
        ),
        h(
          'div',
          { className: 'mob-scroll' },
          h(
            'div',
            { className: 'mob-hero' },
            h('img', {
              src: new URL(isBank ? 'assets/securbank/img/hero.webp' : 'assets/frescopa/img/hero-1.jpg', BASE).href,
              alt: isBank ? 'SecurBank home mortgage' : 'Fréscopa Autumn House Blend',
            }),
            h(
              'div',
              { className: 'mob-hero-copy' },
              h('span', { className: 'mob-hero-eyebrow' }, isBank ? 'SecurBank Home Lending' : 'Autumn Harvest · Roastery'),
              h('h2', {}, isBank ? 'Home mortgage rates, tailored to you.' : 'Coffee roasted for how you brew.'),
            ),
          ),
          state.toast ? h('div', { className: 'mob-toast', role: 'status' }, state.toast) : null,
          surfaceMount,
        ),
        !isBank ? renderBagSheet() : null,
        h(
          'div',
          { className: 'mob-tabbar', role: 'tablist', 'aria-label': 'Mobile app navigation' },
          isBank
            ? [
              h('button', { type: 'button', className: state.layout === 'default' ? 'is-active' : '', onClick: () => switchLayout('default') }, 'Calculator'),
              h('button', { type: 'button', className: state.layout === 'compare' ? 'is-active' : '', onClick: () => switchLayout('compare') }, 'Compare'),
              h('button', { type: 'button', className: state.layout === 'advisor' ? 'is-active' : '', onClick: () => switchLayout('advisor') }, 'Advisor'),
            ]
            : [
              h('button', { type: 'button', className: state.layout === 'default' ? 'is-active' : '', onClick: () => switchLayout('default') }, 'Finder'),
              h('button', { type: 'button', className: state.layout === 'refill' ? 'is-active' : '', onClick: () => switchLayout('refill') }, 'Refill'),
              h('button', { type: 'button', onClick: () => { state.sheetOpen = !state.sheetOpen; render(); } }, `Bag (${bagCount})`),
            ],
        ),
      ),
    );

    const liveModelSnapshot = isBank
      ? {
        brand: state.brand,
        layout: state.layout,
        cohort: state.cohort,
        prefs: surface?.model?.get('/prefs') || {},
        recommended: surface?.model?.get('/recommended') || {},
      }
      : {
        brand: state.brand,
        layout: state.layout,
        cohort: state.cohort,
        prefs: surface?.model?.get('/prefs') || {},
        bundle: surface?.model?.get('/bundle') || {},
      };

    const jsonlText = state.messages.map((m) => JSON.stringify(m)).join('\n');

    const side = h(
      'div',
      { className: 'mob-side' },
      h(
        'div',
        { className: 'mob-card' },
        h('h3', {}, '1. Omnichannel Brand & Cohort'),
        h('p', {}, 'Same A2UI v1.0 JSONL stream and governed AEM content rendered inside a 390px mobile viewport using verbatim Fréscopa and SecurBank tokens.'),
        h(
          'div',
          { className: 'mob-row' },
          h('span', { className: 'mob-label' }, 'Brand:'),
          h('button', {
            type: 'button',
            className: `mob-seg ${!isBank ? 'is-active' : ''}`,
            onClick: () => loadBrand('frescopa', 'everyone'),
          }, 'Fréscopa'),
          h('button', {
            type: 'button',
            className: `mob-seg ${isBank ? 'is-active' : ''}`,
            onClick: () => loadBrand('securbank', 'everyone'),
          }, 'SecurBank'),
        ),
        h(
          'div',
          { className: 'mob-row' },
          h('span', { className: 'mob-label' }, 'Cohort:'),
          cohorts.map((c) => h('button', {
            type: 'button',
            className: `mob-seg ${state.cohort === c.id ? 'is-active' : ''}`,
            onClick: () => applyCohort(c.id),
          }, c.label)),
        ),
        h(
          'div',
          { className: 'mob-row' },
          h('a', { className: 'mob-btn-sec', href: isBank ? '/securbank' : '/frescopa' }, `Open ${isBank ? 'SecurBank' : 'Fréscopa'} Web Page ↗`),
          h('a', { className: 'mob-btn-sec', href: `/tools/a2ui-studio/studio.html?demo=1&preset=${state.brand}` }, 'Open A2UI Studio ↗'),
        ),
      ),
      h(
        'div',
        { className: 'mob-card' },
        h('h3', {}, '2. What A2UI Owns vs. What Content Fragments Own'),
        h('p', {}, 'Content Fragments change values inside a fixed screen. A2UI re-composes the interactive screen layout and flow itself via updateComponents — zero App Store release.'),
        h('div', { className: 'mob-subhead' }, 'A2UI Surface Layout (updateComponents — zero app release)'),
        h(
          'div',
          { className: 'mob-row' },
          layouts.map((m) => h('button', {
            type: 'button',
            className: `mob-seg ${state.layout === m.id ? 'is-active' : ''}`,
            onClick: () => switchLayout(m.id),
          }, m.label)),
        ),
        h('hr', { className: 'mob-divider' }),
        h('div', { className: 'mob-subhead' }, 'Governed Content Fragment / Catalog Data (@path — shared across all layouts)'),
        h(
          'div',
          { className: 'mob-row' },
          h('span', { className: 'mob-label' }, isBank ? `${first.name || '30-Year Fixed'} APR (%):` : `${first.title || 'Midnight Espresso'} ($):`),
          h('input', {
            type: 'number',
            step: isBank ? '0.125' : '1',
            className: 'mob-input',
            value: state.overrideValue,
            onInput: (e) => { state.overrideValue = e.target.value; },
          }),
          h('button', { type: 'button', className: 'mob-btn-accent', onClick: pushCmsOverride }, 'Update CF Value'),
        ),
      ),
      h(
        'div',
        { className: 'mob-card' },
        h('h3', {}, '3. Shared A2UI State & Optel Checkpoints'),
        h(
          'div',
          { className: 'mob-kpi-grid' },
          h('div', { className: 'mob-kpi' }, h('span', { className: 'mob-kpi-label' }, 'Components'), h('span', { className: 'mob-kpi-val' }, surface?.components?.size || 0)),
          h('div', { className: 'mob-kpi' }, h('span', { className: 'mob-kpi-label' }, 'Optel Events'), h('span', { className: 'mob-kpi-val' }, summary.totalEvents)),
          h('div', { className: 'mob-kpi' }, h('span', { className: 'mob-kpi-label' }, 'Conversions'), h('span', { className: 'mob-kpi-val' }, summary.conversions)),
        ),
        h('pre', { className: 'mob-pre' }, JSON.stringify(liveModelSnapshot, null, 2)),
        h(
          'details',
          { style: 'margin-top:12px;' },
          h('summary', { className: 'mob-summary' }, 'View Shared A2UI v1.0 JSONL Stream'),
          h('pre', { className: 'mob-pre' }, jsonlText),
        ),
      ),
    );

    block.className = 'mobile-companion block';
    block.replaceChildren(h('div', { className: 'mobile-companion-shell' }, device, side));
  }

  await loadBrand(initialBrand, 'everyone');
}
