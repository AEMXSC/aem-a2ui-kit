/**
 * Omnichannel Mobile Companion block (`blocks/mobile-companion`).
 *
 * Clean, calm two-mode presentation:
 *  - Default ("Mobile app"): 396px native brand viewport + focused 2-step story panel
 *    (1. Ask the app → A2UI re-composes mobile screen with zero App Store release;
 *     2. Update AEM Content Fragment → live governed data across every layout;
 *     collapsible Presenter Details for Cohort, JSONL, and Optel).
 *  - Optional ("Web + mobile sync"): Single slim ask bar above side-by-side Web (AEM EDS)
 *    and Mobile viewports morphing in exact lockstep from one A2UI JSONL stream.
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
import {
  getCohortProfile,
  buildCohortStructuralMessages,
  computeRefiMetrics,
  buildRogueLlmMessage,
} from '../../scripts/a2ui/cohort-experiences.js';
import { validateSurface } from '../../scripts/a2ui/guardrails.js';
import {
  loadLlmConfig,
  saveLlmConfig,
  isLlmConfigured,
  generateLiveA2uiSurface,
  continueLiveA2uiAction,
} from '../../scripts/a2ui/live-llm.js';
import { createOptelTelemetry, OPTEL_CHECKPOINTS } from '../../scripts/a2ui/telemetry.js';
import { createEdsWidgets } from '../../catalogs/eds-blocks/renderer.js';

const BASE = new URL('../../', import.meta.url);

export default async function decorate(block) {
  const params = new URLSearchParams(window.location.search);
  const initialBrand = (params.get('brand') || params.get('preset') || 'frescopa').toLowerCase() === 'securbank'
    ? 'securbank'
    : 'frescopa';
  const initialView = params.get('view') === 'sync' ? 'sync' : 'focus';

  const catalogDef = await fetch(new URL('catalogs/eds-blocks/catalog.json', BASE)).then((r) => r.json());
  const edsWidgets = createEdsWidgets();
  const store = createSurfaceStore();

  const state = {
    brand: initialBrand,
    view: initialView, // focus (Mobile + Story) | sync (Web + Mobile side-by-side)
    cohort: 'everyone',
    layout: 'default',
    promptText: '',
    cmsData: null,
    surfaceId: initialBrand === 'securbank' ? 'securbank-quote' : 'frescopa-finder',
    messages: [],
    liveLlmMessages: null,
    isComposing: false,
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

    if (layout === 'live-llm' && Array.isArray(state.liveLlmMessages) && state.liveLlmMessages.length) {
      store.applyMany(state.liveLlmMessages);
      msgs.push(...state.liveLlmMessages);
    } else if (layout !== 'default') {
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
    } else if (cohort && cohort !== 'everyone') {
      const cohortMsgs = buildCohortStructuralMessages({
        brand: state.brand,
        cohortId: cohort,
        cmsData: state.cmsData,
        baseSurface: store.get(state.surfaceId),
        baseUrl: BASE,
      });
      if (cohortMsgs.length) {
        store.applyMany(cohortMsgs);
        msgs.push(...cohortMsgs);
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

  async function runIntent(promptText, explicitMode = null) {
    state.promptText = promptText;
    if (explicitMode === 'default') {
      state.liveLlmMessages = null;
      rebuildSurface(state.cohort, 'default', '');
      state.banner = 'Restored default screen.';
      render();
      return;
    }

    const surface = store.get(state.surfaceId);
    state.isComposing = true;
    render();
    try {
      const result = await generateLiveA2uiSurface({
        brand: state.brand,
        prompt: promptText,
        explicitMode,
        surfaceId: state.surfaceId,
        catalog: catalogDef,
        cmsData: state.cmsData,
        monthlyFormatted: surface?.model?.get('/recommended/monthlyFormatted') || '$2,673/mo',
        baseUrl: BASE.href,
      });
      state.isComposing = false;
      const mode = result.mode || 'default';
      state.liveLlmMessages = mode === 'live-llm' ? result.messages : null;
      rebuildSurface(state.cohort, mode, promptText);
      state.banner = result.summary || (state.view === 'sync'
        ? 'Updated both Web and Mobile screen layouts from one A2UI JSONL stream.'
        : 'Updated the mobile app screen layout via A2UI JSONL with no App Store release.');
      telemetry.record(OPTEL_CHECKPOINTS.SURFACE, {
        surfaceId: state.surfaceId,
        source: `${result.source}:mobile:${mode}`,
        target: catalogDef.catalogId,
        latencyMs: result.latencyMs || 0,
      });
      render();
    } catch (err) {
      state.isComposing = false;
      state.banner = `Live AI error: ${err.message}`;
      render();
    }
  }

  function applyCohort(cohortId) {
    state.promptText = '';
    state.liveLlmMessages = null;
    const profile = getCohortProfile(state.brand, cohortId, BASE);
    rebuildSurface(cohortId, 'default', '');
    state.banner = profile.changeSummary;
    telemetry.record(OPTEL_CHECKPOINTS.SURFACE, {
      surfaceId: state.surfaceId,
      source: `mobile:cohort:${cohortId}`,
      target: catalogDef.catalogId,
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
      ? `Updated AEM Content Fragment to ${num}% APR across every screen layout.`
      : `Updated governed catalog price to $${num} across every screen layout.`;
    telemetry.record(OPTEL_CHECKPOINTS.HYDRATE, {
      surfaceId: state.surfaceId,
      source: 'mobile:cf-push',
      target: String(num),
    });
    render();
  }

  async function onAction(envelope, surface) {
    const name = envelope.userAction?.name;
    if (name === 'update_refi_rate') {
      const refi = surface.model.get('/refi') || {};
      const nextRate = Number(envelope.userAction?.context?.value ?? refi.currentRate ?? 7.25);
      const calc = computeRefiMetrics(nextRate, refi.balance || 440000, refi.newApr || 6.125, refi.closingCost || 3495);
      const deltaMsg = {
        version: '1.0',
        updateDataModel: {
          surfaceId: state.surfaceId,
          path: '/refi',
          op: 'replace',
          value: { ...refi, currentRate: calc.currentRate, metrics: calc.metrics },
        },
      };
      state.messages.push(deltaMsg);
      store.apply(deltaMsg);
      render();
      return;
    }
    if (name === 'switch_layout' && envelope.userAction?.context?.layout) {
      runIntent(state.promptText, envelope.userAction.context.layout);
      return;
    }

    if (name === 'request_callback') {
      const leadName = surface.model.get('/lead/name') || 'there';
      const win = surface.model.get('/lead/window') || 'tomorrow-am';
      const apr = `${Number(state.cmsData?.items?.[0]?.apr || 6.125).toFixed(3)}% APR`;
      state.banner = `Scheduled advisor callback for ${leadName} (${win}) at ${apr}.`;
      telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
        surfaceId: state.surfaceId,
        source: 'mobile:advisor-callback',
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
        state.banner = `Added ${cartItems.length}-item gift set to your bag${note ? ` with note "${note}"` : ''}.`;
        telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
          surfaceId: state.surfaceId,
          source: 'mobile:gift-set',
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
          source: 'mobile:quick-reorder',
          target: cartItem.sku,
        });
        render();
      }
      return;
    }

    const delta = handlePresetAction(state.brand, envelope, surface);
    if (delta) {
      const deltas = Array.isArray(delta) ? delta : [delta];
      state.messages.push(...deltas);
      store.applyMany(deltas);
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
      state.banner = `Saved mortgage offer (${apr ? `${apr}, ` : ''}${monthly}).`;
      render();
    } else if (name && !['set_brew', 'set_cups', 'toggle_item', 'set_goal', 'set_home_price', 'set_down_percent'].includes(name)) {
      const snap = surface.model.snapshot();
      const { cms: _cms, ...userState } = snap || {};
      const llmCfg = loadLlmConfig();
      if (isLlmConfigured(llmCfg) && state.layout === 'live-llm') {
        state.isComposing = true;
        state.banner = `Sending userAction "${name}" to ${llmCfg.provider} for Step 2…`;
        render();
        try {
          const step2 = await continueLiveA2uiAction({
            brand: state.brand,
            actionName: name,
            actionContext: envelope.userAction?.context || {},
            userState,
            previousPrompt: state.promptText,
            surfaceId: state.surfaceId,
            catalog: catalogDef,
            cmsData: state.cmsData,
            baseUrl: BASE.href,
            config: llmCfg,
          });
          state.isComposing = false;
          if (step2?.messages?.length) {
            state.liveLlmMessages = step2.messages;
            rebuildSurface(state.cohort, 'live-llm', state.promptText);
            state.banner = step2.summary;
            telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
              surfaceId: state.surfaceId,
              source: step2.source,
              target: name,
              latencyMs: step2.latencyMs,
            });
            render();
            return;
          }
        } catch (err) {
          state.isComposing = false;
          state.banner = `Step 2 AI error: ${err.message}`;
          render();
          return;
        }
      } else {
        state.banner = `Submitted "${name}" with your selections.`;
        render();
      }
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
          ? h('p', { style: 'font-size:13px;margin:0 0 8px;' }, 'Your bag is empty. Select items or try a Gift or Refill prompt.')
          : h(
            'div',
            {},
            h(
              'ul',
              { className: 'mob-sheet-list' },
              list.map((i) => h(
                'li',
                {},
                h('div', {}, h('strong', {}, i.title), h('span', {}, `SKU ${i.sku}, Qty ${i.quantity}`)),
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
                  state.banner = `Order confirmed (${count} items, $${total.toLocaleString('en-US')}).`;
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
    const cohortProfile = getCohortProfile(state.brand, state.cohort, BASE);
    const intents = INTENT_PROMPTS[state.brand] || [];
    const first = state.cmsData?.items?.[0] || {};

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
      if (state.view === 'sync') {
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

    // 1. Calm single-row top bar
    const headerBar = h(
      'div',
      { className: 'mob-header-bar' },
      h(
        'div',
        { className: 'mob-seg-group', role: 'group', 'aria-label': 'Choose brand' },
        h('button', { type: 'button', className: !isBank ? 'is-active' : '', onClick: () => loadBrand('frescopa', 'everyone') }, 'Fréscopa'),
        h('button', { type: 'button', className: isBank ? 'is-active' : '', onClick: () => loadBrand('securbank', 'everyone') }, 'SecurBank'),
      ),
      h(
        'div',
        { className: 'mob-seg-group', role: 'group', 'aria-label': 'Choose view' },
        h('button', { type: 'button', className: state.view === 'focus' ? 'is-active' : '', onClick: () => { state.view = 'focus'; render(); } }, 'Mobile app'),
        h('button', { type: 'button', className: state.view === 'sync' ? 'is-active' : '', onClick: () => { state.view = 'sync'; render(); } }, 'Web + mobile sync'),
      ),
    );

    // 2. Authentic 396px Mobile Viewport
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
          h('span', { className: 'mob-status-right' }, '5G'),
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
              src: cohortProfile.heroUrl,
              alt: cohortProfile.heroAlt,
            }),
            h(
              'div',
              { className: 'mob-hero-copy' },
              h('span', { className: 'mob-hero-eyebrow' }, cohortProfile.eyebrow),
              h('h2', {}, cohortProfile.headline),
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

    const llmCfg = loadLlmConfig();
    const liveConnected = isLlmConfigured(llmCfg);
    let llmProvider = llmCfg.provider === 'none' ? 'gemini' : llmCfg.provider;
    let llmKey = llmCfg.apiKey || '';
    let llmEndpoint = llmCfg.endpoint || '';

    const intentForm = h(
      'form',
      {
        className: 'mob-intent-form',
        onSubmit: (e) => {
          e.preventDefault();
          if (state.isComposing) return;
          const inputEl = e.currentTarget.querySelector('.mob-intent-input');
          const typed = (inputEl?.value ?? state.promptText ?? '').trim();
          if (typed) {
            runIntent(typed, null);
          } else if (intents[0]) {
            runIntent(intents[0].prompt, liveConnected ? null : intents[0].id);
          }
        },
      },
      h('input', {
        type: 'text',
        className: 'mob-intent-input',
        value: state.promptText,
        disabled: state.isComposing,
        'aria-label': 'Customer request',
        placeholder: liveConnected
          ? (isBank
            ? 'Ask anything live — e.g. "Compare 15-yr vs 30-yr for $650k and ask my credit tier"'
            : 'Ask anything live — e.g. "Light roasts under $25 and a form asking what grinder I own"')
          : (isBank
            ? 'Ask SecurBank — e.g. "compare 15-yr vs 30-yr and book a call"'
            : 'Ask Fréscopa — e.g. "giftable pour-over under $200 with a note"'),
        onInput: (e) => { state.promptText = e.target.value; },
      }),
      h('button', { type: 'submit', className: 'mob-btn-accent', disabled: state.isComposing }, state.isComposing ? 'Composing…' : (state.view === 'sync' ? 'Update both' : 'Update app')),
    );

    const intentChips = h(
      'div',
      { className: 'mob-chips' },
      intents.map((item) => h('button', {
        type: 'button',
        className: `mob-chip ${state.layout === item.id ? 'is-active' : ''}`,
        onClick: () => runIntent(item.prompt, liveConnected ? null : item.id),
      }, item.label)),
      state.layout !== 'default'
        ? h('button', { type: 'button', className: 'mob-link-reset', onClick: () => runIntent('', 'default') }, 'Reset screen')
        : null,
    );

    const cfControls = h(
      'div',
      { className: 'mob-cf-row' },
      h('span', { className: 'mob-cf-label' }, isBank ? `${first.name || '30-Year Fixed'} APR (%)` : `${first.title || 'Midnight Espresso'} ($)`),
      h('input', {
        type: 'number',
        step: isBank ? '0.125' : '1',
        className: 'mob-input',
        value: state.overrideValue,
        onInput: (e) => { state.overrideValue = e.target.value; },
      }),
      h('button', { type: 'button', className: 'mob-btn-accent', onClick: pushCmsOverride }, state.view === 'sync' ? 'Push to both' : 'Push to app'),
    );

    const jsonlText = state.messages.map((m) => JSON.stringify(m)).join('\n');

    // Focused Story Panel (built only in Mobile App mode so DOM nodes are never moved)
    const buildStoryPanel = () => h(
      'div',
      { className: 'mob-side' },
      h(
        'section',
        { className: 'mob-card' },
        h('h3', {}, 'Personalize hero and components by visitor cohort'),
        h('p', {}, 'Switch cohorts to watch the hero image, headline, and interactive widgets re-render live with no App Store release.'),
        h(
          'div',
          { className: 'mob-chips' },
          cohorts.map((c) => h('button', {
            type: 'button',
            className: `mob-chip ${state.cohort === c.id && state.layout === 'default' ? 'is-active' : ''}`,
            onClick: () => applyCohort(c.id),
          }, c.label)),
        ),
        h('hr', { className: 'mob-divider' }),
        h('h3', {}, 'Ask the app to compose a new screen'),
        h('p', {}, 'Type a request or pick a scenario. A2UI streams a tailored component tree using approved brand widgets.'),
        intentForm,
        intentChips,
        h('hr', { className: 'mob-divider' }),
        h('h3', {}, 'Update governed AEM content across every screen'),
        h('p', {}, isBank
          ? 'Change the Content Fragment APR once and watch every cohort and layout update together.'
          : 'Change the governed catalog price once and watch every cohort and layout update together.'),
        cfControls,
      ),
      h(
        'details',
        { className: 'mob-details', open: liveConnected || state.layout === 'live-llm' },
        h(
          'summary',
          { className: 'mob-summary' },
          h('span', {}, `Live AI agent (${liveConnected ? llmCfg.provider : 'BYOK / Worker'}), A2UI JSONL stream, and Optel`),
          h('span', { style: 'font-size:12px;color:#6e6e6e;' }, `${summary.totalEvents} events`),
        ),
        h(
          'div',
          { className: 'mob-details-body' },
          h(
            'div',
            { className: 'mob-chips' },
            ['gemini', 'openai', 'worker'].map((p) => h('button', {
              type: 'button',
              className: `mob-chip ${llmProvider === p ? 'is-active' : ''}`,
              onClick: () => {
                saveLlmConfig({ provider: p, apiKey: llmKey, endpoint: llmEndpoint });
                render();
              },
            }, p === 'gemini' ? 'Gemini (BYOK)' : (p === 'openai' ? 'OpenAI (BYOK)' : 'Cloudflare Worker'))),
          ),
          h(
            'div',
            { className: 'mob-cf-row' },
            llmProvider === 'worker'
              ? h('input', {
                type: 'url',
                className: 'mob-intent-input',
                style: 'height:36px;',
                placeholder: 'https://aem-a2ui-agent.<subdomain>.workers.dev',
                value: llmEndpoint,
                onInput: (e) => { llmEndpoint = e.target.value; },
              })
              : h('input', {
                type: 'password',
                className: 'mob-intent-input',
                style: 'height:36px;',
                placeholder: llmProvider === 'gemini' ? 'Paste Gemini API key (session only)' : 'Paste OpenAI API key (session only)',
                value: llmKey,
                onInput: (e) => { llmKey = e.target.value; },
              }),
            h('button', {
              type: 'button',
              className: 'mob-btn-accent',
              style: 'height:36px;',
              onClick: () => {
                saveLlmConfig({ provider: llmProvider, apiKey: llmKey, endpoint: llmEndpoint });
                state.banner = `Connected live ${llmProvider} AI agent (stored in sessionStorage only). Type any request above.`;
                render();
              },
            }, 'Connect'),
            liveConnected ? h('button', {
              type: 'button',
              className: 'mob-btn-sec',
              onClick: () => {
                saveLlmConfig({ provider: 'none' });
                state.banner = 'Disconnected live AI key — using local demo composer.';
                render();
              },
            }, 'Clear') : null,
          ),
          h(
            'div',
            { className: 'mob-kpi-grid' },
            h('div', { className: 'mob-kpi' }, h('span', { className: 'mob-kpi-label' }, 'Active widgets'), h('span', { className: 'mob-kpi-val' }, surface?.components?.size || 0)),
            h('div', { className: 'mob-kpi' }, h('span', { className: 'mob-kpi-label' }, 'Guardrail issues'), h('span', { className: 'mob-kpi-val' }, surface ? validateSurface(surface, catalogDef).stats.fallbacks : 0)),
            h('div', { className: 'mob-kpi' }, h('span', { className: 'mob-kpi-label' }, 'Optel events'), h('span', { className: 'mob-kpi-val' }, summary.totalEvents)),
          ),
          h('pre', { className: 'mob-pre' }, jsonlText),
          h(
            'div',
            { className: 'mob-chips' },
            h('button', {
              type: 'button',
              className: 'mob-btn-sec',
              onClick: () => {
                const s = store.get(state.surfaceId);
                if (!s) return;
                const rogue = buildRogueLlmMessage(state.surfaceId, state.brand, s.components.get('root')?.children || []);
                store.apply(rogue);
                state.messages.push(rogue);
                state.banner = 'AEM Guardrail blocked rogue widget & unsafe javascript: URL — governed data preserved.';
                telemetry.record(OPTEL_CHECKPOINTS.FALLBACK, { surfaceId: state.surfaceId, source: 'mobile:rogue-llm-test', target: 'blocked' });
                render();
              },
            }, 'Test rogue LLM guardrail'),
            h('a', { className: 'mob-btn-sec', href: isBank ? '/securbank' : '/frescopa' }, `Open ${isBank ? 'SecurBank' : 'Fréscopa'} web page`),
            h('a', { className: 'mob-btn-sec', href: `/tools/a2ui-studio/studio.html?demo=1&preset=${state.brand}` }, 'Open A2UI Studio'),
          ),
        ),
      ),
    );

    // Web Browser Frame (Sync mode)
    const webFrame = h(
      'div',
      { className: 'mob-web-frame', 'data-brand': state.brand },
      h(
        'div',
        { className: 'mob-browser-bar' },
        h('span', { className: 'mob-browser-dots', 'aria-hidden': 'true' }, h('span', {}), h('span', {}), h('span', {})),
        h('span', { className: 'mob-browser-url' }, `https://main--aem-a2ui-kit--aemxsc.aem.page/${state.brand}`),
        h('span', { className: 'mob-browser-tag' }, 'AEM Edge Delivery'),
      ),
      h(
        'div',
        { className: 'mob-web-header' },
        h('img', {
          src: new URL(isBank ? 'assets/securbank/securbank_logo.svg' : 'assets/frescopa/frescopa-logo-light.svg', BASE).href,
          alt: isBank ? 'SecurBank' : 'Fréscopa',
        }),
        h('a', { className: 'mob-btn-sec', href: isBank ? '/securbank' : '/frescopa' }, 'Open full page'),
      ),
      h('div', { className: 'mob-web-body' }, webMount),
    );

    const bannerEl = h(
      'div',
      { className: 'mob-sync-banner', hidden: !state.banner, role: 'status' },
      h('span', {}, state.banner),
    );

    const bodyNodes = state.view === 'sync'
      ? [
        headerBar,
        h(
          'section',
          { className: 'mob-sync-strip' },
          h(
            'div',
            { className: 'mob-chips' },
            cohorts.map((c) => h('button', {
              type: 'button',
              className: `mob-chip ${state.cohort === c.id && state.layout === 'default' ? 'is-active' : ''}`,
              onClick: () => applyCohort(c.id),
            }, c.label)),
          ),
          h('div', { className: 'mob-sync-row' }, intentForm, cfControls),
          intentChips,
        ),
        bannerEl,
        h('div', { className: 'mob-stage-lockstep' }, webFrame, device),
      ]
      : [
        headerBar,
        bannerEl,
        h('div', { className: 'mob-stage-focus' }, device, buildStoryPanel()),
      ];

    block.className = 'mobile-companion block';
    block.replaceChildren(h('div', { className: 'mobile-companion-wrap' }, ...bodyNodes));
  }

  await loadBrand(initialBrand, 'everyone');
}
