/**
 * AEM Edge Delivery Services (EDS) Block: `a2ui-surface`
 *
 * Authorable in DA as a standard key-value block table:
 *   | A2UI Surface |                              |
 *   | Preset       | frescopa                     |
 *   | Catalog      | eds-blocks                   |
 *   | CMS Source   | /content/frescopa/products.json |
 *   | CMS Type     | da-sheet                     |
 *   | Stream       | /a2ui/surfaces/finder.jsonl  | (optional)
 *
 * Renders inline inside any static EDS page (hybrid architecture, not a chat shell),
 * preserves static fallback content for crawlers, enforces catalog guardrails,
 * and emits AEM Operational Telemetry (Optel / sampleRUM) checkpoints.
 */
import { createSurfaceStore, parseJsonl } from '../../scripts/a2ui/protocol.js';
import { renderSurface, h } from '../../scripts/a2ui/render-engine.js';
import { hydrateFromCms } from '../../scripts/a2ui/cms-hydrator.js';
import {
  buildFrescopaMessages, buildSecurBankMessages, handlePresetAction,
} from '../../scripts/a2ui/presets.js';
import { createOptelTelemetry, OPTEL_CHECKPOINTS, toAepXdmPreview } from '../../scripts/a2ui/telemetry.js';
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
  return {
    preset: (config.preset || block.dataset.preset || 'frescopa').toLowerCase(),
    catalog: (config.catalog || block.dataset.catalog || 'eds-blocks').toLowerCase(),
    cmsSource: config['cms-source'] || block.dataset.cmsSource || '',
    cmsType: config['cms-type'] || block.dataset.cmsType || '',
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
  const statusBanner = h('div', { className: 'a2ui-block-toast', role: 'status', 'aria-live': 'polite' });
  const surfaceMount = h('div', { className: 'a2ui-block-mount' });
  const inspectorMount = h('aside', { className: 'a2ui-inspector', hidden: true });

  // Header toolbar (lightweight demo/catalog switcher + Optel badge)
  const optelPill = h('span', { className: 'a2ui-optel-pill' }, 'Optel: 0 events');
  const toggleBtn = h('button', {
    type: 'button',
    className: 'a2ui-tool-btn',
    onClick: () => {
      inspectorMount.hidden = !inspectorMount.hidden;
      toggleBtn.textContent = inspectorMount.hidden ? 'Inspect A2UI + Optel' : 'Hide Inspector';
    },
  }, 'Inspect A2UI + Optel');

  const catalogSwitch = h('button', {
    type: 'button',
    className: 'a2ui-tool-btn',
    onClick: () => {
      activeCatalogKind = activeCatalogKind === 'eds-blocks' ? 'spectrum' : 'eds-blocks';
      catalogSwitch.textContent = activeCatalogKind === 'eds-blocks'
        ? 'Switch Renderer → Spectrum 2'
        : 'Switch Renderer → EDS Blocks';
      paint();
    },
  }, activeCatalogKind === 'eds-blocks' ? 'Switch Renderer → Spectrum 2' : 'Switch Renderer → EDS Blocks');

  const chrome = cfg.inspector
    ? h(
      'div',
      { className: 'a2ui-block-chrome' },
      h('span', { className: 'a2ui-chrome-label' }, `A2UI v1.0 Island · ${cfg.preset}`),
      h('div', { className: 'a2ui-chrome-actions' }, optelPill, catalogSwitch, toggleBtn),
    )
    : null;

  block.classList.add('a2ui-surface-block');
  block.replaceChildren(...[chrome, surfaceMount, statusBanner, inspectorMount].filter(Boolean));

  let activeSurfaceId = cfg.preset === 'securbank' ? 'securbank-quote' : 'frescopa-finder';
  let lastMessages = [];

  function paintInspector(surface) {
    if (!cfg.inspector) return;
    const summary = telemetry.summarize();
    const recent = telemetry.events().slice(-6).reverse();
    optelPill.textContent = `Optel: ${summary.totalEvents} · ${summary.conversions} conv`;

    const lastEvent = recent[0];
    inspectorMount.replaceChildren(
      h(
        'div',
        { className: 'a2ui-insp-grid' },
        h(
          'div',
          { className: 'a2ui-insp-col' },
          h('h4', {}, 'AEM Optel Checkpoints (sampleRUM)'),
          h(
            'div',
            { className: 'a2ui-insp-kpis' },
            h('span', {}, `Surfaces: ${summary.surfacesRendered}`),
            h('span', {}, `Actions: ${summary.userActions}`),
            h('span', {}, `Conversions: ${summary.conversions}`),
            h('span', {}, `Fallbacks: ${summary.fallbacks}`),
          ),
          h(
            'ul',
            { className: 'a2ui-insp-log' },
            recent.map((e) => h(
              'li',
              {},
              h('code', {}, e.checkpoint),
              ` ${e.source} → ${e.target}`,
              e.latencyMs != null ? ` (${e.latencyMs}ms)` : '',
            )),
          ),
          lastEvent ? h(
            'details',
            { className: 'a2ui-insp-xdm' },
            h('summary', {}, 'AA / CJA XDM Event Preview (future adapter)'),
            h('pre', {}, JSON.stringify(toAepXdmPreview(lastEvent), null, 2)),
          ) : null,
        ),
        h(
          'div',
          { className: 'a2ui-insp-col' },
          h('h4', {}, 'Live A2UI Data Model (Governed CMS Pointers)'),
          h('pre', { className: 'a2ui-insp-pre' }, JSON.stringify({
            surfaceId: surface.surfaceId,
            catalogId: activeCatalogKind === 'spectrum' ? spectrumCatalog.catalogId : edsCatalog.catalogId,
            prefs: surface.model.get('/prefs'),
            bundle: surface.model.get('/bundle') || surface.model.get('/recommended'),
            source: surface.model.get('/sourceLabel'),
          }, null, 2)),
        ),
      ),
    );
  }

  function showToast(text) {
    statusBanner.textContent = text;
    statusBanner.classList.add('is-visible');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => statusBanner.classList.remove('is-visible'), 4500);
  }

  function onAction(envelope, surface) {
    const delta = handlePresetAction(cfg.preset, envelope, surface);
    if (delta) {
      lastMessages.push(delta);
      store.apply(delta);
      paint();
      return;
    }
    const name = envelope.userAction.name;
    if (name === 'checkout_bundle') {
      showToast(`Fréscopa bundle added ($${surface.model.get('/bundle/total')}) — Optel checkpoint "a2ui:conversion" emitted.`);
    } else if (name === 'lock_rate') {
      showToast(`SecurBank rate lock requested (${surface.model.get('/recommended/monthlyFormatted')}) — Optel checkpoint "a2ui:conversion" emitted.`);
    } else {
      showToast(`A2UI userAction "${name}" dispatched.`);
    }
    paintInspector(surface);
  }

  function paint() {
    const surface = store.get(activeSurfaceId);
    if (!surface) return;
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
    paintInspector(surface);
  }

  // Hydrate governed CMS data first, then stream/apply A2UI surface messages
  const hydrated = await hydrateFromCms({
    url: cmsUrl,
    type: cmsType,
    surfaceId: activeSurfaceId,
    targetPath: '/cms',
    telemetry,
  });

  if (cfg.streamUrl) {
    const resp = await fetch(cfg.streamUrl);
    const msgs = parseJsonl(await resp.text());
    lastMessages = msgs;
    store.applyMany(msgs);
    store.apply(hydrated.message);
    activeSurfaceId = store.list()[0]?.surfaceId || activeSurfaceId;
  } else {
    const catalogId = activeCatalogKind === 'spectrum' ? spectrumCatalog.catalogId : edsCatalog.catalogId;
    const msgs = cfg.preset === 'securbank'
      ? buildSecurBankMessages(hydrated.data, {}, catalogId)
      : buildFrescopaMessages(hydrated.data, {}, catalogId);
    lastMessages = msgs;
    store.applyMany(msgs);
  }

  telemetry.record(OPTEL_CHECKPOINTS.STREAM_COMPLETE, {
    surfaceId: activeSurfaceId,
    source: cfg.streamUrl || `preset:${cfg.preset}`,
    target: `messages:${lastMessages.length}`,
  });

  paint();

  // Expose live handles for Experience Workspace / debugging
  block.a2ui = { store, telemetry, repaint: paint };
}
