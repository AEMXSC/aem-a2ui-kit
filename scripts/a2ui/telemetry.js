/**
 * AEM Operational Telemetry (Optel / sampleRUM + bundles.aem.page) for A2UI surfaces.
 *
 * 1. Emits real, collector-accepted AEM Optel checkpoints via `sampleRUM`
 *    (`viewblock`, `click`, `convert`, `audience`, `error`, `loadresource`) so
 *    A2UI surface interactions appear directly in Optel Oversight Explorer and
 *    `aem-optel-clients/optel-client.js`.
 * 2. Dispatches `CustomEvent('a2ui:telemetry')` with XDM preview mapping for
 *    downstream Adobe Analytics / CJA / AEP Web SDK (`alloy`) adapters.
 * 3. Reads real live bundles directly from `https://bundles.aem.page` (CORS-open),
 *    following the 5 accuracy rules from `aem-optel-clients`: weighted views,
 *    bot/prerender exclusion, single-count per view, p75 CWV, and sample counts.
 */

export const OPTEL_BUNDLER = 'https://bundles.aem.page';

export const OPTEL_CHECKPOINTS = {
  SURFACE_RENDER: 'a2ui:surface',
  STREAM_COMPLETE: 'a2ui:stream',
  USER_ACTION: 'a2ui:action',
  FALLBACK: 'a2ui:fallback',
  CONVERSION: 'a2ui:conversion',
  CMS_HYDRATE: 'a2ui:hydrate',
};

/** Maps A2UI logical events to standard AEM Optel collector checkpoints. */
export const RUM_CHECKPOINT_MAP = {
  [OPTEL_CHECKPOINTS.SURFACE_RENDER]: 'viewblock',
  [OPTEL_CHECKPOINTS.STREAM_COMPLETE]: 'loadresource',
  [OPTEL_CHECKPOINTS.USER_ACTION]: 'click',
  [OPTEL_CHECKPOINTS.CONVERSION]: 'convert',
  [OPTEL_CHECKPOINTS.FALLBACK]: 'error',
  [OPTEL_CHECKPOINTS.CMS_HYDRATE]: 'loadresource',
};

function sanitizeToken(value, max = 64) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9:._/-]/g, '-')
    .slice(0, max);
}

/**
 * Maps an A2UI Optel event into an XDM-ready payload preview for Adobe Analytics / CJA.
 */
export function toAepXdmPreview(event) {
  return {
    eventType: event.checkpoint === OPTEL_CHECKPOINTS.CONVERSION
      ? 'web.webinteraction.linkClicks'
      : 'a2ui.surface.interaction',
    _experience: {
      a2ui: {
        checkpoint: event.checkpoint,
        rumCheckpoint: event.rumCheckpoint,
        surfaceId: event.surfaceId,
        catalogId: event.catalogId,
        brand: event.brand,
        source: event.source,
        target: event.target,
        latencyMs: event.latencyMs ?? null,
      },
    },
  };
}

export function createOptelTelemetry({
  sampleRUM = null,
  brand = 'default',
  catalogId = 'urn:aem:catalog:eds-blocks:v1',
  maxEvents = 200,
} = {}) {
  const events = [];
  const listeners = new Set();

  function detectSampleRum() {
    if (typeof sampleRUM === 'function') return sampleRUM;
    if (typeof window !== 'undefined' && typeof window.hlx?.rum?.sampleRUM === 'function') {
      return window.hlx.rum.sampleRUM;
    }
    return null;
  }

  function record(checkpoint, {
    surfaceId = 'main',
    source = '',
    target = '',
    latencyMs = null,
    meta = {},
  } = {}) {
    const cleanCheckpoint = sanitizeToken(checkpoint);
    const rumCheckpoint = RUM_CHECKPOINT_MAP[cleanCheckpoint] || 'click';
    const entry = {
      id: `${Date.now().toString(36)}-${events.length + 1}`,
      timestamp: new Date().toISOString(),
      checkpoint: cleanCheckpoint,
      rumCheckpoint,
      surfaceId: sanitizeToken(surfaceId),
      brand: sanitizeToken(brand),
      catalogId,
      source: sanitizeToken(source, 96),
      target: sanitizeToken(target, 96),
      latencyMs: Number.isFinite(latencyMs) ? Math.round(latencyMs) : null,
      meta,
      mode: 'live',
    };

    events.push(entry);
    if (events.length > maxEvents) events.shift();

    // Emit real collector-accepted AEM Optel checkpoint via sampleRUM
    const rumFn = detectSampleRum();
    if (rumFn) {
      try {
        rumFn(rumCheckpoint, {
          source: entry.source || `.a2ui-surface[${entry.surfaceId}]`,
          target: entry.target || `${cleanCheckpoint}:${entry.brand}`,
        });
      } catch {
        // Never allow telemetry errors to break UI rendering
      }
    }

    if (typeof document !== 'undefined' && typeof CustomEvent !== 'undefined') {
      document.dispatchEvent(new CustomEvent('rum', {
        detail: {
          checkpoint: rumCheckpoint,
          data: { source: entry.source, target: entry.target },
        },
      }));
      document.dispatchEvent(new CustomEvent('a2ui:telemetry', { detail: entry }));
    }

    for (const fn of listeners) fn(entry);
    return entry;
  }

  function summarize(list = events) {
    const surfaces = list.filter((e) => e.checkpoint === OPTEL_CHECKPOINTS.SURFACE_RENDER);
    const actions = list.filter((e) => e.checkpoint === OPTEL_CHECKPOINTS.USER_ACTION);
    const fallbacks = list.filter((e) => e.checkpoint === OPTEL_CHECKPOINTS.FALLBACK);
    const conversions = list.filter((e) => e.checkpoint === OPTEL_CHECKPOINTS.CONVERSION);
    const latencies = list.map((e) => e.latencyMs).filter((n) => Number.isFinite(n));
    const avgLatencyMs = latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;

    return {
      totalEvents: list.length,
      surfacesRendered: surfaces.length,
      userActions: actions.length,
      fallbacks: fallbacks.length,
      conversions: conversions.length,
      engagementRate: surfaces.length ? Math.round((actions.length / surfaces.length) * 100) : 0,
      conversionRate: surfaces.length ? Math.round((conversions.length / surfaces.length) * 100) : 0,
      fallbackRate: surfaces.length ? Math.round((fallbacks.length / surfaces.length) * 100) : 0,
      avgLatencyMs,
    };
  }

  return {
    record,
    events: () => [...events],
    summarize,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    clear() {
      events.length = 0;
    },
  };
}

