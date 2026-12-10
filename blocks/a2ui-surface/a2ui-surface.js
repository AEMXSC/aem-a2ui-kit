/**
 * AEM Edge Delivery Services (EDS) Block: `a2ui-surface`
 *
 * Renders seamlessly inside a real customer brand page with ZERO developer clutter.
 * Optional presenter controls (A2UI stream, Spectrum 2 renderer switch, AEM Optel
 * telemetry, and EW Studio deep link) live in a discreet floating Adobe Spectrum 2
 * dock at bottom-right when enabled.
 */
import { createSurfaceStore, parseJsonl } from '../../scripts/a2ui/protocol.js';
import { renderSurface, h } from '../../scripts/a2ui/render-engine.js';
import { hydrateFromCms } from '../../scripts/a2ui/cms-hydrator.js';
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
import { createOptelTelemetry, OPTEL_CHECKPOINTS, toAepXdmPreview } from '../../scripts/a2ui/telemetry.js';
import { addToCommerceCart, fetchCommerceProducts } from '../../scripts/a2ui/commerce-bridge.js';
import { createEdsWidgets } from '../../catalogs/eds-blocks/renderer.js';
import { createSpectrumWidgets } from '../../catalogs/spectrum/renderer.js';

const BASE = new URL('../../', import.meta.url);

function readBlockConfig(block) {
  const config = {};
  for (const row of block.querySelectorAll(':scope > div')) {
    const cells = [...row.children];
    if (cells.length >= 2) {
      const key = cells[0].textContent.trim().toLowerCase().replace(/\s+/g, '-');
      const val = cells[1].textContent.trim();
      if (key) config[key] = val;
    }
  }
  const urlParams = new URLSearchParams(window.location.search);
  return {
    preset: (config.preset || block.dataset.preset || 'frescopa').toLowerCase(),
    catalog: (config.catalog || block.dataset.catalog || 'eds-blocks').toLowerCase(),
    cohort: (urlParams.get('cohort') || config.cohort || block.dataset.cohort || window.hlx?.cohort || 'everyone').toLowerCase(),
    cmsSource: config['cms-source'] || block.dataset.cmsSource || '',
    cmsType: config['cms-type'] || block.dataset.cmsType || '',
    blockName: config.block || block.dataset.block || '',
    commerceEndpoint: config['commerce-endpoint'] || block.dataset.commerceEndpoint || '',
    commerceSkus: (config.skus || block.dataset.skus || '').split(',').map((s) => s.trim()).filter(Boolean),
    streamUrl: config.stream || block.dataset.stream || '',
    inspector: (config.inspector || block.dataset.inspector || 'true') !== 'false',
  };
}

async function loadCatalog(kind) {
  const path = kind === 'spectrum' ? 'catalogs/spectrum/catalog.json' : 'catalogs/eds-blocks/catalog.json';
  const resp = await fetch(new URL(path, BASE));
  if (!resp.ok) throw new Error(`Failed to load catalog ${path}`);
  return resp.json();
}

