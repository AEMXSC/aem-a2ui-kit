/**
 * Omnichannel Mobile Companion block (`blocks/mobile-companion`).
 *
 * Renders the exact same A2UI v1.0 JSONL streams, governed /cms data models,
 * and verbatim Fréscopa / SecurBank design tokens inside an authentic 390px
 * mobile app viewport alongside a Spectrum 2 omnichannel inspector.
 */
import { createSurfaceStore } from '../../scripts/a2ui/protocol.js';
import { setAtPointer } from '../../scripts/a2ui/data-model.js';
import { renderSurface, h } from '../../scripts/a2ui/render-engine.js';
import { hydrateFromCms } from '../../scripts/a2ui/cms-hydrator.js';
import { addProductsToCart } from '../../scripts/a2ui/commerce-bridge.js';
import {
  COHORTS,
  buildFrescopaMessages,
  buildSecurBankMessages,
  recalculateFrescopa,
  recalculateSecurBank,
  getCohortPrefs,
} from '../../scripts/a2ui/presets.js';
import { createOptelTelemetry, OPTEL_CHECKPOINTS } from '../../scripts/a2ui/telemetry.js';
import { createEdsBlocksCatalog } from '../../catalogs/eds-blocks/renderer.js';

const BASE = new URL('../../', import.meta.url);

