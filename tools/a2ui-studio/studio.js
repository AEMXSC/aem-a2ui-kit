/**
 * Experience Workspace A2UI Studio — Lean Side Panel Extension.
 *
 * Built specifically for Experience Workspace's narrow side rail (author.aem.live & da.live):
 * the Workspace Canvas renders the site, while this panel focuses strictly on:
 *  1. Compose — Vertical, Cohort, Catalog, EW Agentic Chat handoff, Insert Block, Save JSONL
 *  2. Content & Guardrails — Live .plain.html hydration, governed overrides, guardrail test
 *  3. AEM Optel — Live `bundles.aem.page` reader (domain + key in session only), Session, Synthetic
 */
import { createSurfaceStore, parseJsonl } from '../../scripts/a2ui/protocol.js';
import { detectWorkspaceOrigin, workspaceUrls } from '../../scripts/a2ui/ew-host.js';
import { validateSurface } from '../../scripts/a2ui/guardrails.js';
import { h } from '../../scripts/a2ui/render-engine.js';
import { hydrateFromCms, hydrateFromPlainHtml } from '../../scripts/a2ui/cms-hydrator.js';
import {
  COHORTS,
  buildFrescopaMessages,
  buildSecurBankMessages,
  buildGuardrailTestMessage,
  getCohortPrefs,
} from '../../scripts/a2ui/presets.js';
import {
  createOptelTelemetry,
  fetchLiveOptelReport,
  getSyntheticOptelReport,
  OPTEL_CHECKPOINTS,
  toAepXdmPreview,
} from '../../scripts/a2ui/telemetry.js';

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