export default async function decorate(block) {
  const cfg = readBlockConfig(block);
  const defaultCms = cfg.preset === 'securbank'
    ? { url: new URL('content/securbank/rates.json', BASE).href, type: 'content-fragment' }
    : { url: new URL('content/frescopa/products.json', BASE).href, type: 'da-sheet' };

  const cmsUrl = cfg.cmsSource ? new URL(cfg.cmsSource, window.location.href).href : defaultCms.url;
  const cmsType = cfg.cmsType || defaultCms.type;

  let activeCatalogKind = cfg.catalog === 'spectrum' ? 'spectrum' : 'eds-blocks';
  const [edsCatalog, spectrumCatalog] = await Promise.all([
    loadCatalog('eds-blocks'),
    loadCatalog('spectrum'),
  ]);
  const widgetsByKind = {
    'eds-blocks': createEdsWidgets(),
    spectrum: createSpectrumWidgets(),
  };

  const telemetry = createOptelTelemetry({
    brand: cfg.preset,
    catalogId: activeCatalogKind === 'spectrum' ? spectrumCatalog.catalogId : edsCatalog.catalogId,
  });

  const store = createSurfaceStore();
  const receiptBar = h('div', { className: 'a2ui-receipt', hidden: true, role: 'status', 'aria-live': 'polite' });
  const intentBar = h('div', { className: 'a2ui-intent-bar', 'data-brand': cfg.preset });
  const surfaceMount = h('div', { className: 'a2ui-block-mount' });
  const glassBox = h('aside', { className: 'a2ui-glassbox', hidden: true, 'aria-label': 'Live A2UI v1.0 JSONL stream' });
  const stageWrap = h('div', { className: 'a2ui-stage' }, surfaceMount, glassBox);

  block.classList.add('a2ui-surface-block');
  block.replaceChildren(intentBar, receiptBar, stageWrap);

  // Separate Adobe Spectrum 2 Top Presenter Ribbon (keeps all demo/dev controls OFF the brand canvas)
  let presenterBar = null;
  let presenterBarVisible = true;
  if (cfg.inspector && !document.querySelector('.a2ui-presenter-bar')) {
    presenterBar = h('div', { className: 'a2ui-presenter-bar', role: 'region', 'aria-label': 'AEM A2UI Demo Controls' });
    document.body.prepend(presenterBar);
  }

  // Discreet floating Adobe Spectrum 2 Presenter Dock (zero chrome on the customer UI itself)
  let drawerOpen = false;
  let dockBtn = null;
  let drawerPanel = null;

  if (cfg.inspector) {
    dockBtn = h('button', {
      type: 'button',
      className: 'a2ui-dock-btn',
      'aria-expanded': 'false',
      onClick: () => {
        drawerOpen = !drawerOpen;
        dockBtn.setAttribute('aria-expanded', String(drawerOpen));
        drawerPanel.hidden = !drawerOpen;
        if (drawerOpen) paintInspector(store.get(activeSurfaceId));
      },
    }, 'A2UI · Optel');

    drawerPanel = h('aside', {
      className: 'a2ui-s2-drawer',
      'aria-label': 'A2UI & AEM Optel Presenter Inspector',
      hidden: true,
    });

    const dock = h('div', { className: 'a2ui-dock' }, drawerPanel, dockBtn);
    document.body.append(dock);
  }

  let activeSurfaceId = cfg.preset === 'securbank' ? 'securbank-quote' : 'frescopa-finder';
  let activeCohort = cfg.cohort;
  let activeLayout = 'default';
  let activePrompt = '';
  let lastMessages = [];
  let hydratedData = null;
  let glassBoxOpen = new URLSearchParams(window.location.search).get('glass') === '1';
  let isComposing = false;
  let lastGenMeta = { providerLabel: 'Local demo', latencyMs: 0, source: 'local' };
  let liveLlmMessages = null;
  let receiptState = null; // { tone: 'info' | 'warn', text: string, showInspect: boolean }

  function personalizePageHero(cohortId) {
    const profile = getCohortProfile(cfg.preset, cohortId, BASE);
    const heroImg = document.querySelector('.hero-media img, .fr-hero-media img, .sb-hero-media img, .sb-hero img');
    if (heroImg && profile.heroUrl) {
      heroImg.src = profile.heroUrl;
      heroImg.alt = profile.heroAlt || heroImg.alt;
    }
    const heroH1 = document.querySelector('.hero-copy h1, .fr-hero h1, .sb-hero h1');
    if (heroH1 && profile.headline) heroH1.textContent = profile.headline;
    const heroSub = document.querySelector('.hero-copy h1 + p, .fr-hero h1 + p, .sb-hero h1 + p');
    if (heroSub && profile.subtitle) heroSub.textContent = profile.subtitle;
    const heroEyebrow = document.querySelector('.hero-copy > p:first-child, .fr-hero .fr-eyebrow');
    if (heroEyebrow && heroEyebrow !== heroSub && profile.eyebrow) {
      heroEyebrow.textContent = profile.eyebrow;
    }
    return profile;
  }

  function rebuildSurface(cohortId = activeCohort, layoutId = activeLayout, promptText = activePrompt) {
    activeCohort = cohortId;
    activeLayout = layoutId;
    activePrompt = promptText;
    if (!hydratedData) return;
    const catalogId = activeCatalogKind === 'spectrum' ? spectrumCatalog.catalogId : edsCatalog.catalogId;
    const prefs = getCohortPrefs(cfg.preset, activeCohort);
    const baseMsgs = cfg.preset === 'securbank'
      ? buildSecurBankMessages(hydratedData, prefs, catalogId)
      : buildFrescopaMessages(hydratedData, prefs, catalogId);
    store.clear();
    store.applyMany(baseMsgs);
    const msgs = [...baseMsgs];

    if (activeLayout === 'live-llm' && Array.isArray(liveLlmMessages) && liveLlmMessages.length) {
      store.applyMany(liveLlmMessages);
      msgs.push(...liveLlmMessages);
    } else if (activeLayout !== 'default') {
      const surface = store.get(activeSurfaceId);
      const composed = composeIntentLayout({
        brand: cfg.preset,
        mode: activeLayout,
        prompt: activePrompt,
        cmsData: hydratedData,
        monthlyFormatted: surface?.model?.get('/recommended/monthlyFormatted') || '$2,673/mo',
        baseUrl: BASE,
      });
      if (composed?.messages?.length) {
        store.applyMany(composed.messages);
        msgs.push(...composed.messages);
      }
    } else if (activeCohort && activeCohort !== 'everyone') {
      const cohortMsgs = buildCohortStructuralMessages({
        brand: cfg.preset,
        cohortId: activeCohort,
        cmsData: hydratedData,
        baseSurface: store.get(activeSurfaceId),
        baseUrl: BASE,
      });
      if (cohortMsgs.length) {
        store.applyMany(cohortMsgs);
        msgs.push(...cohortMsgs);
      }
    }
    lastMessages = msgs;
  }

  async function applyIntent(promptText, explicitMode = null) {
    const surface = store.get(activeSurfaceId);
    const catalog = activeCatalogKind === 'spectrum' ? spectrumCatalog : edsCatalog;
    activePrompt = promptText;

    if (explicitMode === 'default') {
      activeLayout = 'default';
      liveLlmMessages = null;
      lastGenMeta = { providerLabel: 'Default view', latencyMs: 0, source: 'local' };
      rebuildSurface(activeCohort, 'default', '');
      paint(true);
      return;
    }

    isComposing = true;
    renderIntentBar();
    const activeCfg = loadLlmConfig();
    if (!explicitMode && isLlmConfigured(activeCfg)) {
      showToast(`Composing live A2UI surface with ${activeCfg.provider}…`);
    }
    try {
      const result = await generateLiveA2uiSurface({
        brand: cfg.preset,
        prompt: promptText,
        explicitMode,
        surfaceId: activeSurfaceId,
        catalog,
        cmsData: hydratedData,
        monthlyFormatted: surface?.model?.get('/recommended/monthlyFormatted') || '$2,673/mo',
        baseUrl: BASE.href,
      });
      isComposing = false;
      activeLayout = result.mode || 'default';
      liveLlmMessages = result.mode === 'live-llm' ? result.messages : null;
      lastGenMeta = {
        providerLabel: result.providerLabel || 'Local demo',
        latencyMs: result.latencyMs || 0,
        source: result.source || 'local',
      };
      rebuildSurface(activeCohort, activeLayout, activePrompt);
      telemetry.record(OPTEL_CHECKPOINTS.SURFACE_RENDER, {
        surfaceId: activeSurfaceId,
        source: `${result.source}:web:${activeLayout}`,
        target: activeCatalogKind,
        latencyMs: result.latencyMs || 0,
      });
      paint(true);
      if (result.summary) showToast(result.summary);
    } catch (err) {
      isComposing = false;
      renderIntentBar();
      showToast(`Live AI error: ${err.message}`);
    }
  }

  function simulateRogueLlm() {
    const surface = store.get(activeSurfaceId);
    if (!surface) return;
    const existingChildren = surface.components.get('root')?.children || [];
    const rogue = buildRogueLlmMessage(activeSurfaceId, cfg.preset, existingChildren);
    store.apply(rogue);
    lastMessages = [...lastMessages, rogue];
    if (liveLlmMessages) liveLlmMessages = [...liveLlmMessages, rogue];
    glassBoxOpen = true;
    telemetry.record(OPTEL_CHECKPOINTS.FALLBACK, {
      surfaceId: activeSurfaceId,
      source: 'guardrail:rogue-llm-test',
      target: 'blocked:unapproved-widget',
    });
    paint(true);
    showToast(
      cfg.preset === 'securbank'
        ? 'Guardrail blocked rogue 4.25% promo widget & unsafe URL — governed Content Fragment APRs preserved.'
        : 'Guardrail blocked rogue flash-sale widget & unsafe URL — governed catalog prices preserved.',
      { tone: 'warn', showInspect: true },
    );
  }

  function renderGlassBox(surface) {
    stageWrap.classList.toggle('has-glassbox', glassBoxOpen);
    glassBox.hidden = !glassBoxOpen;
    if (!glassBoxOpen || !surface) return;

    const catalog = activeCatalogKind === 'spectrum' ? spectrumCatalog : edsCatalog;
    const check = validateSurface(surface, catalog);
    const compTypes = [...new Set([...surface.components.values()].map((c) => c.type))];
    const llmCfg = loadLlmConfig();
    const liveConnected = isLlmConfigured(llmCfg);
    const displayedMsgs = activeLayout === 'live-llm' && liveLlmMessages?.length
      ? liveLlmMessages
      : lastMessages;
    const newestFirst = [...displayedMsgs].reverse();
    const latestMsg = newestFirst[0] || {};
    const latestKind = ['updateComponents', 'updateDataModel', 'createSurface', 'deleteSurface'].find((k) => latestMsg[k]) || 'message';
    const jsonl = newestFirst.map((m) => JSON.stringify(m, null, 2)).join('\n');

    glassBox.replaceChildren(...[
      h(
        'div',
        { className: 'a2ui-gb-head' },
        h('strong', {}, 'Live A2UI v1.0 stream'),
        h('span', { className: `a2ui-gb-badge ${liveConnected ? 'is-live' : ''}` }, liveConnected ? `Live ${llmCfg.provider}` : lastGenMeta.providerLabel),
      ),
      h(
        'div',
        { className: 'a2ui-gb-stats' },
        h('span', {}, `${displayedMsgs.length} msgs (newest first)`),
        h('span', {}, `Latest: ${latestKind}`),
        h('span', {}, `${check.stats.total} approved blocks`),
        h('span', {}, `${check.stats.repaired} repaired`),
        h('span', {}, `${check.stats.fallbacks} blocked`),
        lastGenMeta.latencyMs ? h('span', {}, `${lastGenMeta.latencyMs}ms`) : null,
      ),
      h(
        'div',
        { className: 'a2ui-gb-types' },
        compTypes.map((t) => h('code', {}, t)),
      ),
      h('pre', { className: 'a2ui-gb-pre' }, jsonl),
      h(
        'div',
        { className: 'a2ui-s2-drawer-actions' },
        h('button', { type: 'button', className: 'a2ui-s2-btn-sec', onClick: simulateRogueLlm }, 'Test rogue LLM guardrail'),
        !liveConnected && dockBtn
          ? h(
            'button',
            {
              type: 'button',
              className: 'a2ui-s2-btn-accent',
              onClick: () => {
                drawerOpen = true;
                dockBtn.setAttribute('aria-expanded', 'true');
                drawerPanel.hidden = false;
                paintInspector(surface);
              },
            },
            'Connect Gemini / OpenAI',
          )
          : null,
      ),
    ].filter(Boolean));
  }

  function renderReceipt() {
    if (!receiptState?.text) {
      receiptBar.hidden = true;
      return;
    }
    receiptBar.hidden = false;
    receiptBar.className = `a2ui-receipt ${receiptState.tone === 'warn' ? 'is-warn' : ''}`.trim();
    receiptBar.replaceChildren(...[
      h('span', { className: 'a2ui-receipt-text' }, receiptState.text),
      receiptState.showInspect !== false
        ? h('button', {
          type: 'button',
          className: 'a2ui-receipt-btn',
          onClick: () => {
            glassBoxOpen = !glassBoxOpen;
            renderPresenterBar();
            renderReceipt();
            renderGlassBox(store.get(activeSurfaceId));
          },
        }, glassBoxOpen ? 'Hide JSONL' : 'Inspect JSONL')
        : null,
    ].filter(Boolean));
  }

  function renderPresenterBar() {
    if (!presenterBar) return;
    presenterBar.hidden = !presenterBarVisible;
    if (!presenterBarVisible) return;

    const cohorts = COHORTS[cfg.preset] || [];
    const llmCfg = loadLlmConfig();
    const liveConnected = isLlmConfigured(llmCfg);

    presenterBar.replaceChildren(
      h(
        'div',
        { className: 'a2ui-pb-inner' },
        h(
          'div',
          { className: 'a2ui-pb-left' },
          h('span', { className: 'a2ui-pb-title' }, 'AEM A2UI Demo'),
          h(
            'label',
            { className: 'a2ui-pb-field' },
            h('span', {}, 'Cohort'),
            h(
              'select',
              {
                className: 'a2ui-pb-select',
                'aria-label': 'Visitor cohort',
                onChange: (e) => applyCohort(e.target.value),
              },
              cohorts.map((c) => h('option', { value: c.id, selected: c.id === activeCohort }, c.label)),
            ),
          ),
        ),
        h(
          'div',
          { className: 'a2ui-pb-actions' },
          h('button', {
            type: 'button',
            className: `a2ui-pb-btn ${glassBoxOpen ? 'is-active' : ''}`,
            onClick: () => {
              glassBoxOpen = !glassBoxOpen;
              renderPresenterBar();
              renderReceipt();
              renderGlassBox(store.get(activeSurfaceId));
            },
          }, glassBoxOpen ? 'Glass Box: On' : 'Glass Box: Off'),
          h('button', {
            type: 'button',
            className: 'a2ui-pb-btn',
            onClick: simulateRogueLlm,
          }, 'Test rogue LLM'),
          h('button', {
            type: 'button',
            className: `a2ui-pb-btn ${liveConnected ? 'is-live' : ''}`,
            onClick: () => {
              if (!dockBtn || !drawerPanel) return;
              drawerOpen = true;
              dockBtn.setAttribute('aria-expanded', 'true');
              drawerPanel.hidden = false;
              paintInspector(store.get(activeSurfaceId));
            },
          }, liveConnected ? `Live AI: ${llmCfg.provider}` : 'Connect Live AI'),
          h('button', {
            type: 'button',
            className: 'a2ui-pb-close',
            title: 'Hide demo bar (restore from A2UI · Optel dock)',
            'aria-label': 'Hide demo bar',
            onClick: () => {
              presenterBarVisible = false;
              renderPresenterBar();
            },
          }, '×'),
        ),
      ),
    );
  }

  function renderIntentBar() {
    const isBank = cfg.preset === 'securbank';
    const prompts = INTENT_PROMPTS[cfg.preset] || [];
    const llmCfg = loadLlmConfig();
    const liveConnected = isLlmConfigured(llmCfg);

    intentBar.dataset.brand = activeCatalogKind === 'spectrum' ? 'spectrum' : cfg.preset;
    intentBar.replaceChildren(
      h(
        'form',
        {
          className: 'a2ui-intent-form',
          onSubmit: (e) => {
            e.preventDefault();
            if (isComposing) return;
            const inputEl = e.currentTarget.querySelector('.a2ui-intent-input');
            const typed = (inputEl?.value ?? activePrompt ?? '').trim();
            if (typed) {
              applyIntent(typed, null);
            } else if (prompts[0]) {
              applyIntent(prompts[0].prompt, liveConnected ? null : prompts[0].id);
            }
          },
        },
        h('input', {
          type: 'text',
          className: 'a2ui-intent-input',
          value: activePrompt,
          disabled: isComposing,
          'aria-label': isBank ? 'Ask SecurBank a mortgage question' : 'Tell Fréscopa what you are looking for',
          placeholder: liveConnected
            ? (isBank
              ? 'Ask anything live — e.g. "Compare 15-yr vs 30-yr for a $650k home and ask my credit tier"'
              : 'Ask anything live — e.g. "Light roasts under $25 and a form asking what grinder I own"')
            : (isBank
              ? 'Ask a mortgage question — e.g. "compare 15-yr vs 30-yr and book a call"'
              : 'Looking for something specific? Try "giftable pour-over under $200 with a note"'),
          onInput: (e) => { activePrompt = e.target.value; },
        }),
        h('button', { type: 'submit', className: 'a2ui-intent-submit', disabled: isComposing }, isComposing ? 'Composing…' : (isBank ? 'Update view' : 'Tailor view')),
      ),
      h(
        'div',
        { className: 'a2ui-intent-chips' },
        prompts.map((p) => h('button', {
          type: 'button',
          className: `a2ui-intent-chip ${activeLayout === p.id ? 'is-active' : ''}`,
          onClick: () => applyIntent(p.prompt, liveConnected ? null : p.id),
        }, p.label)),
        activeLayout !== 'default'
          ? h('button', {
            type: 'button',
            className: 'a2ui-intent-reset',
            onClick: () => applyIntent('', 'default'),
          }, isBank ? 'Back to calculator' : 'Back to bundle finder')
          : null,
      ),
    );
  }

  function applyCohort(cohortId) {
    activeLayout = 'default';
    liveLlmMessages = null;
    activePrompt = '';
    const profile = personalizePageHero(cohortId);
    lastGenMeta = { providerLabel: `Cohort: ${cohortId}`, latencyMs: 0, source: 'cohort' };
    rebuildSurface(cohortId, 'default', '');
    telemetry.record(OPTEL_CHECKPOINTS.SURFACE_RENDER, {
      surfaceId: activeSurfaceId,
      source: `cohort:${activeCohort}`,
      target: activeCatalogKind,
    });
    paint(true);
    showToast(profile.changeSummary);
  }

  function paintInspector(surface) {
    if (!cfg.inspector || !dockBtn || !drawerPanel || !surface) return;
    const summary = telemetry.summarize();
    const recent = telemetry.events().slice(-6).reverse();
    dockBtn.textContent = `A2UI · Optel (${summary.totalEvents})`;

    if (!drawerOpen) return;
    const lastEvent = recent[0];
    const studioHref = new URL(`tools/a2ui-studio/studio.html?demo=1&preset=${cfg.preset}`, BASE).href;

    const firstItem = hydratedData?.items?.[0] || {};
    const isBank = cfg.preset === 'securbank';
    let cfInputVal = String(isBank ? (firstItem.apr ?? 6.125) : (firstItem.price ?? 17));
    const applyCfDelta = () => {
      const num = Number(cfInputVal);
      if (!Number.isFinite(num) || num <= 0 || !hydratedData?.items?.[0]) return;
      if (isBank) hydratedData.items[0].apr = num;
      else hydratedData.items[0].price = num;
      rebuildSurface(activeCohort, activeLayout, activePrompt);
      telemetry.record(OPTEL_CHECKPOINTS.CMS_HYDRATE, {
        surfaceId: activeSurfaceId,
        source: 'web:cf-live-push',
        target: String(num),
      });
      paint();
      showToast(isBank ? `Governed APR updated to ${num}% across this surface.` : `Governed catalog price updated to $${num}.`);
    };

    const llmCfg = loadLlmConfig();
    let llmProvider = llmCfg.provider === 'none' ? 'gemini' : llmCfg.provider;
    let llmKey = llmCfg.apiKey || '';
    let llmEndpoint = llmCfg.endpoint || '';

    const saveLiveAi = () => {
      const credInput = drawerPanel.querySelector('[data-a2ui-llm-input]');
      const val = (credInput?.value ?? (llmProvider === 'worker' ? llmEndpoint : llmKey) ?? '').trim();
      if (!val) {
        showToast(llmProvider === 'worker' ? 'Paste your Cloudflare Worker URL first.' : `Paste your ${llmProvider} API key first.`);
        return;
      }
      if (llmProvider === 'worker') llmEndpoint = val;
      else llmKey = val;
      saveLlmConfig({ provider: llmProvider, apiKey: llmKey, endpoint: llmEndpoint });
      renderPresenterBar();
      renderIntentBar();
      renderGlassBox(surface);
      paintInspector(surface);
      showToast(llmProvider === 'worker' ? 'Connected live A2UI Cloudflare Worker (session only).' : `Connected live ${llmProvider} AI agent (session only).`);
    };

    const clearLiveAi = () => {
      saveLlmConfig({ provider: 'none' });
      renderPresenterBar();
      renderIntentBar();
      renderGlassBox(surface);
      paintInspector(surface);
      showToast('Disconnected live AI key — using local demo composer.');
    };

    drawerPanel.replaceChildren(...[
      h(
        'header',
        { className: 'a2ui-s2-drawer-head' },
        h(
          'div',
          {},
          h('strong', {}, 'A2UI Presenter Inspector'),
          h('span', { className: 'a2ui-s2-sub' }, `${surface.surfaceId} (${activeCatalogKind})`),
        ),
        h('button', {
          type: 'button',
          className: 'a2ui-s2-close',
          'aria-label': 'Close inspector',
          onClick: () => {
            drawerOpen = false;
            dockBtn.setAttribute('aria-expanded', 'false');
            drawerPanel.hidden = true;
          },
        }, '×'),
      ),
      h(
        'div',
        { className: 'a2ui-s2-drawer-actions' },
        h('button', {
          type: 'button',
          className: 'a2ui-s2-btn-accent',
          onClick: () => {
            activeCatalogKind = activeCatalogKind === 'eds-blocks' ? 'spectrum' : 'eds-blocks';
            paint();
          },
        }, activeCatalogKind === 'eds-blocks' ? 'Render as Spectrum 2' : 'Render as Brand EDS'),
        h('button', { type: 'button', className: 'a2ui-s2-btn-sec', onClick: simulateRogueLlm }, 'Test rogue LLM'),
        presenterBar && !presenterBarVisible
          ? h('button', {
            type: 'button',
            className: 'a2ui-s2-btn-sec',
            onClick: () => {
              presenterBarVisible = true;
              renderPresenterBar();
              paintInspector(surface);
            },
          }, 'Show demo bar')
          : null,
        h('a', { className: 'a2ui-s2-btn-sec', href: studioHref }, 'Open A2UI Studio'),
      ),
      h('h4', { className: 'a2ui-s2-sec-title' }, `Live AI agent (${isLlmConfigured(llmCfg) ? `connected: ${llmCfg.provider}` : 'session BYOK / Worker'})`),
      h(
        'div',
        { className: 'a2ui-s2-drawer-actions' },
        ['gemini', 'openai', 'worker'].map((p) => h('button', {
          type: 'button',
          className: llmProvider === p ? 'a2ui-s2-btn-accent' : 'a2ui-s2-btn-sec',
          onClick: () => {
            saveLlmConfig({ provider: p, apiKey: llmKey, endpoint: llmEndpoint });
            paintInspector(surface);
          },
        }, p === 'gemini' ? 'Gemini' : (p === 'openai' ? 'OpenAI' : 'Worker URL'))),
      ),
      h(
        'div',
        { className: 'a2ui-s2-drawer-actions', style: 'align-items:center;' },
        llmProvider === 'worker'
          ? h('input', {
            type: 'url',
            'data-a2ui-llm-input': '1',
            placeholder: 'https://aem-a2ui-agent.<subd>.workers.dev',
            value: llmEndpoint,
            style: 'flex:1;height:30px;padding:0 8px;border:1px solid #d5d5d5;border-radius:6px;font:500 12px inherit;',
            onInput: (e) => { llmEndpoint = e.target.value; },
          })
          : h('input', {
            type: 'password',
            'data-a2ui-llm-input': '1',
            placeholder: llmProvider === 'gemini' ? 'Paste Gemini API key (AIza...)' : 'Paste OpenAI API key (sk-...)',
            value: llmKey,
            style: 'flex:1;height:30px;padding:0 8px;border:1px solid #d5d5d5;border-radius:6px;font:500 12px inherit;',
            onInput: (e) => { llmKey = e.target.value; },
          }),
        h('button', { type: 'button', className: 'a2ui-s2-btn-accent', onClick: saveLiveAi }, 'Connect'),
        isLlmConfigured(llmCfg) ? h('button', { type: 'button', className: 'a2ui-s2-btn-sec', onClick: clearLiveAi }, 'Clear') : null,
      ),
      h('h4', { className: 'a2ui-s2-sec-title' }, 'Governed Content Fragment push'),
      h(
        'div',
        { className: 'a2ui-s2-drawer-actions', style: 'align-items:center;' },
        h('span', { className: 'a2ui-s2-sub' }, isBank ? '30-Yr APR (%)' : `${firstItem.title || 'Espresso'} ($)`),
        h('input', {
          type: 'number',
          step: isBank ? '0.125' : '1',
          value: cfInputVal,
          style: 'width:82px;height:30px;padding:0 8px;border:1px solid #d5d5d5;border-radius:6px;font:600 12.5px inherit;',
          onInput: (e) => { cfInputVal = e.target.value; },
        }),
        h('button', { type: 'button', className: 'a2ui-s2-btn-accent', onClick: applyCfDelta }, 'Update CF'),
      ),
      h('h4', { className: 'a2ui-s2-sec-title' }, 'Visitor Cohort (Optel Holdout Ready)'),
      h(
        'div',
        { className: 'a2ui-s2-drawer-actions' },
        (COHORTS[cfg.preset] || []).map((c) => h('button', {
          type: 'button',
          className: c.id === activeCohort ? 'a2ui-s2-btn-accent' : 'a2ui-s2-btn-sec',
          onClick: () => applyCohort(c.id),
        }, c.label)),
      ),
      h(
        'div',
        { className: 'a2ui-s2-kpis' },
        h('div', {}, h('span', {}, 'Surfaces'), h('strong', {}, summary.surfacesRendered)),
        h('div', {}, h('span', {}, 'Actions'), h('strong', {}, summary.userActions)),
        h('div', {}, h('span', {}, 'Conversions'), h('strong', {}, summary.conversions)),
        h('div', {}, h('span', {}, 'Fallbacks'), h('strong', {}, summary.fallbacks)),
      ),
      h('h4', { className: 'a2ui-s2-sec-title' }, 'AEM Optel Checkpoints (sampleRUM)'),
      h(
        'ul',
        { className: 'a2ui-s2-log' },
        recent.map((e) => h(
          'li',
          {},
          h('code', {}, e.checkpoint),
          ` ${e.source} → ${e.target}`,
        )),
      ),
      h('h4', { className: 'a2ui-s2-sec-title' }, 'Governed CMS / Commerce Binding'),
      h('pre', { className: 'a2ui-s2-pre' }, JSON.stringify({
        source: surface.model.get('/sourceLabel'),
        prefs: surface.model.get('/prefs'),
        output: surface.model.get('/bundle') || surface.model.get('/recommended'),
      }, null, 2)),
      lastEvent ? h(
        'details',
        { className: 'a2ui-s2-details' },
        h('summary', {}, 'AA / CJA XDM Event Preview'),
        h('pre', { className: 'a2ui-s2-pre' }, JSON.stringify(toAepXdmPreview(lastEvent), null, 2)),
      ) : null,
    ].filter(Boolean));
  }

  function showToast(text, opts = {}) {
    receiptState = {
      text,
      tone: opts.tone || 'info',
      showInspect: opts.showInspect !== false,
    };
    renderReceipt();
  }

  async function onAction(envelope, surface) {
    const name = envelope.userAction.name;
    if (name === 'update_refi_rate') {
      const refi = surface.model.get('/refi') || {};
      const nextRate = Number(envelope.userAction?.context?.value ?? refi.currentRate ?? 7.25);
      const calc = computeRefiMetrics(nextRate, refi.balance || 440000, refi.newApr || 6.125, refi.closingCost || 3495);
      const deltaMsg = {
        version: '1.0',
        updateDataModel: {
          surfaceId: activeSurfaceId,
          path: '/refi',
          op: 'replace',
          value: { ...refi, currentRate: calc.currentRate, metrics: calc.metrics },
        },
      };
      lastMessages.push(deltaMsg);
      store.apply(deltaMsg);
      paint();
      return;
    }
    if (name === 'switch_layout' && envelope.userAction?.context?.layout) {
      applyIntent(activePrompt, envelope.userAction.context.layout);
      return;
    }
    if (name === 'request_callback') {
      const leadName = surface.model.get('/lead/name') || 'there';
      const win = surface.model.get('/lead/window') || 'tomorrow-am';
      const apr = `${Number(hydratedData?.items?.[0]?.apr || 6.125).toFixed(3)}% APR`;
      telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
        surfaceId: activeSurfaceId,
        source: 'web:advisor-callback',
        target: apr,
      });
      showToast(`Callback scheduled for ${leadName} (${win}) at ${apr}.`);
      paintInspector(surface);
      return;
    }
    if (name === 'add_gift_set') {
      const skus = envelope.userAction?.context?.skus || [];
      const picks = (hydratedData?.items || []).filter((p) => skus.includes(p.sku));
      const cartItems = picks.map((p) => ({ sku: p.sku, title: p.title, price: Number(p.price) || 0, quantity: 1 }));
      if (cartItems.length) {
        const res = await addToCommerceCart(cartItems);
        const note = surface.model.get('/gift/note');
        telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
          surfaceId: activeSurfaceId,
          source: 'web:gift-set',
          target: String(res.count),
        });
        showToast(`Added ${res.count}-item gift set to your Fréscopa bag${note ? ` with note "${note}"` : ''}.`);
        paintInspector(surface);
      }
      return;
    }
    if (name === 'quick_reorder') {
      const sku = envelope.userAction?.context?.sku;
      const item = (hydratedData?.items || []).find((p) => p.sku === sku) || hydratedData?.items?.[0];
      if (item) {
        await addToCommerceCart([{ sku: item.sku, title: item.title, price: Number(item.price) || 0, quantity: 1 }]);
        telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
          surfaceId: activeSurfaceId,
          source: 'web:quick-reorder',
          target: item.sku,
        });
        showToast(`Added ${item.title} ($${item.price}) to your Fréscopa bag.`);
        paintInspector(surface);
      }
      return;
    }

    const delta = handlePresetAction(cfg.preset, envelope, surface);
    if (delta) {
      const deltas = Array.isArray(delta) ? delta : [delta];
      const hasStructuralUpdate = deltas.some((d) => Boolean(d.updateComponents));
      lastMessages.push(...deltas);
      store.applyMany(deltas);
      paint(hasStructuralUpdate);
      if (name === 'recompute_frescopa' && envelope.userAction?.context?.trigger === 'cups') {
        const summary = store.get(activeSurfaceId)?.model?.get('/supplySummary');
        if (summary) showToast(summary);
      }
      return;
    }
    if (name === 'checkout_bundle') {
      const selected = (surface.model.get('/recommendations') || []).filter((r) => r.selected);
      const bagMultiplier = surface.model.get('/prefs/bagMultiplier') || 1;
      const officeLabel = surface.model.get('/prefs/officeLabel') || '';
      const cartItems = selected.map((item) => ({
        sku: item.sku,
        title: item.title,
        price: item.price,
        quantity: item.category === 'beans' ? bagMultiplier : 1,
      }));
      const res = await addToCommerceCart(cartItems);
      const total = surface.model.get('/bundle/total');
      const labelSuffix = officeLabel ? ` for "${officeLabel}"` : '';
      showToast(`Added ${res.count} item(s) ($${total.toLocaleString('en-US')}) to your Fréscopa bag${labelSuffix}${res.mode === 'adobe-commerce-dropin' ? ' via Adobe Commerce Cart' : ''}.`);
    } else if (name === 'lock_rate') {
      showToast(`Mortgage illustration saved (${surface.model.get('/recommended/monthlyFormatted')}).`);
    } else if (name && !['set_brew', 'set_cups', 'toggle_item', 'set_goal', 'set_home_price', 'set_down_percent'].includes(name)) {
      // Bi-directional A2UI Step-2 Loop for any LLM-generated interactive button
      const snap = surface.model.snapshot();
      const { cms: _cms, ...userState } = snap || {};
      const llmCfg = loadLlmConfig();
      if (isLlmConfigured(llmCfg) && activeLayout === 'live-llm') {
        isComposing = true;
        renderIntentBar();
        showToast(`Sending userAction "${name}" to ${llmCfg.provider} for Step 2…`);
        try {
          const catalog = activeCatalogKind === 'spectrum' ? spectrumCatalog : edsCatalog;
          const step2 = await continueLiveA2uiAction({
            brand: cfg.preset,
            actionName: name,
            actionContext: envelope.userAction?.context || {},
            userState,
            previousPrompt: activePrompt,
            surfaceId: activeSurfaceId,
            catalog,
            cmsData: hydratedData,
            baseUrl: BASE.href,
            config: llmCfg,
          });
          isComposing = false;
          if (step2?.messages?.length) {
            liveLlmMessages = step2.messages;
            lastGenMeta = { providerLabel: `${step2.providerLabel} · Step 2`, latencyMs: step2.latencyMs, source: step2.source };
            rebuildSurface(activeCohort, 'live-llm', activePrompt);
            telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
              surfaceId: activeSurfaceId,
              source: step2.source,
              target: name,
              latencyMs: step2.latencyMs,
            });
            paint(true);
            showToast(step2.summary);
            return;
          }
        } catch (err) {
          isComposing = false;
          renderIntentBar();
          showToast(`Step 2 AI error: ${err.message}`);
          return;
        }
      } else {
        telemetry.record(OPTEL_CHECKPOINTS.CONVERSION, {
          surfaceId: activeSurfaceId,
          source: `web:action:${name}`,
          target: JSON.stringify(envelope.userAction?.context || {}).slice(0, 60),
        });
        showToast(`Action "${name}" submitted with your selections.`);
      }
    }
    paintInspector(surface);
  }

  function paint(animate = false) {
    const surface = store.get(activeSurfaceId);
    if (!surface) return;
    renderPresenterBar();
    renderIntentBar();
    renderReceipt();
    const catalog = activeCatalogKind === 'spectrum' ? spectrumCatalog : edsCatalog;
    const theme = activeCatalogKind === 'spectrum' ? 'a2ui-spectrum' : 'a2ui-eds';
    renderSurface({
      container: surfaceMount,
      surface,
      catalog,
      widgets: widgetsByKind[activeCatalogKind],
      telemetry,
      onAction,
      theme,
      brand: cfg.preset,
    });
    if (animate) {
      surfaceMount.classList.remove('is-morphed');
      // Force reflow for a single subtle reveal when cohort/intent swaps components
      void surfaceMount.offsetWidth;
      surfaceMount.classList.add('is-morphed');
    }
    renderGlassBox(surface);
    paintInspector(surface);
  }

  let hydrated;
  if (cfg.preset === 'frescopa' && cfg.commerceEndpoint && cfg.commerceSkus.length) {
    try {
      const commerceData = await fetchCommerceProducts({
        endpoint: cfg.commerceEndpoint,
        skus: cfg.commerceSkus,
        telemetry,
        surfaceId: activeSurfaceId,
      });
      hydrated = {
        data: commerceData,
        message: { version: '1.0', updateDataModel: { surfaceId: activeSurfaceId, path: '/cms', op: 'replace', value: commerceData } },
      };
    } catch {
      hydrated = await hydrateFromCms({ url: cmsUrl, type: cmsType, surfaceId: activeSurfaceId, targetPath: '/cms', telemetry });
    }
  } else {
    hydrated = await hydrateFromCms({
      url: cmsUrl,
      type: cmsType,
      blockName: cfg.blockName,
      surfaceId: activeSurfaceId,
      targetPath: '/cms',
      telemetry,
    });
  }
  hydratedData = hydrated.data;

  if (cfg.streamUrl) {
    const resp = await fetch(cfg.streamUrl);
    const msgs = parseJsonl(await resp.text());
    lastMessages = msgs;
    store.applyMany(msgs);
    store.apply(hydrated.message);
    activeSurfaceId = store.list()[0]?.surfaceId || activeSurfaceId;
  } else {
    const catalogId = activeCatalogKind === 'spectrum' ? spectrumCatalog.catalogId : edsCatalog.catalogId;
    const cohortPrefs = getCohortPrefs(cfg.preset, activeCohort);
    const msgs = cfg.preset === 'securbank'
      ? buildSecurBankMessages(hydrated.data, cohortPrefs, catalogId)
      : buildFrescopaMessages(hydrated.data, cohortPrefs, catalogId);
    lastMessages = msgs;
    store.applyMany(msgs);
  }

  telemetry.record(OPTEL_CHECKPOINTS.STREAM_COMPLETE, {
    surfaceId: activeSurfaceId,
    source: cfg.streamUrl || `preset:${cfg.preset}`,
    target: `messages:${lastMessages.length}`,
  });

  paint();
  block.a2ui = { store, telemetry, repaint: paint };
}
