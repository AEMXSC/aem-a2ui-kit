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
  const statusBanner = h('div', { className: 'a2ui-block-toast', role: 'status', 'aria-live': 'polite' });
  const surfaceMount = h('div', { className: 'a2ui-block-mount' });

  block.classList.add('a2ui-surface-block');
  block.replaceChildren(surfaceMount, statusBanner);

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
  let lastMessages = [];
  let hydratedData = null;

  function applyCohort(cohortId) {
    activeCohort = cohortId;
    if (!hydratedData) return;
    const catalogId = activeCatalogKind === 'spectrum' ? spectrumCatalog.catalogId : edsCatalog.catalogId;
    const prefs = getCohortPrefs(cfg.preset, activeCohort);
    const msgs = cfg.preset === 'securbank'
      ? buildSecurBankMessages(hydratedData, prefs, catalogId)
      : buildFrescopaMessages(hydratedData, prefs, catalogId);
    lastMessages = msgs;
    store.applyMany(msgs);
    telemetry.record(OPTEL_CHECKPOINTS.USER_ACTION, {
      surfaceId: activeSurfaceId,
      source: 'cohort:switch',
      target: `cohort:${activeCohort}`,
    });
    paint();
  }

  function paintInspector(surface) {
    if (!cfg.inspector || !dockBtn || !drawerPanel || !surface) return;
    const summary = telemetry.summarize();
    const recent = telemetry.events().slice(-6).reverse();
    dockBtn.textContent = `A2UI · Optel (${summary.totalEvents})`;

    if (!drawerOpen) return;
    const lastEvent = recent[0];
    const studioHref = new URL(`tools/a2ui-studio/studio.html?demo=1&preset=${cfg.preset}`, BASE).href;

    drawerPanel.replaceChildren(...[
      h(
        'header',
        { className: 'a2ui-s2-drawer-head' },
        h(
          'div',
          {},
          h('strong', {}, 'A2UI v1.0 · Presenter Inspector'),
          h('span', { className: 'a2ui-s2-sub' }, `${surface.surfaceId} · ${activeCatalogKind}`),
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
        }, activeCatalogKind === 'eds-blocks' ? 'Switch Renderer → Spectrum 2' : 'Switch Renderer → Brand EDS'),
        h('a', { className: 'a2ui-s2-btn-sec', href: studioHref }, 'A2UI Studio'),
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

  function showToast(text) {
    statusBanner.textContent = text;
    statusBanner.classList.add('is-visible');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => statusBanner.classList.remove('is-visible'), 4200);
  }

  async function onAction(envelope, surface) {
    const delta = handlePresetAction(cfg.preset, envelope, surface);
    if (delta) {
      lastMessages.push(delta);
      store.apply(delta);
      paint();
      return;
    }
    const name = envelope.userAction.name;
    if (name === 'checkout_bundle') {
      const selected = (surface.model.get('/recommendations') || []).filter((r) => r.selected);
      const bagMultiplier = surface.model.get('/prefs/bagMultiplier') || 1;
      const cartItems = selected.map((item) => ({
        sku: item.sku,
        title: item.title,
        price: item.price,
        quantity: item.category === 'beans' ? bagMultiplier : 1,
      }));
      const res = await addToCommerceCart(cartItems);
      const total = surface.model.get('/bundle/total');
      showToast(`Added ${res.count} item(s) ($${total.toLocaleString('en-US')}) to your Fréscopa bag${res.mode === 'adobe-commerce-dropin' ? ' via Adobe Commerce Cart' : ''}.`);
    } else if (name === 'lock_rate') {
      showToast(`Mortgage illustration saved (${surface.model.get('/recommended/monthlyFormatted')}).`);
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