/* ───────────────────────────────────────────────────────────────────────────
 * Live AEM Operational Telemetry (`bundles.aem.page`) reader
 * Follows the 5 rules from `aem-optel-clients/optel-client.js`.
 * ─────────────────────────────────────────────────────────────────────────── */

function isBot(bundle) {
  return typeof bundle?.userAgent === 'string' && bundle.userAgent.startsWith('bot');
}

function isActivatedPageView(bundle) {
  const evs = Array.isArray(bundle?.events) ? bundle.events : [];
  const prerendered = evs.some((e) => e.checkpoint === 'prerender');
  if (!prerendered) return true;
  return evs.some((e) => e.checkpoint === 'navigate' && e.target === 'prerendered');
}

function percentile(values, p = 0.75) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Math.round(sorted[idx]);
}

export function summarizeOptelBundles(bundles = []) {
  let views = 0;
  let botViews = 0;
  let engagedViews = 0;
  let convertedViews = 0;
  let a2uiViews = 0;
  let keptBundles = 0;

  const lcpVals = [];
  const inpVals = [];
  const checkpointViews = new Map();
  const pageViews = new Map();

  for (const b of bundles) {
    const w = Number(b?.weight) || 100;
    if (isBot(b)) {
      botViews += w;
      continue;
    }
    if (!isActivatedPageView(b)) continue;

    keptBundles += 1;
    views += w;

    const evs = Array.isArray(b.events) ? b.events : [];
    const seenCheckpoints = new Set();
    let engaged = false;
    let converted = false;
    let sawA2ui = false;

    for (const ev of evs) {
      const cp = ev?.checkpoint;
      if (!cp) continue;
      if (!seenCheckpoints.has(cp)) {
        seenCheckpoints.add(cp);
        checkpointViews.set(cp, (checkpointViews.get(cp) || 0) + w);
      }
      if (cp === 'click' || cp === 'fill' || cp === 'formsubmit' || cp === 'convert') engaged = true;
      if (cp === 'convert' || cp === 'formsubmit') converted = true;
      if (cp === 'cwv-lcp' && Number.isFinite(ev.value)) lcpVals.push(ev.value);
      if (cp === 'cwv-inp' && Number.isFinite(ev.value)) inpVals.push(ev.value);
      if (String(cp).includes('a2ui') || String(ev.source || '').includes('a2ui') || String(ev.target || '').includes('a2ui')) {
        sawA2ui = true;
      }
    }

    if (engaged) engagedViews += w;
    if (converted) convertedViews += w;
    if (sawA2ui) a2uiViews += w;

    try {
      const p = new URL(b.url).pathname || '/';
      pageViews.set(p, (pageViews.get(p) || 0) + w);
    } catch {
      // ignore malformed URL
    }
  }

  const topCheckpoints = [...checkpointViews.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([checkpoint, count]) => ({ checkpoint, views: count }));

  const topPages = [...pageViews.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([path, count]) => ({ path, views: count }));

  return {
    synthetic: false,
    bundles: keptBundles,
    views,
    botViews,
    engagementRate: views ? Number(((engagedViews / views) * 100).toFixed(1)) : 0,
    conversionRate: views ? Number(((convertedViews / views) * 100).toFixed(1)) : 0,
    a2uiViews,
    p75LcpMs: percentile(lcpVals, 0.75),
    p75InpMs: percentile(inpVals, 0.75),
    topCheckpoints,
    topPages,
  };
}

