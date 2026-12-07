/**
 * Experience Workspace A2UI Studio Panel.
 *
 * Connects to Adobe Experience Workspace via `https://da.live/nx/utils/sdk.js`
 * (gracefully falling back to standalone ?demo=1 mode outside the EW canvas).
 * Uses EW's built-in Agentic Chat (`actions.setPrompt`) + `skills/a2ui-surface/SKILL.md`,
 * `actions.sendHTML` to drop an `a2ui-surface` block onto the open DA page,
 * and AEM Operational Telemetry (Optel) for live + synthetic performance analysis.
 */
import { createSurfaceStore, parseJsonl } from '../../scripts/a2ui/protocol.js';
import { detectWorkspaceOrigin, workspaceUrls } from '../../scripts/a2ui/ew-host.js';
import { renderSurface, h } from '../../scripts/a2ui/render-engine.js';
import { hydrateFromCms, hydrateFromPlainHtml } from '../../scripts/a2ui/cms-hydrator.js';
import {
  COHORTS,
  buildFrescopaMessages,
  buildSecurBankMessages,
  buildGuardrailTestMessage,
  getCohortPrefs,
  handlePresetAction,
} from '../../scripts/a2ui/presets.js';
import {
  createOptelTelemetry,
  getSyntheticOptelReport,
  toAepXdmPreview,
} from '../../scripts/a2ui/telemetry.js';
import { createEdsWidgets } from '../../catalogs/eds-blocks/renderer.js';
import { createSpectrumWidgets } from '../../catalogs/spectrum/renderer.js';

const BASE = new URL('../../', import.meta.url);
const SDK_TIMEOUT_MS = 1800;

async function connectWorkspaceSdk(sdkUrl) {
  if (typeof window === 'undefined' || window.parent === window) return null;
  try {
    const mod = await Promise.race([
      import(sdkUrl),
      new Promise((resolve) => setTimeout(() => resolve(null), SDK_TIMEOUT_MS)),
    ]);
    if (!mod?.default) return null;
    return await Promise.race([
      mod.default,
      new Promise((resolve) => setTimeout(() => resolve(null), SDK_TIMEOUT_MS)),
    ]);
  } catch {
    return null;
  }
}

function buildDaBlockHtml({ preset, catalog, cohort, cmsSource, cmsType, streamPath }) {
  const rows = [
    ['Preset', preset],
    ['Catalog', catalog],
    ['Cohort', cohort || 'everyone'],
    ['CMS Source', cmsSource],
    ['CMS Type', cmsType],
  ];
  if (streamPath) rows.push(['Stream', streamPath]);
  const body = rows.map(([k, v]) => `<div><div>${k}</div><div>${v}</div></div>`).join('');
  return `<div class="a2ui-surface">${body}</div>`;
}

function buildWorkspaceAgentPrompt({ preset, catalogId, cmsSource, pagePath }) {
  return [
    `Use the a2ui-surface skill to generate or refine an A2UI v1.0 surface for the current page (${pagePath || '/'}).`,
    `Brand vertical: ${preset}`,
    `Approved catalogId: ${catalogId}`,
    `Governed CMS data source: ${cmsSource}`,
    'Rules: bind all prices, SKUs, APRs, and legal disclosures via @path JSON Pointers into /cms — never hardcode commercial or regulated numbers.',
    'Save the JSONL stream to /a2ui/surfaces/ and insert an A2UI Surface block table at the cursor.',
  ].join('\n');
}