function buildWorkspaceAgentPrompt({ preset, catalogId, cohort, cmsSource, pagePath }) {
  return [
    `Use the a2ui-surface skill to author or refine an A2UI v1.0 surface on ${pagePath || '/index'}.`,
    `Brand vertical: ${preset} | Cohort: ${cohort}`,
    `Approved catalogId: ${catalogId}`,
    `Governed source: ${cmsSource}`,
    'Bind all prices, SKUs, APRs, and disclosures via @path JSON Pointers into /cms — never hardcode numbers.',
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
    path: params.get('path') || '/index',
  };
  const activeSite = context.site || context.repo || 'aem-a2ui-kit';
  const ewLinks = workspaceUrls(wsOrigin, {
    org: context.org,
    site: activeSite,
    path: context.path,
  });

  const [edsCatalog, spectrumCatalog] = await Promise.all([
    fetch(new URL('catalogs/eds-blocks/catalog.json', BASE)).then((r) => r.json()),
    fetch(new URL('catalogs/spectrum/catalog.json', BASE)).then((r) => r.json()),
  ]);

  const savedDomain = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('a2ui_optel_domain') || '' : '';
  const savedKey = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('a2ui_optel_key') || '' : '';

  const state = {
    preset: (params.get('preset') || 'frescopa').toLowerCase() === 'securbank' ? 'securbank' : 'frescopa',
    catalog: (params.get('catalog') || 'eds-blocks').toLowerCase() === 'spectrum' ? 'spectrum' : 'eds-blocks',
    cohort: params.get('cohort') || 'everyone',
    tab: 'compose', // compose | content | optel
    optelMode: 'live-optel', // live-optel | session | synthetic
    optelForm: {
      domain: savedDomain || 'emigrationbrewing.com',
      domainKey: savedKey || '',
      days: 7,
      loading: false,
      report: null,
    },
    cmsData: null,
    cmsSource: '',
    cmsType: '',
    liveEds: {
      org: context.org || 'aemxsc',
      site: activeSite === 'aem-a2ui-kit' ? 'frescopa26' : activeSite,
      path: (embedded && activeSite !== 'aem-a2ui-kit' && context.path) ? context.path : '/index',
      blockName: 'cards-product',
    },
    surfaceId: 'frescopa-finder',
    jsonlText: '',
    validation: null,
    banner: null,
    agentPrompt: '',
  };

  const store = createSurfaceStore();
  let telemetry = createOptelTelemetry({ brand: state.preset, catalogId: edsCatalog.catalogId });

  function activeCatalogObj() {
    return state.catalog === 'spectrum' ? spectrumCatalog : edsCatalog;
  }

  function notify(tone, text) {
    state.banner = { tone, text };
    if (live) live.textContent = text;
    render();
  }

  function revalidate() {
    const surface = store.get(state.surfaceId);
    if (!surface) return;
    state.validation = validateSurface(surface, activeCatalogObj());
  }

  function refreshPrompt() {
    state.agentPrompt = buildWorkspaceAgentPrompt({
      preset: state.preset,
      catalogId: activeCatalogObj().catalogId,
      cohort: state.cohort,
      cmsSource: state.cmsSource,
      pagePath: context.path,
    });
  }

  async function loadPreset(presetName, cohortId = 'everyone') {
    state.preset = presetName;
    state.cohort = cohortId;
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
    revalidate();
    refreshPrompt();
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
    revalidate();
    refreshPrompt();
    render();
  }

  function applyJsonlEditor() {
    try {
      const msgs = parseJsonl(state.jsonlText);
      if (!msgs.length) throw new Error('Stream is empty.');
      store.clear();
      store.applyMany(msgs);
      state.surfaceId = store.list()[0]?.surfaceId || state.surfaceId;
      revalidate();
      notify('success', `Validated ${msgs.length} A2UI message(s) (${state.validation?.stats?.total || 0} components).`);
    } catch (err) {
      notify('warn', `Parse error: ${err.message}`);
    }
  }

  function injectHallucination() {
    const surface = store.get(state.surfaceId);
    if (!surface) return;
    const badMsg = buildGuardrailTestMessage(state.surfaceId);
    store.apply(badMsg);
    state.jsonlText = `${state.jsonlText}\n${JSON.stringify(badMsg)}`;
    revalidate();
    for (const issue of state.validation?.issues || []) {
      telemetry.record(OPTEL_CHECKPOINTS.FALLBACK, {
        surfaceId: state.surfaceId,
        source: `guardrail:${issue.code.toLowerCase()}`,
        target: issue.repairedType || 'fallback',
        meta: issue,
      });
    }
    notify('warn', `Guardrail caught ${state.validation.stats.repaired} alias repair + ${state.validation.stats.fallbacks} blocked widget.`);
  }

  async function pullLiveEdsPage() {
    const { org, site, path, blockName } = state.liveEds;
    try {
      const hydrated = await hydrateFromPlainHtml({
        org, site, path, blockName, surfaceId: state.surfaceId, targetPath: '/cms', telemetry,
      });
      if (!hydrated.data.items.length) {
        notify('warn', `Loaded ${hydrated.data.source}, but no "${blockName}" block rows matched.`);
        return;
      }
      state.cmsData = hydrated.data;
      state.cmsSource = hydrated.data.source;
      state.cmsType = 'plain-html';
      state.preset = 'frescopa';
      const msgs = buildFrescopaMessages(hydrated.data, getCohortPrefs('frescopa', state.cohort), activeCatalogObj().catalogId);
      store.clear();
      store.applyMany(msgs);
      state.jsonlText = msgs.map((m) => JSON.stringify(m)).join('\n');
      revalidate();
      refreshPrompt();
      notify('success', `Hydrated ${hydrated.data.items.length} items from ${hydrated.data.source}.`);
    } catch (err) {
      notify('warn', `Live .plain.html fetch failed: ${err.message}`);
    }
  }

  async function loadLiveOptel(overrideDomain = null, overrideKey = null) {
    const domain = (overrideDomain ?? state.optelForm.domain).trim();
    const domainKey = (overrideKey ?? state.optelForm.domainKey).trim();
    if (!domain || !domainKey) {
      notify('warn', 'Enter both a hostname (e.g. www.example.com) and its Optel domain key.');
      return;
    }
    state.optelForm.domain = domain;
    state.optelForm.domainKey = domainKey;
    state.optelForm.loading = true;
    render();

    try {
      const report = await fetchLiveOptelReport({ domain, domainKey, days: state.optelForm.days });
      state.optelForm.report = report;
      state.optelForm.loading = false;
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('a2ui_optel_domain', domain);
        sessionStorage.setItem('a2ui_optel_key', domainKey);
      }
      notify('success', `Loaded ${report.views.toLocaleString('en-US')} real views (${report.bundles} bundles) from ${report.domain}.`);
    } catch (err) {
      state.optelForm.loading = false;
      notify('warn', err.message);
    }
  }

  function sendToWorkspaceChat() {
    const prompt = state.agentPrompt;
    if (typeof actions.setPrompt === 'function') {
      actions.setPrompt(prompt);
      notify('success', 'Prompt sent to Experience Workspace Agentic Chat.');
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(prompt);
      notify('info', 'Copied Agentic Chat prompt to clipboard.');
    }
  }

  function insertIntoPage() {
    const html = buildDaBlockHtml({
      preset: state.preset,
      catalog: state.catalog,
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
      notify('info', 'Copied A2UI Surface block markup to clipboard.');
    }
  }

  async function saveSurface() {
    const path = `/a2ui/surfaces/${state.surfaceId}-${state.cohort}.jsonl`;
    if (typeof actions.daFetch === 'function' && context.org && activeSite) {
      try {
        const form = new FormData();
        form.append('data', new Blob([state.jsonlText], { type: 'text/plain' }), `${state.surfaceId}.jsonl`);
        const resp = await actions.daFetch(
          `https://admin.da.live/source/${context.org}/${activeSite}${path}`,
          { method: 'POST', body: form },
        );
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        notify('success', `Saved surface stream to Experience Workspace (${path}).`);
      } catch (err) {
        notify('warn', `Could not save: ${err.message}`);
      }
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(state.jsonlText);
      notify('info', `Copied ${path} JSONL stream to clipboard.`);
    }
  }

  function renderComposeTab() {
    const stats = state.validation?.stats || { total: 0, repaired: 0, fallbacks: 0 };
    return h(
      'div',
      { className: 'ew-body' },
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, 'Surface Summary'),
        h(
          'div',
          { className: 'ew-kpi-grid' },
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Components'), h('span', { className: 'ew-kpi-val' }, stats.total)),
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Cohort'), h('span', { className: 'ew-kpi-val', style: 'font-size:14px;' }, state.cohort)),
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Guardrails'), h('span', { className: 'ew-kpi-val', style: 'font-size:14px;' }, stats.fallbacks ? `${stats.fallbacks} blocked` : 'Clean')),
        ),
        h(
          'div',
          { className: 'ew-toolbar' },
          h('button', { type: 'button', className: 'ew-btn ew-btn-accent', onClick: sendToWorkspaceChat }, 'Ask EW Chat'),
          h('button', { type: 'button', className: 'ew-btn ew-btn-secondary', onClick: insertIntoPage }, 'Insert Block'),
          h('button', { type: 'button', className: 'ew-btn ew-btn-secondary', onClick: saveSurface }, 'Save JSONL'),
        ),
      ),
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, 'Workspace Agentic Prompt (/a2ui-surface)'),
        h('textarea', {
          className: 'ew-textarea',
          style: 'min-height: 110px;',
          value: state.agentPrompt,
          'aria-label': 'Workspace Agentic Chat Prompt',
          onInput: (e) => { state.agentPrompt = e.target.value; },
        }),
        h(
          'div',
          { className: 'ew-toolbar' },
          h('a', { className: 'ew-btn ew-btn-secondary', href: ewLinks.skills, target: '_blank', rel: 'noopener' }, 'Skills Editor ↗'),
        ),
      ),
      h(
        'details',
        { className: 'ew-panel' },
        h('summary', { className: 'ew-summary' }, 'A2UI v1.0 JSONL Stream'),
        h('textarea', {
          className: 'ew-textarea',
          value: state.jsonlText,
          'aria-label': 'A2UI JSONL stream',
          onInput: (e) => { state.jsonlText = e.target.value; },
        }),
        h(
          'div',
          { className: 'ew-toolbar' },
          h('button', { type: 'button', className: 'ew-btn ew-btn-accent', onClick: applyJsonlEditor }, 'Validate & Apply'),
          h('button', { type: 'button', className: 'ew-btn ew-btn-secondary', onClick: () => loadPreset(state.preset, state.cohort) }, 'Reset'),
        ),
      ),
    );
  }

  function renderContentTab() {
    const items = state.cmsData?.items || [];
    const first = items[0] || {};
    const isBank = state.preset === 'securbank';
    let editVal = isBank ? first.apr : first.price;
    const issues = state.validation?.issues || [];
    const catalogEntries = Object.entries(activeCatalogObj().components || {});

    const applyOverride = () => {
      const num = Number(editVal);
      if (!Number.isFinite(num) || num <= 0) {
        notify('warn', 'Enter a valid positive number.');
        return;
      }
      if (isBank) first.apr = num;
      else first.price = num;
      const msgs = isBank
        ? buildSecurBankMessages(state.cmsData, getCohortPrefs('securbank', state.cohort), activeCatalogObj().catalogId)
        : buildFrescopaMessages(state.cmsData, getCohortPrefs('frescopa', state.cohort), activeCatalogObj().catalogId);
      store.applyMany(msgs);
      state.jsonlText = msgs.map((m) => JSON.stringify(m)).join('\n');
      revalidate();
      notify('success', `Governed ${isBank ? `APR updated to ${num}%` : `price updated to $${num}`} — JSONL delta updated.`);
    };

    return h(
      'div',
      { className: 'ew-body' },
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, 'Hydrate Live EDS Page (.plain.html)'),
        h(
          'div',
          { className: 'ew-input-row' },
          h('label', { className: 'ew-input-field' }, 'Org', h('input', { type: 'text', value: state.liveEds.org, onInput: (e) => { state.liveEds.org = e.target.value.trim(); } })),
          h('label', { className: 'ew-input-field' }, 'Site', h('input', { type: 'text', value: state.liveEds.site, onInput: (e) => { state.liveEds.site = e.target.value.trim(); } })),
          h('label', { className: 'ew-input-field' }, 'Path', h('input', { type: 'text', value: state.liveEds.path, onInput: (e) => { state.liveEds.path = e.target.value.trim(); } })),
          h('label', { className: 'ew-input-field' }, 'Block', h('input', { type: 'text', value: state.liveEds.blockName, onInput: (e) => { state.liveEds.blockName = e.target.value.trim(); } })),
        ),
        h('div', { className: 'ew-toolbar' }, h('button', { type: 'button', className: 'ew-btn ew-btn-accent', onClick: pullLiveEdsPage }, 'Pull Live .plain.html')),
      ),
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, `Governed Value Test (${state.cmsSource})`),
        h(
          'div',
          { className: 'ew-input-row' },
          h(
            'label',
            { className: 'ew-input-field' },
            isBank ? `${first.name || '30-Yr Fixed'} APR (%)` : `${first.title || 'Item'} Price ($)`,
            h('input', { type: 'number', step: isBank ? '0.125' : '1', value: editVal ?? '', onInput: (e) => { editVal = e.target.value; } }),
          ),
          h('button', { type: 'button', className: 'ew-btn ew-btn-accent', onClick: applyOverride }, 'Apply Delta'),
        ),
      ),
      h(
        'div',
        { className: 'ew-panel' },
        h('h3', {}, `Catalog Guardrails (${catalogEntries.length} Approved Components)`),
        h(
          'div',
          { className: 'ew-toolbar' },
          h('button', { type: 'button', className: 'ew-btn ew-btn-warn', onClick: injectHallucination }, 'Test Hallucination Guardrail'),
        ),
        issues.length
          ? h('pre', { className: 'ew-code-block' }, JSON.stringify(issues, null, 2))
          : h('p', { className: 'ew-note' }, 'All components in the active surface match the approved catalog.'),
        h(
          'details',
          {},
          h('summary', { className: 'ew-summary' }, 'View Approved Catalog & /cms Data'),
          h('pre', { className: 'ew-code-block' }, JSON.stringify({
            catalogId: activeCatalogObj().catalogId,
            components: catalogEntries.map(([name]) => name),
            cmsItems: items.length,
          }, null, 2)),
        ),
      ),
    );
  }

  function renderOptelTab() {
    const modeBar = h(
      'div',
      { className: 'ew-toolbar' },
      [
        ['live-optel', 'Live Optel'],
        ['session', `Session (${telemetry.summarize().totalEvents})`],
        ['synthetic', 'Synthetic Holdout'],
      ].map(([id, label]) => h('button', {
        type: 'button',
        className: `ew-seg ${state.optelMode === id ? 'is-active' : ''}`,
        onClick: () => { state.optelMode = id; render(); },
      }, label)),
    );

    if (state.optelMode === 'live-optel') {
      const rep = state.optelForm.report;
      return h(
        'div',
        { className: 'ew-body' },
        modeBar,
        h(
          'div',
          { className: 'ew-panel' },
          h('h3', {}, 'Live AEM Operational Telemetry (bundles.aem.page)'),
          h(
            'div',
            { className: 'ew-input-row' },
            h('label', { className: 'ew-input-field', style: 'flex:1;' }, 'Domain', h('input', {
              type: 'text',
              placeholder: 'www.example.com',
              value: state.optelForm.domain,
              onInput: (e) => { state.optelForm.domain = e.target.value; },
            })),
            h('label', { className: 'ew-input-field', style: 'flex:1;' }, 'Domain Key (session only)', h('input', {
              type: 'password',
              placeholder: 'Enter domainkey',
              value: state.optelForm.domainKey,
              onInput: (e) => { state.optelForm.domainKey = e.target.value; },
            })),
          ),
          h(
            'div',
            { className: 'ew-toolbar' },
            h('button', {
              type: 'button',
              className: 'ew-btn ew-btn-accent',
              disabled: state.optelForm.loading,
              onClick: () => loadLiveOptel(),
            }, state.optelForm.loading ? 'Loading bundles…' : 'Load 7d Live Optel'),
            h('button', {
              type: 'button',
              className: 'ew-btn ew-btn-secondary',
              disabled: state.optelForm.loading,
              onClick: () => loadLiveOptel('emigrationbrewing.com', 'open'),
            }, 'Try Public Demo'),
          ),
          h('p', { className: 'ew-note' }, 'Keys stay in your browser sessionStorage only — never committed or placed in shared URLs.'),
        ),
        rep ? h(
          'div',
          { className: 'ew-panel' },
          h('h3', {}, `${rep.domain} · ${rep.window}`),
          h(
            'div',
            { className: 'ew-kpi-grid' },
            h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Real Views'), h('span', { className: 'ew-kpi-val' }, rep.views.toLocaleString('en-US')), h('span', { className: 'ew-kpi-sub' }, `${rep.bundles} bundles`)),
            h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Engagement'), h('span', { className: 'ew-kpi-val' }, `${rep.engagementRate}%`), h('span', { className: 'ew-kpi-sub' }, `${rep.botViews.toLocaleString('en-US')} bots excluded`)),
            h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'p75 LCP / INP'), h('span', { className: 'ew-kpi-val' }, rep.p75LcpMs ? `${rep.p75LcpMs}ms` : '—'), h('span', { className: 'ew-kpi-sub' }, rep.p75InpMs ? `INP ${rep.p75InpMs}ms` : '')),
          ),
          h(
            'table',
            { className: 'ew-table' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Top Checkpoints'), h('th', {}, 'Est. Views'))),
            h('tbody', {}, rep.topCheckpoints.slice(0, 6).map((c) => h('tr', {}, h('td', {}, h('code', {}, c.checkpoint)), h('td', {}, c.views.toLocaleString('en-US'))))),
          ),
          h(
            'table',
            { className: 'ew-table' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Top Pages'), h('th', {}, 'Est. Views'))),
            h('tbody', {}, rep.topPages.slice(0, 5).map((p) => h('tr', {}, h('td', {}, h('code', {}, p.path)), h('td', {}, p.views.toLocaleString('en-US'))))),
          ),
        ) : null,
      );
    }

    if (state.optelMode === 'synthetic') {
      const synthetic = getSyntheticOptelReport(state.preset);
      const s = synthetic.summary;
      return h(
        'div',
        { className: 'ew-body' },
        modeBar,
        h('div', { className: 'ew-banner ew-banner-warn' }, `Synthetic holdout (${synthetic.domain}) — labelled per aem-optel-clients rules.`),
        h(
          'div',
          { className: 'ew-kpi-grid' },
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'A2UI Engagement'), h('span', { className: 'ew-kpi-val' }, `${s.engagementRate}%`), h('span', { className: 'ew-kpi-sub' }, `vs ${s.staticEngagementRate}% static`)),
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'A2UI Conversion'), h('span', { className: 'ew-kpi-val' }, `${s.conversionRate}%`), h('span', { className: 'ew-kpi-sub' }, `vs ${s.staticConversionRate}% static`)),
          h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'p75 LCP'), h('span', { className: 'ew-kpi-val' }, `${s.lcpMs}ms`), h('span', { className: 'ew-kpi-sub' }, `Fallback ${s.fallbackRate}%`)),
        ),
        h(
          'table',
          { className: 'ew-table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Optel Checkpoint'), h('th', {}, 'Views'))),
          h('tbody', {}, synthetic.checkpoints.map((c) => h('tr', {}, h('td', {}, h('code', {}, c.checkpoint)), h('td', {}, c.count.toLocaleString('en-US'))))),
        ),
      );
    }

    const liveSummary = telemetry.summarize();
    const liveEvents = telemetry.events().slice(-10).reverse();
    const latest = liveEvents[0];
    return h(
      'div',
      { className: 'ew-body' },
      modeBar,
      h(
        'div',
        { className: 'ew-kpi-grid' },
        h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Events'), h('span', { className: 'ew-kpi-val' }, liveSummary.totalEvents)),
        h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Fallbacks'), h('span', { className: 'ew-kpi-val' }, liveSummary.fallbacks)),
        h('div', { className: 'ew-kpi' }, h('span', { className: 'ew-kpi-label' }, 'Conversions'), h('span', { className: 'ew-kpi-val' }, liveSummary.conversions)),
      ),
      h(
        'table',
        { className: 'ew-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'RUM'), h('th', {}, 'A2UI Event'), h('th', {}, 'Target'))),
        h('tbody', {}, liveEvents.map((e) => h('tr', {}, h('td', {}, h('code', {}, e.rumCheckpoint)), h('td', {}, e.checkpoint), h('td', {}, e.target)))),
      ),
      latest ? h(
        'details',
        { className: 'ew-panel' },
        h('summary', { className: 'ew-summary' }, 'AA / CJA XDM Event Preview'),
        h('pre', { className: 'ew-code-block' }, JSON.stringify(toAepXdmPreview(latest), null, 2)),
      ) : null,
    );
  }

  function render() {
    const tabContent = {
      compose: renderComposeTab,
      content: renderContentTab,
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
          h('span', { className: `ew-pill ${embedded ? 'is-live' : 'is-demo'}` }, embedded ? 'EW Connected' : 'Standalone'),
        ),
        h('a', { className: 'ew-btn ew-btn-secondary', href: '../../', target: embedded ? '_top' : '_self' }, 'Home'),
      ),
      h(
        'section',
        { className: 'ew-controls' },
        h(
          'div',
          { className: 'ew-seg-group' },
          h('span', { className: 'ew-seg-label' }, 'Brand'),
          h('button', { type: 'button', className: `ew-seg ${state.preset === 'frescopa' ? 'is-active' : ''}`, onClick: () => loadPreset('frescopa') }, 'Fréscopa'),
          h('button', { type: 'button', className: `ew-seg ${state.preset === 'securbank' ? 'is-active' : ''}`, onClick: () => loadPreset('securbank') }, 'SecurBank'),
        ),
        h(
          'div',
          { className: 'ew-seg-group' },
          h('span', { className: 'ew-seg-label' }, 'Catalog'),
          h('button', { type: 'button', className: `ew-seg ${state.catalog === 'eds-blocks' ? 'is-active' : ''}`, onClick: () => { state.catalog = 'eds-blocks'; revalidate(); refreshPrompt(); render(); } }, 'EDS Blocks'),
          h('button', { type: 'button', className: `ew-seg ${state.catalog === 'spectrum' ? 'is-active' : ''}`, onClick: () => { state.catalog = 'spectrum'; revalidate(); refreshPrompt(); render(); } }, 'Spectrum 2'),
        ),
        h(
          'div',
          { className: 'ew-seg-group' },
          h('span', { className: 'ew-seg-label' }, 'Cohort'),
          (COHORTS[state.preset] || []).map((c) => h('button', {
            type: 'button',
            className: `ew-seg ${state.cohort === c.id ? 'is-active' : ''}`,
            onClick: () => switchCohort(c.id),
          }, c.label)),
        ),
      ),
      h(
        'nav',
        { className: 'ew-tabs', role: 'tablist' },
        [
          ['compose', 'Compose'],
          ['content', 'Content & Guardrails'],
          ['optel', 'AEM Optel'],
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
        h('button', { type: 'button', className: 'ew-seg', onClick: () => { state.banner = null; render(); } }, '×'),
      ) : null,
      tabContent,
    ].filter(Boolean));
  }

  await loadPreset(state.preset, state.cohort);
}

init().catch((err) => {
  const root = document.getElementById('studio-root');
  if (root) root.textContent = `A2UI Studio failed to start: ${err.message}`;
});