export default async function decorate(block) {
  const params = new URLSearchParams(window.location.search);
  const initialBrand = (params.get('brand') || params.get('preset') || 'frescopa').toLowerCase() === 'securbank'
    ? 'securbank'
    : 'frescopa';

  const catalogDef = await fetch(new URL('catalogs/eds-blocks/catalog.json', BASE)).then((r) => r.json());
  const edsRenderer = createEdsBlocksCatalog();
  const store = createSurfaceStore();

  const state = {
    brand: initialBrand,
    cohort: 'everyone',
    cmsData: null,
    surfaceId: initialBrand === 'securbank' ? 'securbank-quote' : 'frescopa-finder',
    jsonlText: '',
    toast: '',
    sheetOpen: false,
    bagItems: new Map(),
    overrideValue: '',
  };

  let telemetry = createOptelTelemetry({ brand: state.brand, catalogId: catalogDef.catalogId });

  async function loadBrand(brand, cohort = 'everyone') {
    state.brand = brand;
    state.cohort = cohort;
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

    const prefs = getCohortPrefs(brand, cohort);
    const msgs = isBank
      ? buildSecurBankMessages(state.cmsData, prefs, catalogDef.catalogId)
      : buildFrescopaMessages(state.cmsData, prefs, catalogDef.catalogId);

    store.clear();
    store.applyMany(msgs);
    state.jsonlText = msgs.map((m) => JSON.stringify(m)).join('\n');
    telemetry.record(OPTEL_CHECKPOINTS.SURFACE, {
      surfaceId: state.surfaceId,
      source: `mobile:${brand}:${cohort}`,
      target: catalogDef.catalogId,
    });
    render();
  }

  function applyCohort(cohortId) {
    state.cohort = cohortId;
    const isBank = state.brand === 'securbank';
    const prefs = getCohortPrefs(state.brand, cohortId);
    const msgs = isBank
      ? buildSecurBankMessages(state.cmsData, prefs, catalogDef.catalogId)
      : buildFrescopaMessages(state.cmsData, prefs, catalogDef.catalogId);
    store.applyMany(msgs);
    state.jsonlText = msgs.map((m) => JSON.stringify(m)).join('\n');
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

    const surface = store.get(state.surfaceId);
    if (!surface) return;
    if (isBank) {
      surface.dataModel.cms = state.cmsData;
      recalculateSecurBank(surface.dataModel);
    } else {
      surface.dataModel.cms = state.cmsData;
      recalculateFrescopa(surface.dataModel);
    }
    state.toast = isBank
      ? `Live APR updated to ${num}% from AEM Content Fragment — zero app update required.`
      : `Live price updated to $${num} from governed catalog — zero app update required.`;
    telemetry.record(OPTEL_CHECKPOINTS.HYDRATE, {
      surfaceId: state.surfaceId,
      source: 'mobile-live-cms-delta',
      target: String(num),
    });
    render();
  }

  async function handleAction(action) {
    const surface = store.get(state.surfaceId);
    if (!surface) return;
    const { name, context = {} } = action;
    telemetry.record(OPTEL_CHECKPOINTS.ACTION, {
      surfaceId: state.surfaceId,
      source: `mobile:${name}`,
      target: String(context.value ?? context.sku ?? context.tab ?? ''),
    });

    if (state.brand === 'frescopa') {
      if (name === 'setField' && context.path) setAtPointer(surface.dataModel, context.path, context.value);
      else if (name === 'toggleProduct' && context.sku) {
        const cur = new Set(surface.dataModel.user?.selectedSkus || []);
        if (cur.has(context.sku)) cur.delete(context.sku);
        else cur.add(context.sku);
        surface.dataModel.user.selectedSkus = [...cur];
      } else if (name === 'addBundleToCart') {
        const selectedSkus = surface.dataModel.user?.selectedSkus || [];
        const items = (surface.dataModel.cms?.items || [])
          .filter((p) => selectedSkus.includes(p.sku))
          .map((p) => ({ sku: p.sku, title: p.title, price: Number(p.price) || 0, quantity: 1 }));
        await addProductsToCart(items);
        for (const item of items) {
          const prev = state.bagItems.get(item.sku);
          state.bagItems.set(item.sku, prev ? { ...prev, quantity: prev.quantity + item.quantity } : { ...item });
        }
        telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
          surfaceId: state.surfaceId,
          source: 'mobile:frescopa-bundle',
          target: String(surface.dataModel.calc?.total || 0),
        });
        state.sheetOpen = true;
      }
      recalculateFrescopa(surface.dataModel);
    } else {
      if (name === 'setField' && context.path) setAtPointer(surface.dataModel, context.path, context.value);
      else if (name === 'requestOffer' || name === 'lockRate') {
        const apr = surface.dataModel.calc?.aprLabel || '6.125% APR';
        const mo = surface.dataModel.calc?.monthlyLabel || '';
        state.toast = `Rate pre-qualification submitted (${apr} · ${mo}).`;
        telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
          surfaceId: state.surfaceId,
          source: 'mobile:securbank-offer',
          target: apr,
        });
      }
      recalculateSecurBank(surface.dataModel);
    }
    render();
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
    const first = state.cmsData?.items?.[0] || {};

    const surfaceMount = h('div', { className: 'mob-surface-mount' });
    if (surface) {
      const rendered = renderSurface({
        surface,
        catalog: catalogDef,
        renderer: edsRenderer,
        onAction: handleAction,
        brand: state.brand,
      });
      surfaceMount.replaceChildren(rendered.element);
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
              h('button', { type: 'button', className: 'is-active' }, 'Rates'),
              h('button', { type: 'button', onClick: () => { state.toast = 'Accounts summary uses the same A2UI catalog tokens.'; render(); } }, 'Accounts'),
              h('button', { type: 'button', onClick: () => { state.toast = 'Card offers are hydrated from AEM Content Fragments.'; render(); } }, 'Offers'),
            ]
            : [
              h('button', { type: 'button', className: 'is-active' }, 'Finder'),
              h('button', { type: 'button', onClick: () => { state.sheetOpen = false; render(); } }, 'Roasts'),
              h('button', { type: 'button', onClick: () => { state.sheetOpen = !state.sheetOpen; render(); } }, `Bag (${bagCount})`),
            ],
        ),
      ),
    );

    const liveModelSnapshot = {
      brand: state.brand,
      cohort: state.cohort,
      user: surface?.dataModel?.user || {},
      calc: surface?.dataModel?.calc || {},
    };

    const side = h(
      'div',
      { className: 'mob-side' },
      h(
        'div',
        { className: 'mob-card' },
        h('h3', {}, '1. Omnichannel Brand & Cohort'),
        h('p', {}, 'Same A2UI v1.0 JSONL stream and governed AEM content rendered inside a 390px native mobile viewport using verbatim Fréscopa and SecurBank tokens.'),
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
        h('h3', {}, '2. Governed Live Update (Zero App Store Release)'),
        h('p', {}, isBank
          ? 'Update the governed Content Fragment APR below and push directly to the mobile surface.'
          : 'Update the governed catalog price below and watch the mobile cards and 15% bundle math update instantly.'),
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
          h('button', { type: 'button', className: 'mob-btn-accent', onClick: pushCmsOverride }, 'Push to Mobile'),
        ),
      ),
      h(
        'div',
        { className: 'mob-card' },
        h('h3', {}, '3. Shared A2UI State & Optel Checkpoints'),
        h(
          'div',
          { className: 'mob-kpi-grid' },
          h('div', { className: 'mob-kpi' }, h('span', { className: 'mob-kpi-label' }, 'Catalog'), h('span', { className: 'mob-kpi-val' }, 'eds-blocks')),
          h('div', { className: 'mob-kpi' }, h('span', { className: 'mob-kpi-label' }, 'Optel Events'), h('span', { className: 'mob-kpi-val' }, summary.totalEvents)),
          h('div', { className: 'mob-kpi' }, h('span', { className: 'mob-kpi-label' }, 'Conversions'), h('span', { className: 'mob-kpi-val' }, summary.conversions)),
        ),
        h('pre', { className: 'mob-pre' }, JSON.stringify(liveModelSnapshot, null, 2)),
        h(
          'details',
          { style: 'margin-top:12px;' },
          h('summary', { className: 'mob-summary' }, 'View Shared A2UI v1.0 JSONL Stream'),
          h('pre', { className: 'mob-pre' }, state.jsonlText),
        ),
      ),
    );

    block.className = 'mobile-companion block';
    block.replaceChildren(h('div', { className: 'mobile-companion-shell' }, device, side));
  }

  await loadBrand(initialBrand, 'everyone');
}