async function init() {
  const root = document.getElementById('studio-root');
  const live = document.getElementById('ew-live');
  const params = new URLSearchParams(window.location.search);

  const wsOrigin = detectWorkspaceOrigin({
    ancestorOrigins: [...(window.location.ancestorOrigins || [])],
    referrer: document.referrer,
    search: window.location.search,
  });
  const sdk = await connectWorkspaceSdk(`${wsOrigin}/nx/utils/sdk.js`);
  const embedded = Boolean(sdk);
  const actions = sdk?.actions ?? {};
  const context = sdk?.context ?? {
    org: params.get('org') || 'aemxsc',
    site: params.get('site') || 'aem-a2ui-kit',
    path: params.get('path') || '/demos/frescopa',
  };
  const ewLinks = workspaceUrls(wsOrigin, {
    org: context.org,
    site: context.site || context.repo,
    path: context.path,
  });

  const [edsCatalog, spectrumCatalog] = await Promise.all([
    fetch(new URL('catalogs/eds-blocks/catalog.json', BASE)).then((r) => r.json()),
    fetch(new URL('catalogs/spectrum/catalog.json', BASE)).then((r) => r.json()),
  ]);

  const widgets = {
    'eds-blocks': createEdsWidgets(),
    spectrum: createSpectrumWidgets(),
  };

  const state = {
    preset: (params.get('preset') || 'frescopa').toLowerCase() === 'securbank' ? 'securbank' : 'frescopa',
    catalog: (params.get('catalog') || 'spectrum').toLowerCase() === 'eds-blocks' ? 'eds-blocks' : 'spectrum',
    cohort: params.get('cohort') || 'everyone',
    tab: 'surface', // surface | cms | catalog | optel
    optelMode: 'synthetic', // live | synthetic
    cmsData: null,
    cmsSource: '',
    cmsType: '',
    liveEds: {
      org: context.org || 'aemxsc',
      site: context.site === 'aem-a2ui-kit' ? 'frescopa26' : (context.site || 'frescopa26'),
      path: (embedded && context.site && context.site !== 'aem-a2ui-kit' && context.path) ? context.path : '/index',
      blockName: 'cards-product',
    },
    surfaceId: 'frescopa-finder',
    jsonlText: '',
    lastIssues: [],
    banner: null, // { tone, text }
    agentPrompt: '',
  };

  const store = createSurfaceStore();
  let telemetry = createOptelTelemetry({ brand: state.preset, catalogId: spectrumCatalog.catalogId });

  function notify(tone, text) {
    state.banner = { tone, text };
    if (live) live.textContent = text;
    render();
  }

  function activeCatalogObj() {
    return state.catalog === 'spectrum' ? spectrumCatalog : edsCatalog;
  }

  async function loadPreset(presetName, cohortId = 'everyone') {
    state.preset = presetName;
    state.cohort = cohortId;
    state.lastIssues = [];
    telemetry = createOptelTelemetry({ brand: presetName, catalogId: activeCatalogObj().catalogId });

    const isBank = presetName === 'securbank';
    state.cmsSource = isBank ? '/content/securbank/rates.json' : '/content/frescopa/products.json';
    state.cmsType = isBank ? 'content-fragment' : 'da-sheet';
    state.surfaceId = isBank ? 'securbank-quote' : 'frescopa-finder';

    const hydrated = await hydrateFromCms({
      url: new URL(state.cmsSource.slice(1), BASE).href,
      type: state.cmsType,
      surfaceId: state.surfaceId,
      targetPath: '/cms',
      telemetry,
    });

    state.cmsData = hydrated.data;
    const cohortPrefs = getCohortPrefs(presetName, state.cohort);
    const msgs = isBank
      ? buildSecurBankMessages(hydrated.data, cohortPrefs, activeCatalogObj().catalogId)
      : buildFrescopaMessages(hydrated.data, cohortPrefs, activeCatalogObj().catalogId);

    store.clear();
    store.applyMany(msgs);
    state.jsonlText = msgs.map((m) => JSON.stringify(m)).join('\n');
    state.agentPrompt = buildWorkspaceAgentPrompt({
      preset: state.preset,
      catalogId: activeCatalogObj().catalogId,
      cmsSource: state.cmsSource,
      pagePath: context.path,
    });
    render();
  }

  function switchCohort(cohortId) {
    state.cohort = cohortId;
    const isBank = state.preset === 'securbank';
    const cohortPrefs = getCohortPrefs(state.preset, cohortId);
    const msgs = isBank
      ? buildSecurBankMessages(state.cmsData, cohortPrefs, activeCatalogObj().catalogId)
      : buildFrescopaMessages(state.cmsData, cohortPrefs, activeCatalogObj().catalogId);
    store.applyMany(msgs);
    state.jsonlText = msgs.map((m) => JSON.stringify(m)).join('\n');
    render();
  }

  async function pullLiveEdsPage() {
    const { org, site, path, blockName } = state.liveEds;
    try {
      const hydrated = await hydrateFromPlainHtml({
        org,
        site,
        path,
        blockName,
        surfaceId: state.surfaceId,
        targetPath: '/cms',
        telemetry,
      });
      if (!hydrated.data.items.length) {
        notify('warn', `Loaded ${hydrated.data.source}, but no matching "${blockName}" block rows were found.`);
        return;
      }
      state.cmsData = hydrated.data;
      state.cmsSource = hydrated.data.source;
      state.cmsType = 'plain-html';
      const msgs = buildFrescopaMessages(hydrated.data, getCohortPrefs('frescopa', state.cohort), activeCatalogObj().catalogId);
      state.preset = 'frescopa';
      store.clear();
      store.applyMany(msgs);
      state.jsonlText = msgs.map((m) => JSON.stringify(m)).join('\n');
      state.tab = 'surface';
      notify('success', `Hydrated ${hydrated.data.items.length} live EDS items from ${hydrated.data.source}.`);
    } catch (err) {
      notify('warn', `Live .plain.html fetch failed: ${err.message}`);
    }
  }

  function onSurfaceAction(envelope, surface) {
    const delta = handlePresetAction(state.preset, envelope, surface);
    if (delta) {
      store.apply(delta);
      state.jsonlText = `${state.jsonlText}\n${JSON.stringify(delta)}`;
      render();
      return;
    }
    notify('success', `A2UI action "${envelope.userAction.name}" fired — recorded as AEM Optel checkpoint.`);
  }

  function applyJsonlEditor() {
    try {
      const msgs = parseJsonl(state.jsonlText);
      if (!msgs.length) throw new Error('Stream is empty.');
      store.clear();
      store.applyMany(msgs);
      state.surfaceId = store.list()[0]?.surfaceId || state.surfaceId;
      notify('success', `Applied ${msgs.length} A2UI message(s) cleanly.`);
    } catch (err) {
      notify('warn', `Parse error: ${err.message}`);
    }
  }

  function injectHallucination() {
    const surface = store.get(state.surfaceId);
    if (!surface) return;
    const badMsg = buildGuardrailTestMessage(state.surfaceId);
    const rootComp = surface.components.get(surface.rootId);
    if (rootComp && !rootComp.children.includes('guardrail-demo-row')) {
      rootComp.children.push('guardrail-demo-row');
    }
    store.apply(badMsg);
    state.jsonlText = `${state.jsonlText}\n${JSON.stringify(badMsg)}`;
    state.tab = 'surface';
    notify('warn', 'Injected hallucinated "Heading" (auto-repaired) + "UnapprovedCryptoTicker" (blocked by catalog guardrail).');
  }

  function sendToWorkspaceChat() {
    const prompt = state.agentPrompt || buildWorkspaceAgentPrompt({
      preset: state.preset,
      catalogId: activeCatalogObj().catalogId,
      cmsSource: state.cmsSource,
      pagePath: context.path,
    });
    if (typeof actions.setPrompt === 'function') {
      actions.setPrompt(prompt);
      notify('success', 'Prompt sent to Experience Workspace Agentic Chat (powered by a2ui-surface skill).');
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(prompt);
      notify('info', 'Standalone mode: Agentic Chat prompt copied to clipboard — paste into Experience Workspace Chat.');
    } else {
      notify('info', 'Open inside Experience Workspace to hand off directly to Workspace Chat.');
    }
  }

  function insertIntoDaPage() {
    const html = buildDaBlockHtml({
      preset: state.preset,
      catalog: state.catalog === 'spectrum' ? 'eds-blocks' : state.catalog,
      cohort: state.cohort,
      cmsSource: state.cmsSource,
      cmsType: state.cmsType,
      streamPath: `/a2ui/surfaces/${state.surfaceId}-${state.cohort}.jsonl`,
    });
    if (typeof actions.sendHTML === 'function') {
      actions.sendHTML(html);
      notify('success', 'Inserted A2UI Surface block onto the active Experience Workspace page.');
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(html);
      notify('info', 'Standalone mode: DA block markup copied to clipboard.');
    }
  }

  async function saveSurfaceToDa() {
    const path = `/a2ui/surfaces/${state.surfaceId}.jsonl`;
    if (typeof actions.daFetch === 'function' && context.org && context.site) {
      try {
        const form = new FormData();
        form.append('data', new Blob([state.jsonlText], { type: 'text/plain' }), `${state.surfaceId}.jsonl`);
        const resp = await actions.daFetch(
          `https://admin.da.live/source/${context.org}/${context.site}${path}`,
          { method: 'POST', body: form },
        );
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        notify('success', `Saved surface stream to Experience Workspace (${path}).`);
      } catch (err) {
        notify('warn', `Could not save to DA: ${err.message}`);
      }
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(state.jsonlText);
      notify('info', `Demo mode: copied ${path} JSONL stream to clipboard.`);
    }
  }

  function renderSurfaceTab() {
    const previewHost = h('div', { className: 'ew-preview-host' });
    const surface = store.get(state.surfaceId);
    if (surface) {
      const result = renderSurface({
        container: previewHost,
        surface,
        catalog: activeCatalogObj(),
        widgets: widgets[state.catalog],
        telemetry,
        onAction: onSurfaceAction,
        theme: state.catalog === 'spectrum' ? 'a2ui-spectrum' : 'a2ui-eds',
        brand: state.preset,
      });
      state.lastIssues = result.issues;
    }

    const editor = h('textarea', {
      className: 'ew-textarea',
      value: state.jsonlText,
      'aria-label': 'A2UI JSONL stream',
      onInput: (e) => { state.jsonlText = e.target.value; },
    });

    const promptBox = h('textarea', {
      className: 'ew-textarea',
      style: 'min-height: 112px;',
      value: state.agentPrompt,
      'aria-label': 'Experience Workspace Agentic Chat Prompt',
      onInput: (e) => { state.agentPrompt = e.target.value; },
    });

    return h(
      'div',
      { className: 'ew-body' },
      h(
        'div',
        { className: 'ew-toolbar' },
        h('button', { type: 'button', className: 'ew-btn ew-btn-accent', onClick: sendToWorkspaceChat }, 'Ask EW Agentic Chat'),
        h('button', { type: 'button', className: 'ew-btn ew-btn-secondary', onClick: insertIntoDaPage }, 'Insert Block on Page'),
        h('button', { type: 'button', className: 'ew-btn ew-btn-secondary', onClick: saveSurfaceToDa }, 'Save JSONL to EW'),
        h('button', { type: 'button', className: 'ew-btn ew-btn-warn', onClick: injectHallucination }, 'Test Hallucination Guardrail'),
        h('a', {
          className: 'ew-btn ew-btn-secondary',
          href: ewLinks.skills,
          target: '_blank',
          rel: 'noopener',
        }, 'EW Skills Editor ↗'),
        h('a', {
          className: 'ew-btn ew-btn-secondary',
          href: `../../demos/${state.preset}.html`,
          target: '_blank',
        }, `Open Live ${state.preset === 'securbank' ? 'SecurBank' : 'Fréscopa'} Page ↗`),
      ),
      h(
        'div',
        { className: 'ew-split' },
        h(
          'div',
          { className: 'ew-panel' },
          h('h3', {}, `Live Preview (${activeCatalogObj().name} Catalog)`),
          previewHost,
        ),
        h(
          'div',
          { className: 'ew-panel' },
          h('h3', {}, 'EW Built-in Agentic Handoff (a2ui-surface skill)'),
          promptBox,
          h('h3', {}, 'A2UI v1.0 JSONL Stream'),
          editor,
          h(
            'div',
            { className: 'ew-toolbar' },
            h('button', { type: 'button', className: 'ew-btn ew-btn-accent', onClick: applyJsonlEditor }, 'Apply JSONL'),
            h('button', { type: 'button', className: 'ew-btn ew-btn-secondary', onClick: () => loadPreset(state.preset) }, 'Reset Preset'),
          ),
        ),
      ),
    );
  }

  function renderCmsTab() {
    const items = state.cmsData?.items || [];
    const first = items[0] || {};
    const isBank = state.preset === 'securbank';
    let editVal = isBank ? first.apr : first.price;

    const applyOverride = () => {
      const num = Number(editVal);
      if (!Number.isFinite(num) || num <= 0) {
        notify('warn', 'Enter a valid positive number.');
        return;
      }
      if (isBank) first.apr = num;
      else first.price = num;

      const msgs = isBank
        ? buildSecurBankMessages(state.cmsData, store.get(state.surfaceId)?.model.get('/prefs'), activeCatalogObj().catalogId)
        : buildFrescopaMessages(state.cmsData, store.get(state.surfaceId)?.model.get('/prefs'), activeCatalogObj().catalogId);
      store.applyMany(msgs);
      state.jsonlText = msgs.map((m) => JSON.stringify(m)).join('\n');
      state.tab = 'surface';
      notify('success', `Governed CMS ${isBank ? `APR updated to ${num}%` : `price updated to $${num}`} — A2UI surface recalculated without re-running an LLM.`);
    };

    return h(
      'div',
      { className: 'ew-body' },
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, 'Hydrate Live EDS Page Block (.plain.html via preview.da.live)'),
        h(
          'div',
          { className: 'ew-input-row' },
          h('label', { className: 'ew-input-field' }, 'Org', h('input', {
            type: 'text', value: state.liveEds.org, onInput: (e) => { state.liveEds.org = e.target.value.trim(); },
          })),
          h('label', { className: 'ew-input-field' }, 'Site', h('input', {
            type: 'text', value: state.liveEds.site, onInput: (e) => { state.liveEds.site = e.target.value.trim(); },
          })),
          h('label', { className: 'ew-input-field' }, 'Page path', h('input', {
            type: 'text', value: state.liveEds.path, onInput: (e) => { state.liveEds.path = e.target.value.trim(); },
          })),
          h('label', { className: 'ew-input-field' }, 'Block class', h('input', {
            type: 'text', value: state.liveEds.blockName, onInput: (e) => { state.liveEds.blockName = e.target.value.trim(); },
          })),
          h('button', { type: 'button', className: 'ew-btn ew-btn-accent', onClick: pullLiveEdsPage }, 'Pull Live .plain.html'),
        ),
      ),
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, `Live Governed CMS Override (${state.cmsType}: ${state.cmsSource})`),
        h(
          'div',
          { className: 'ew-input-row' },
          h(
            'label',
            { className: 'ew-input-field' },
            isBank ? `${first.name || '30-Yr Fixed'} APR (%)` : `${first.title || 'Espresso'} Price ($)`,
            h('input', {
              type: 'number',
              step: isBank ? '0.125' : '1',
              value: editVal ?? '',
              onInput: (e) => { editVal = e.target.value; },
            }),
          ),
          h('button', { type: 'button', className: 'ew-btn ew-btn-accent', onClick: applyOverride }, 'Push CMS Delta → Surface'),
        ),
      ),
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, 'Hydrated /cms Data Model'),
        h('pre', { className: 'ew-code-block' }, JSON.stringify(state.cmsData, null, 2)),
      ),
    );
  }

  function renderCatalogTab() {
    const cat = activeCatalogObj();
    const entries = Object.entries(cat.components || {});
    return h(
      'div',
      { className: 'ew-body' },
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, `${cat.name} · ${cat.catalogId} (${entries.length} approved components)`),
        h(
          'table',
          { className: 'ew-table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Component'), h('th', {}, 'Category'), h('th', {}, 'Description'))),
          h('tbody', {}, entries.map(([name, meta]) => h(
            'tr',
            {},
            h('td', {}, h('strong', {}, name)),
            h('td', {}, meta.category || 'basic'),
            h('td', {}, meta.description || ''),
          ))),
        ),
      ),
      state.lastIssues.length
        ? h(
          'div',
          { className: 'ew-panel' },
          h('h3', {}, `Guardrail Diagnostics (${state.lastIssues.length})`),
          h('pre', { className: 'ew-code-block' }, JSON.stringify(state.lastIssues, null, 2)),
        )
        : null,
    );
  }

  function renderOptelTab() {
    const synthetic = getSyntheticOptelReport(state.preset);
    const liveSummary = telemetry.summarize();
    const liveEvents = telemetry.events().slice(-15).reverse();

    const modeBar = h(
      'div',
      { className: 'ew-toolbar' },
      h('button', {
        type: 'button',
        className: `ew-seg ${state.optelMode === 'synthetic' ? 'is-active' : ''}`,
        onClick: () => { state.optelMode = 'synthetic'; render(); },
      }, 'Synthetic Optel (14d Holdout)'),
      h('button', {
        type: 'button',
        className: `ew-seg ${state.optelMode === 'live' ? 'is-active' : ''}`,
        onClick: () => { state.optelMode = 'live'; render(); },
      }, `Live Session (${liveSummary.totalEvents})`),
    );

    if (state.optelMode === 'synthetic') {
      const s = synthetic.summary;
      return h(
        'div',
        { className: 'ew-body' },
        modeBar,
        h(
          'div',
          { className: 'ew-banner ew-banner-warn' },
          `Synthetic data (${synthetic.domain} · ${synthetic.window}) — labelled per aem-optel-clients discipline; connect domain key for production Optel.`,
        ),
        h(
          'div',
          { className: 'ew-kpi-grid' },
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'A2UI Engagement'), h('span', { className: 'ew-kpi-val' }, `${s.engagementRate}%`), h('span', { className: 'ew-kpi-sub' }, `vs ${s.staticEngagementRate}% static`)),
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'A2UI Conversion'), h('span', { className: 'ew-kpi-val' }, `${s.conversionRate}%`), h('span', { className: 'ew-kpi-sub' }, `vs ${s.staticConversionRate}% static`)),
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Guardrail Fallback'), h('span', { className: 'ew-kpi-val' }, `${s.fallbackRate}%`), h('span', { className: 'ew-kpi-sub' }, '0 broken surfaces')),
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'p75 Stream / LCP'), h('span', { className: 'ew-kpi-val' }, `${s.p75StreamMs}ms`), h('span', { className: 'ew-kpi-sub' }, `LCP ${s.lcpMs}ms (Green)`)),
        ),
        h(
          'div',
          { className: 'ew-panel' },
          h('h3', {}, 'AEM Optel Checkpoints (sampleRUM)'),
          h(
            'table',
            { className: 'ew-table' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Checkpoint'), h('th', {}, 'Count'), h('th', {}, 'Top Source'), h('th', {}, 'Insight'))),
            h('tbody', {}, synthetic.checkpoints.map((c) => h(
              'tr',
              {},
              h('td', {}, h('code', {}, c.checkpoint)),
              h('td', {}, c.count.toLocaleString('en-US')),
              h('td', {}, h('code', {}, c.topSource)),
              h('td', {}, c.note),
            ))),
          ),
        ),
      );
    }

    const latest = liveEvents[0];
    return h(
      'div',
      { className: 'ew-body' },
      modeBar,
      h(
        'div',
        { className: 'ew-kpi-grid' },
        h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Surfaces Rendered'), h('span', { className: 'ew-kpi-val' }, liveSummary.surfacesRendered)),
        h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'User Actions'), h('span', { className: 'ew-kpi-val' }, liveSummary.userActions)),
        h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Conversions'), h('span', { className: 'ew-kpi-val' }, liveSummary.conversions)),
        h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Guardrail Fallbacks'), h('span', { className: 'ew-kpi-val' }, liveSummary.fallbacks)),
      ),
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, 'Live Session Optel Stream'),
        h(
          'table',
          { className: 'ew-table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Checkpoint'), h('th', {}, 'Source'), h('th', {}, 'Target'), h('th', {}, 'Latency'))),
          h('tbody', {}, liveEvents.map((e) => h(
            'tr',
            {},
            h('td', {}, h('code', {}, e.checkpoint)),
            h('td', {}, e.source),
            h('td', {}, e.target),
            h('td', {}, e.latencyMs != null ? `${e.latencyMs}ms` : '—'),
          ))),
        ),
      ),
      latest ? h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, 'AA / CJA XDM Event Mapping Preview (Ready for AEP Web SDK)'),
        h('pre', { className: 'ew-code-block' }, JSON.stringify(toAepXdmPreview(latest), null, 2)),
      ) : null,
    );
  }

  function render() {
    const tabContent = {
      surface: renderSurfaceTab,
      cms: renderCmsTab,
      catalog: renderCatalogTab,
      optel: renderOptelTab,
    }[state.tab]();

    root.replaceChildren(...[
      h(
        'header',
        { className: 'ew-header' },
        h(
          'div',
          { className: 'ew-title-group' },
          h('h1', { className: 'ew-title' }, 'A2UI Studio'),
          h('span', { className: `ew-pill ${embedded ? 'is-live' : 'is-demo'}` }, embedded ? 'Experience Workspace Connected' : 'Standalone Demo Mode'),
          h('span', { className: 'ew-pill' }, `${context.org}/${context.site}`),
        ),
        h('a', { className: 'ew-btn ew-btn-secondary', href: '../../index.html' }, 'Kit Hub'),
      ),
      h(
        'section',
        { className: 'ew-controls' },
        h(
          'div',
          { className: 'ew-seg-group' },
          h('span', { className: 'ew-seg-label' }, 'Vertical:'),
          h('button', {
            type: 'button',
            className: `ew-seg ${state.preset === 'frescopa' ? 'is-active' : ''}`,
            onClick: () => loadPreset('frescopa'),
          }, 'Fréscopa (Retail Commerce)'),
          h('button', {
            type: 'button',
            className: `ew-seg ${state.preset === 'securbank' ? 'is-active' : ''}`,
            onClick: () => loadPreset('securbank'),
          }, 'SecurBank (FSI)'),
        ),
        h(
          'div',
          { className: 'ew-seg-group' },
          h('span', { className: 'ew-seg-label' }, 'Cohort:'),
          (COHORTS[state.preset] || []).map((c) => h('button', {
            type: 'button',
            className: `ew-seg ${state.cohort === c.id ? 'is-active' : ''}`,
            onClick: () => switchCohort(c.id),
          }, c.label)),
        ),
        h(
          'div',
          { className: 'ew-seg-group' },
          h('span', { className: 'ew-seg-label' }, 'Catalog:'),
          h('button', {
            type: 'button',
            className: `ew-seg ${state.catalog === 'spectrum' ? 'is-active' : ''}`,
            onClick: () => { state.catalog = 'spectrum'; render(); },
          }, 'Adobe Spectrum 2'),
          h('button', {
            type: 'button',
            className: `ew-seg ${state.catalog === 'eds-blocks' ? 'is-active' : ''}`,
            onClick: () => { state.catalog = 'eds-blocks'; render(); },
          }, 'AEM EDS Blocks'),
        ),
      ),
      h(
        'nav',
        { className: 'ew-tabs', role: 'tablist' },
        [
          ['surface', 'Surface & Agentic'],
          ['cms', 'Structured Content & Commerce'],
          ['catalog', 'Catalog & Guardrails'],
          ['optel', 'AEM Optel Telemetry'],
        ].map(([id, label]) => h('button', {
          type: 'button',
          role: 'tab',
          'aria-selected': String(state.tab === id),
          className: `ew-tab ${state.tab === id ? 'is-active' : ''}`,
          onClick: () => { state.tab = id; render(); },
        }, label)),
      ),
      state.banner ? h(
        'div',
        { className: `ew-banner ew-banner-${state.banner.tone}` },
        h('span', {}, state.banner.text),
        h('button', {
          type: 'button',
          className: 'ew-seg',
          onClick: () => { state.banner = null; render(); },
        }, 'Dismiss'),
      ) : null,
      tabContent,
    ].filter(Boolean));
  }

  await loadPreset(state.preset);
}

init().catch((err) => {
  const root = document.getElementById('studio-root');
  if (root) root.textContent = `A2UI Studio failed to start: ${err.message}`;
});