/**
 * Fetches live daily Optel bundles directly from `https://bundles.aem.page`
 * for any domain + domainkey (never stores or logs the key).
 */
export async function fetchLiveOptelReport({
  domain,
  domainKey,
  days = 7,
  fetcher = (...args) => fetch(...args),
}) {
  if (!domain || !domainKey) throw new Error('Both domain and domainKey are required.');
  const cleanDomain = String(domain).trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const count = Math.min(30, Math.max(1, Number(days) || 7));
  const now = new Date();
  const urls = [];

  for (let i = 0; i < count; i += 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    urls.push(`${OPTEL_BUNDLER}/bundles/${cleanDomain}/${y}/${m}/${day}?domainkey=${encodeURIComponent(domainKey)}`);
  }

  const allBundles = [];
  let loadedDays = 0;
  let lastStatus = 200;

  await Promise.all(urls.map(async (url) => {
    const res = await fetcher(url);
    lastStatus = res.status;
    if (res.status === 403) {
      throw new Error(`Invalid domain key for "${cleanDomain}" (HTTP 403).`);
    }
    if (!res.ok) return;
    const json = await res.json();
    if (Array.isArray(json?.rumBundles)) {
      allBundles.push(...json.rumBundles);
      loadedDays += 1;
    }
  }));

  if (!loadedDays && lastStatus >= 400) {
    throw new Error(`Could not load Optel bundles for "${cleanDomain}" (HTTP ${lastStatus}).`);
  }

  return {
    domain: cleanDomain,
    window: `Last ${count} days (Live Optel · ${loadedDays}/${count} daily files)`,
    ...summarizeOptelBundles(allBundles),
  };
}

/**
 * Deterministic synthetic Optel cohort benchmarks (clearly labelled synthetic,
 * following aem-optel-clients/optel-fake.js discipline) for zero-key demos.
 */
export function getSyntheticOptelReport(brand = 'frescopa') {
  const reports = {
    frescopa: {
      synthetic: true,
      domain: 'www.frescopa.demo',
      window: 'Last 14 days (Synthetic Optel)',
      sampleWeight: 100,
      summary: {
        totalViews: 48200,
        a2uiSurfaceViews: 24100,
        staticHoldoutViews: 24100,
        engagementRate: 41.8,
        staticEngagementRate: 24.3,
        conversionRate: 8.6,
        staticConversionRate: 4.9,
        fallbackRate: 0.4,
        p75StreamMs: 310,
        lcpMs: 1180,
      },
      checkpoints: [
        { checkpoint: 'viewblock (a2ui:surface)', count: 24100, topSource: '.a2ui-surface[frescopa-finder]', note: 'Inline bundle finder rendered' },
        { checkpoint: 'loadresource (a2ui:hydrate)', count: 24100, topSource: 'commerce:frescopa26', note: 'Governed Commerce SKUs bound' },
        { checkpoint: 'click (a2ui:action)', count: 10074, topSource: 'choice:brew-method', note: 'Interactive filter & cup slider' },
        { checkpoint: 'convert (a2ui:conversion)', count: 2073, topSource: 'action:checkout_bundle', note: '+75% lift vs static holdout' },
        { checkpoint: 'error (a2ui:fallback)', count: 96, topSource: 'guardrail:alias-repaired', note: '0 broken surfaces; 96 aliases auto-repaired' },
      ],
    },
    securbank: {
      synthetic: true,
      domain: 'www.securbank.demo',
      window: 'Last 14 days (Synthetic Optel)',
      sampleWeight: 100,
      summary: {
        totalViews: 62400,
        a2uiSurfaceViews: 31200,
        staticHoldoutViews: 31200,
        engagementRate: 53.2,
        staticEngagementRate: 28.7,
        conversionRate: 11.4,
        staticConversionRate: 6.2,
        fallbackRate: 0.2,
        p75StreamMs: 265,
        lcpMs: 1090,
      },
      checkpoints: [
        { checkpoint: 'viewblock (a2ui:surface)', count: 31200, topSource: '.a2ui-surface[securbank-quote]', note: 'Inline mortgage & rate advisor rendered' },
        { checkpoint: 'loadresource (a2ui:hydrate)', count: 31200, topSource: 'cf:/content/dam/securbank/rates', note: 'Governed AEM CF APRs & disclosures' },
        { checkpoint: 'click (a2ui:action)', count: 16598, topSource: 'slider:home-price', note: 'Real-time payment recalculation' },
        { checkpoint: 'convert (a2ui:conversion)', count: 3557, topSource: 'action:lock_rate', note: '+84% qualified lead lift vs static form' },
        { checkpoint: 'error (a2ui:fallback)', count: 62, topSource: 'guardrail:compliance-check', note: '100% disclosure integrity enforced' },
      ],
    },
  };
  return reports[brand] || reports.frescopa;
}
