/**
 * Omnichannel Companion block (`blocks/mobile-companion`).
 *
 * Proves why AEM + A2UI beats React/Next.js + Headless CMS alone:
 *  1. One Customer Intent → One A2UI `updateComponents` stream morphs BOTH the
 *     AEM Edge Delivery Web surface (0 KB React/Next.js) and the 390px Mobile App
 *     simultaneously — zero code push, zero App Store release.
 *  2. Governed AEM Content Fragments / Structured Content (`@path`) push live APRs,
 *     SKUs, prices, and disclosures to BOTH Web & Mobile across every composed layout.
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
import {
  INTENT_PROMPTS,
  classifyIntent,
  composeIntentLayout,
} from '../../scripts/a2ui/intent-composer.js';
import { createOptelTelemetry, OPTEL_CHECKPOINTS } from '../../scripts/a2ui/telemetry.js';
import { createEdsWidgets } from '../../catalogs/eds-blocks/renderer.js';

const BASE = new URL('../../', import.meta.url);

const LAYOUT_BUTTONS = {
  frescopa: [
    { id: 'default', label: 'Bundle Finder' },
    { id: 'gift', label: 'Gift Concierge' },
    { id: 'refill', label: '1-Tap Refill' },
    { id: 'compare', label: 'Roast Table' },
  ],
  securbank: [
    { id: 'default', label: 'Calculator' },
    { id: 'hybrid', label: 'Compare + Callback' },
    { id: 'compare', label: 'Rate Table' },
    { id: 'advisor', label: 'Advisor Callback' },
  ],
};

export default async function decorate(block) {
  const params = new URLSearchParams(window.location.search);
  const initialBrand = (params.get('brand') || params.get('preset') || 'frescopa').toLowerCase() === 'securbank'
    ? 'securbank'
    : 'frescopa';
  const initialView = params.get('view') === 'inspector' ? 'inspector' : 'lockstep';

  const catalogDef = await fetch(new URL('catalogs/eds-blocks/catalog.json', BASE)).then((r) => r.json());
  const edsWidgets = createEdsWidgets();
  const store = createSurfaceStore();

  const state = {
    brand: initialBrand,
    view: initialView, // lockstep (Web + Mobile) | inspector (Mobile + State/JSONL)
    cohort: 'everyone',
    layout: 'default',
    promptText: '',
    cmsData: null,
    surfaceId: initialBrand === 'securbank' ? 'securbank-quote' : 'frescopa-finder',
    messages: [],
    banner: '',
    sheetOpen: false,
    bagItems: new Map(),
    overrideValue: '',
  };

  let telemetry = createOptelTelemetry({ brand: state.brand, catalogId: catalogDef.catalogId });

  function rebuildSurface(cohort = state.cohort, layout = state.layout, prompt = state.promptText) {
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
      const surface = store.get(state.surfaceId);
      const composed = composeIntentLayout({
        brand: state.brand,
        mode: layout,
        prompt,
        cmsData: state.cmsData,
        monthlyFormatted: surface?.model?.get('/recommended/monthlyFormatted') || '$2,673/mo',
        baseUrl: BASE,
      });
      if (composed?.messages?.length) {
        store.applyMany(composed.messages);
        msgs.push(...composed.messages);
      }
    }
    state.messages = msgs;
  }

  async function loadBrand(brand, cohort = 'everyone') {
    state.brand = brand;
    state.layout = 'default';
    state.promptText = '';
    state.banner = '';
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
    rebuildSurface(cohort, 'default', '');
    render();
  }

  function runIntent(promptText, explicitMode = null) {
    state.promptText = promptText;
    const mode = explicitMode || classifyIntent(state.brand, promptText);
    rebuildSurface(state.cohort, mode, promptText);
    const label = (LAYOUT_BUTTONS[state.brand] || []).find((b) => b.id === mode)?.label || mode;
    state.banner = `A2UI updateComponents → morphed Web (EDS) + Mobile simultaneously to "${label}" (0 KB React, zero App Store release).`;
    telemetry.record(OPTEL_CHECKPOINTS.SURFACE, {
      surfaceId: state.surfaceId,
      source: `omnichannel:intent:${mode}`,
      target: catalogDef.catalogId,
    });
    render();
  }

  function applyCohort(cohortId) {
    rebuildSurface(cohortId, state.layout, state.promptText);
    telemetry.record(OPTEL_CHECKPOINTS.ACTION, {
      surfaceId: state.surfaceId,
      source: 'omnichannel:cohort',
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

    rebuildSurface(state.cohort, state.layout, state.promptText);
    state.banner = isBank
      ? `AEM Content Fragment updated to ${num}% APR → pushed live to Web & Mobile across every A2UI layout.`
      : `Structured Catalog updated to $${num} → pushed live to Web & Mobile across every A2UI layout.`;
    telemetry.record(OPTEL_CHECKPOINTS.HYDRATE, {
      surfaceId: state.surfaceId,
      source: 'omnichannel:cf-push',
      target: String(num),
    });
    render();
  }

  async function onAction(envelope, surface) {
    const name = envelope.userAction?.name;
    if (name === 'switch_layout' && envelope.userAction?.context?.layout) {
      runIntent(state.promptText, envelope.userAction.context.layout);
      return;
    }

    if (name === 'request_callback') {
      const leadName = surface.model.get('/lead/name') || 'Member';
      const win = surface.model.get('/lead/window') || 'tomorrow-am';
      const apr = `${Number(state.cmsData?.items?.[0]?.apr || 6.125).toFixed(3)}% APR`;
      state.banner = `Advisor callback scheduled for ${leadName} (${win}) at governed ${apr} — Optel convert recorded.`;
      telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
        surfaceId: state.surfaceId,
        source: 'omnichannel:advisor-callback',
        target: apr,
      });
      render();
      return;
    }

    if (name === 'add_gift_set') {
      const skus = envelope.userAction?.context?.skus || [];
      const picks = (state.cmsData?.items || []).filter((p) => skus.includes(p.sku));
      const cartItems = picks.map((p) => ({ sku: p.sku, title: p.title, price: Number(p.price) || 0, quantity: 1 }));
      if (cartItems.length) {
        await addToCommerceCart(cartItems);
        for (const item of cartItems) {
          const prev = state.bagItems.get(item.sku);
          state.bagItems.set(item.sku, prev ? { ...prev, quantity: prev.quantity + 1 } : item);
        }
        state.sheetOpen = true;
        const note = surface.model.get('/gift/note');
        state.banner = `Gift set (${cartItems.length} items) added to bag${note ? ` with note: "${note}"` : ''}.`;
        telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
          surfaceId: state.surfaceId,
          source: 'omnichannel:gift-set',
          target: String(cartItems.length),
        });
        render();
      }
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
          source: 'omnichannel:quick-reorder',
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
      state.banner = `Mortgage offer saved (${apr ? `${apr} · ` : ''}${monthly}) — Optel convert recorded.`;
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
          ? h('p', { style: 'font-size:13px;margin:0 0 8px;' }, 'Your bag is empty. Select items or run a Gift/Refill prompt above.')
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
                  state.banner = `Order confirmed (${count} item(s), $${total.toLocaleString('en-US')}) — Optel convert recorded.`;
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
    const layouts = LAYOUT_BUTTONS[state.brand] || [];
    const intents = INTENT_PROMPTS[state.brand] || [];
    const first = state.cmsData?.items?.[0] || {};

    // Render BOTH Web and Mobile from the exact same surface store!
    const mobileMount = h('div', { className: 'mob-surface-mount' });
    const webMount = h('div', { className: 'mob-web-surface' });
    if (surface) {
      renderSurface({
        container: mobileMount,
        surface,
        catalog: catalogDef,
        widgets: edsWidgets,
        telemetry,
        onAction,
        theme: 'a2ui-eds',
        brand: state.brand,
      });
      if (state.view === 'lockstep') {
        renderSurface({
          container: webMount,
          surface,
          catalog: catalogDef,
          widgets: edsWidgets,
          telemetry,
          onAction,
          theme: 'a2ui-eds',
          brand: state.brand,
        });
      }
    }

    // Top Spectrum 2 Command Card
    const commandCard = h(
      'section',
      { className: 'mob-command-card', 'aria-label': 'Omnichannel A2UI & Content Fragment Controls' },
      h(
        'div',
        { className: 'mob-top-bar' },
        h(
          'div',
          { className: 'mob-group' },
          h('span', { className: 'mob-label' }, 'Brand:'),
          h('button', { type: 'button', className: `mob-seg ${!isBank ? 'is-active' : ''}`, onClick: () => loadBrand('frescopa', 'everyone') }, 'Fréscopa'),
          h('button', { type: 'button', className: `mob-seg ${isBank ? 'is-active' : ''}`, onClick: () => loadBrand('securbank', 'everyone') }, 'SecurBank'),
          h('span', { className: 'mob-label', style: 'margin-left:8px;' }, 'Cohort:'),
          cohorts.map((c) => h('button', {
            type: 'button',
            className: `mob-seg ${state.cohort === c.id ? 'is-active' : ''}`,
            onClick: () => applyCohort(c.id),
          }, c.label)),
        ),
        h(
          'div',
          { className: 'mob-group' },
          h('button', {
            type: 'button',
            className: `mob-seg ${state.view === 'lockstep' ? 'is-active' : ''}`,
            onClick: () => { state.view = 'lockstep'; render(); },
          }, 'Web + Mobile Lockstep'),
          h('button', {
            type: 'button',
            className: `mob-seg ${state.view === 'inspector' ? 'is-active' : ''}`,
            onClick: () => { state.view = 'inspector'; render(); },
          }, 'Mobile + JSONL Inspector'),
        ),
      ),
      h(
        'form',
        {
          className: 'mob-intent-form',
          onSubmit: (e) => {
            e.preventDefault();
            if (state.promptText.trim()) runIntent(state.promptText.trim());
          },
        },
        h('input', {
          type: 'text',
          className: 'mob-intent-input',
          value: state.promptText,
          'aria-label': 'Customer intent prompt',
          placeholder: isBank
            ? 'Type a customer intent (e.g. "Compare 15-yr vs 30-yr and have an advisor call me tomorrow")'
            : 'Type a customer intent (e.g. "Giftable pour-over setup under $200 with a gift note")',
          onInput: (e) => { state.promptText = e.target.value; },
        }),
        h('button', { type: 'submit', className: 'mob-btn-accent' }, 'Compose Web + Mobile'),
      ),
      h(
        'div',
        { className: 'mob-row' },
        h('span', { className: 'mob-label' }, 'Try intent:'),
        intents.map((item) => h('button', {
          type: 'button',
          className: 'mob-chip',
          onClick: () => runIntent(item.prompt, item.id),
        }, item.label)),
      ),
      h(
        'div',
        { className: 'mob-split-controls' },
        h(
          'div',
          { className: 'mob-prop-box' },
          h('div', { className: 'mob-subhead' }, 'A2UI Surface Composition (Zero React Build · Zero App Release)'),
          h('p', { className: 'mob-prop-note' }, 'Re-composes the interactive screen layout on both Web & Mobile via updateComponents.'),
          h(
            'div',
            { className: 'mob-row' },
            layouts.map((b) => h('button', {
              type: 'button',
              className: `mob-seg ${state.layout === b.id ? 'is-active' : ''}`,
              onClick: () => runIntent(state.promptText, b.id),
            }, b.label)),
          ),
        ),
        h(
          'div',
          { className: 'mob-prop-box' },
          h('div', { className: 'mob-subhead' }, 'AEM Content Fragment / Structured Data (@path Push)'),
          h('p', { className: 'mob-prop-note' }, 'Authors govern facts once in EW — updates every Web & Mobile composition instantly.'),
          h(
            'div',
            { className: 'mob-row' },
            h('span', { className: 'mob-label' }, isBank ? `${first.name || '30-Yr Fixed'} APR (%):` : `${first.title || 'Midnight Espresso'} ($):`),
            h('input', {
              type: 'number',
              step: isBank ? '0.125' : '1',
              className: 'mob-input',
              value: state.overrideValue,
              onInput: (e) => { state.overrideValue = e.target.value; },
            }),
            h('button', { type: 'button', className: 'mob-btn-accent', onClick: pushCmsOverride }, 'Push to Web & Mobile'),
          ),
        ),
      ),
    );

    // Authentic 390px Mobile Device Viewport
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
          mobileMount,
        ),
        !isBank ? renderBagSheet() : null,
        h(
          'div',
          { className: 'mob-tabbar', role: 'tablist', 'aria-label': 'Mobile app navigation' },
          isBank
            ? [
              h('button', { type: 'button', className: state.layout === 'default' ? 'is-active' : '', onClick: () => runIntent('', 'default') }, 'Calculator'),
              h('button', { type: 'button', className: state.layout === 'compare' || state.layout === 'hybrid' ? 'is-active' : '', onClick: () => runIntent('', 'compare') }, 'Compare'),
              h('button', { type: 'button', className: state.layout === 'advisor' ? 'is-active' : '', onClick: () => runIntent('', 'advisor') }, 'Advisor'),
            ]
            : [
              h('button', { type: 'button', className: state.layout === 'default' ? 'is-active' : '', onClick: () => runIntent('', 'default') }, 'Finder'),
              h('button', { type: 'button', className: state.layout === 'refill' || state.layout === 'gift' ? 'is-active' : '', onClick: () => runIntent('', 'refill') }, 'Refill'),
              h('button', { type: 'button', onClick: () => { state.sheetOpen = !state.sheetOpen; render(); } }, `Bag (${bagCount})`),
            ],
        ),
      ),
    );

    // Authentic Web EDS Frame (shown in Lockstep mode)
    const webFrame = h(
      'div',
      { className: 'mob-web-frame', 'data-brand': state.brand },
      h(
        'div',
        { className: 'mob-browser-bar' },
        h('span', { className: 'mob-browser-dots', 'aria-hidden': 'true' }, h('span', {}), h('span', {}), h('span', {})),
        h('span', { className: 'mob-browser-url' }, `https://main--aem-a2ui-kit--aemxsc.aem.page/${state.brand}`),
        h('span', { className: 'mob-browser-tag' }, 'AEM EDS · 0 KB React'),
      ),
      h(
        'div',
        { className: 'mob-web-header' },
        h('img', {
          src: new URL(isBank ? 'assets/securbank/securbank_logo.svg' : 'assets/frescopa/frescopa-logo-light.svg', BASE).href,
          alt: isBank ? 'SecurBank' : 'Fréscopa',
        }),
        isBank
          ? h('a', { className: 'mob-btn-sec', href: '/securbank' }, 'Full Web Page ↗')
          : h('div', { className: 'mob-group' },
            h('button', { type: 'button', className: 'mob-bag-btn', onClick: () => { state.sheetOpen = !state.sheetOpen; render(); } }, `Bag (${bagCount})`),
            h('a', { className: 'mob-btn-sec', href: '/frescopa' }, 'Full Page ↗'),
          ),
      ),
      h('div', { className: 'mob-web-body' }, webMount),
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

    const inspectorPanel = h(
      'div',
      { className: 'mob-side' },
      h(
        'div',
        { className: 'mob-card' },
        h('h3', {}, 'Why AEM + A2UI Beats React / Next.js'),
        h('p', {}, 'One governed A2UI v1.0 JSONL stream renders natively in AEM Edge Delivery (0 KB React runtime) and inside the mobile app — no duplicated JSX/SwiftUI builds, no App Store wait, and every APR/SKU stays locked to AEM Content Fragments.'),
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

    const stage = state.view === 'lockstep'
      ? h('div', { className: 'mob-stage-lockstep' }, webFrame, device)
      : h('div', { className: 'mob-stage-inspector' }, device, inspectorPanel);

    const bannerEl = h(
      'div',
      { className: 'mob-sync-banner', hidden: !state.banner, role: 'status' },
      h('span', {}, state.banner),
      h('span', { style: 'font-size:11.5px;opacity:0.85;white-space:nowrap;' }, `Optel events: ${summary.totalEvents}`),
    );

    block.className = 'mobile-companion block';
    block.replaceChildren(h('div', { className: 'mobile-companion-wrap' }, commandCard, bannerEl, stage));
  }

  await loadBrand(initialBrand, 'everyone');
}
